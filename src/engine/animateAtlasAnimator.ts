import type {
  AnimateAtlasBundle,
  AnimateElement,
  AnimateKeyframe,
  AnimateLayer,
  AnimateSpriteRect,
  AnimateSymbol,
  CharacterAnimDef,
  CharacterXmlData,
  RuntimeCharacterAsset,
  SparrowFrame,
} from '../types/codenameXml';
import { SparrowAnimator, type ActiveAnimationState, type SparrowDrawOptions } from './sparrowAnimator';

export interface CharacterAnimatorLike {
  current: ActiveAnimationState | null;
  fpsOverride: number | null;
  getAvailableAnimNames(): string[];
  hasAnim(name: string): boolean;
  playAnim(name: string, force?: boolean): boolean;
  dance(): void;
  setFrameIndex(idx: number): void;
  update(dtSec: number): void;
  draw(ctx: CanvasRenderingContext2D, anchorX: number, anchorY: number, options?: SparrowDrawOptions): void;
  /** Returns estimated natural character height in unscaled pixels for smart framing */
  getReferenceHeight(): number;
}

interface ParsedSymbol {
  name: string;
  layers: AnimateLayer[];
  totalFrames: number;
}

interface AnimateAnimEntry {
  name: string;
  symbol: ParsedSymbol;
  def?: CharacterAnimDef;
  frameIndices: number[];
  frameCount: number;
  fps: number;
  loop: boolean;
  syntheticFrames: SparrowFrame[];
}

function getMatrix2D(el: { M3D?: number[]; MX?: number[] }): [number, number, number, number, number, number] {
  const m = el.M3D || el.MX;
  if (!m) return [1, 0, 0, 1, 0, 0];
  if (m.length >= 16) {
    return [m[0], m[1], m[4], m[5], m[12], m[13]];
  }
  if (m.length >= 6) {
    return [m[0], m[1], m[2], m[3], m[4], m[5]];
  }
  return [1, 0, 0, 1, 0, 0];
}

function mulAffine(
  a: [number, number, number, number, number, number],
  b: [number, number, number, number, number, number],
): [number, number, number, number, number, number] {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function findKeyframe(layer: AnimateLayer, frame: number): AnimateKeyframe | null {
  const frames = layer.FR;
  if (!frames || frames.length === 0) return null;
  for (let i = 0; i < frames.length; i++) {
    const kf = frames[i];
    const start = kf.I || 0;
    const dur = Math.max(1, kf.DU ?? 1);
    if (frame >= start && frame < start + dur) {
      return kf;
    }
  }
  return null;
}

function calcSymbolTotalFrames(sym: AnimateSymbol): number {
  let maxF = 1;
  const layers = sym.TL?.L;
  if (!layers) return 1;
  for (const l of layers) {
    if (!l.FR) continue;
    for (const fr of l.FR) {
      const end = (fr.I || 0) + Math.max(1, fr.DU ?? 1);
      if (end > maxF) maxF = end;
    }
  }
  return maxF;
}

function resolveChildFrame(
  rawLocalFrame: number,
  childTotal: number,
  ff: number,
  loopMode?: string,
): number {
  if (childTotal <= 1) return 0;
  if (loopMode === 'SF') {
    return Math.max(0, Math.min(childTotal - 1, ff));
  }
  const combined = ff + rawLocalFrame;
  if (loopMode === 'PO') {
    return Math.max(0, Math.min(childTotal - 1, combined));
  }
  // Default 'LP' (loop)
  return ((combined % childTotal) + childTotal) % childTotal;
}

/**
 * Faithful HTML5 Canvas renderer for Adobe Animate / flxanimate Texture Atlas
 * bundles (`Animation.json` + `spritemap1.json` + `spritemap1.png`).
 */
export class AnimateAtlasAnimator implements CharacterAnimatorLike {
  private image: HTMLImageElement;
  private sprites: Map<string, AnimateSpriteRect> = new Map();
  private symbolsByExact: Map<string, ParsedSymbol> = new Map();
  private symbolsByTrimLower: Map<string, ParsedSymbol> = new Map();
  private animEntries: Map<string, AnimateAnimEntry> = new Map();
  private animOrder: string[] = [];
  private charData?: CharacterXmlData;
  private defaultFps = 24;
  private anchorOffsetX = 0;
  private anchorOffsetY = 0;
  private refWidth = 420;
  private refHeight = 560;
  private boundsMinX = -210;
  private boundsMinY = -560;

  public current: ActiveAnimationState | null = null;
  public fpsOverride: number | null = null;
  private activeEntry: AnimateAnimEntry | null = null;

  constructor(image: HTMLImageElement, bundle: AnimateAtlasBundle, charData?: CharacterXmlData) {
    this.image = image;
    this.charData = charData;
    this.defaultFps = Math.max(1, bundle.animation.MD?.FRT || 24);

    // Index spritemap slices
    for (const item of bundle.spritemap.ATLAS?.SPRITES || []) {
      if (item?.SPRITE?.name) {
        this.sprites.set(item.SPRITE.name, item.SPRITE);
      }
    }

    // Index symbol dictionary with trimmed lowercase fallback (handles trailing spaces like "GF FEAR ")
    for (const sym of bundle.animation.SD?.S || []) {
      const parsed: ParsedSymbol = {
        name: sym.SN,
        layers: sym.TL?.L || [],
        totalFrames: calcSymbolTotalFrames(sym),
      };
      this.symbolsByExact.set(sym.SN, parsed);
      this.symbolsByTrimLower.set(sym.SN.trim().toLowerCase(), parsed);
    }

    // Register character.xml-style mapped animations first
    if (charData && charData.anims.length > 0) {
      for (const def of charData.anims) {
        const sym = this.lookupSymbol(def.anim);
        if (!sym) continue;
        this.registerEntry(def.name, sym, def);
      }
    }

    // Fallback: register main timeline stage symbols if no character anims matched
    if (this.animOrder.length === 0) {
      const mainLayer = bundle.animation.AN?.TL?.L?.[0];
      const elems = mainLayer?.FR?.[0]?.E || [];
      for (const el of elems) {
        const sn = el.SI?.SN;
        if (!sn) continue;
        const sym = this.lookupSymbol(sn);
        if (sym && !this.animEntries.has(sn.trim())) {
          this.registerEntry(sn.trim(), sym);
        }
      }
    }

    // Compute faithful bottom-center anchor & bounding box from idle / danceLeft / first anim
    const refEntry =
      this.animEntries.get('danceLeft') ||
      this.animEntries.get('idle') ||
      this.animEntries.get(this.animOrder[0] || '');
    if (refEntry) {
      const b = this.computeSymbolBounds(refEntry.symbol, refEntry.frameIndices[0] ?? 0);
      if (b) {
        this.anchorOffsetX = (b.minX + b.maxX) / 2;
        this.anchorOffsetY = b.maxY;
        this.refWidth = Math.max(64, b.maxX - b.minX);
        this.refHeight = Math.max(64, b.maxY - b.minY);
        this.boundsMinX = b.minX;
        this.boundsMinY = b.minY;
      }
    }

    // Auto-start default animation
    if (this.hasAnim('danceLeft')) {
      this.playAnim('danceLeft', true);
    } else if (this.hasAnim('idle')) {
      this.playAnim('idle', true);
    } else if (this.animOrder[0]) {
      this.playAnim(this.animOrder[0], true);
    }
  }

  private lookupSymbol(name: string): ParsedSymbol | null {
    return (
      this.symbolsByExact.get(name) ||
      this.symbolsByTrimLower.get(name.trim().toLowerCase()) ||
      null
    );
  }

  private registerEntry(name: string, symbol: ParsedSymbol, def?: CharacterAnimDef): void {
    const maxIdx = Math.max(0, symbol.totalFrames - 1);
    let frameIndices: number[] = [];

    if (def?.indices && def.indices.length > 0) {
      frameIndices = def.indices.map((i) => Math.max(0, Math.min(maxIdx, i)));
    } else {
      const startFrame = Math.max(0, Math.min(maxIdx, def?.startFrame ?? 0));
      const endFrame =
        def?.endFrame !== undefined
          ? Math.max(startFrame, Math.min(maxIdx, def.endFrame))
          : maxIdx;
      for (let i = startFrame; i <= endFrame; i++) {
        frameIndices.push(i);
      }
    }

    if (frameIndices.length === 0) frameIndices = [0];
    const frameCount = frameIndices.length;

    const syntheticFrames: SparrowFrame[] = frameIndices.map((timelineIdx) => ({
      name: `${symbol.name.trim()}${String(timelineIdx).padStart(4, '0')}`,
      x: 0,
      y: 0,
      width: Math.round(this.refWidth),
      height: Math.round(this.refHeight),
      frameX: 0,
      frameY: 0,
      frameWidth: Math.round(this.refWidth),
      frameHeight: Math.round(this.refHeight),
      rotated: false,
    }));

    this.animEntries.set(name, {
      name,
      symbol,
      def,
      frameIndices,
      frameCount,
      fps: Math.max(1, def?.fps ?? this.defaultFps),
      loop: def?.loop ?? false,
      syntheticFrames,
    });
    if (!this.animOrder.includes(name)) {
      this.animOrder.push(name);
    }
  }

  private computeSymbolBounds(
    sym: ParsedSymbol,
    frame: number,
  ): { minX: number; minY: number; maxX: number; maxY: number } | null {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    const visit = (
      s: ParsedSymbol,
      f: number,
      mat: [number, number, number, number, number, number],
      depth: number,
    ) => {
      if (depth > 16) return;
      for (let li = s.layers.length - 1; li >= 0; li--) {
        const kf = findKeyframe(s.layers[li], f);
        if (!kf?.E) continue;
        const localF = f - (kf.I || 0);
        for (const el of kf.E) {
          this.visitBoundsElement(el, localF, mat, depth, (x, y) => {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }, visit);
        }
      }
    };

    visit(sym, frame, [1, 0, 0, 1, 0, 0], 0);
    if (!Number.isFinite(minX)) return null;
    return { minX, minY, maxX, maxY };
  }

  private visitBoundsElement(
    el: AnimateElement,
    localF: number,
    parentMat: [number, number, number, number, number, number],
    depth: number,
    recordPt: (x: number, y: number) => void,
    recurse: (
      s: ParsedSymbol,
      f: number,
      mat: [number, number, number, number, number, number],
      depth: number,
    ) => void,
  ): void {
    if (el.ASI) {
      const sp = this.sprites.get(el.ASI.N);
      if (!sp || sp.w <= 2 || sp.h <= 2) return;
      const nm = mulAffine(parentMat, getMatrix2D(el.ASI));
      const dw = sp.rotated ? sp.h : sp.w;
      const dh = sp.rotated ? sp.w : sp.h;
      const corners: [number, number][] = [
        [0, 0],
        [dw, 0],
        [0, dh],
        [dw, dh],
      ];
      for (const [px, py] of corners) {
        recordPt(nm[0] * px + nm[2] * py + nm[4], nm[1] * px + nm[3] * py + nm[5]);
      }
    } else if (el.SI) {
      const child = this.lookupSymbol(el.SI.SN);
      if (!child) return;
      const nm = mulAffine(parentMat, getMatrix2D(el.SI));
      const childFrame = resolveChildFrame(localF, child.totalFrames, el.SI.FF || 0, el.SI.LP);
      recurse(child, childFrame, nm, depth + 1);
    }
  }

  public getReferenceHeight(): number {
    return this.refHeight;
  }

  public getAvailableAnimNames(): string[] {
    return [...this.animOrder];
  }

  public hasAnim(name: string): boolean {
    return this.animEntries.has(name);
  }

  public playAnim(name: string, force = false): boolean {
    const entry = this.animEntries.get(name);
    if (!entry) return false;

    if (this.current && !force) {
      if (this.current.name === name && !this.current.finished) return true;
      if (this.current.def?.forced && !this.current.finished) return false;
    }

    this.activeEntry = entry;
    this.current = {
      name,
      def: entry.def,
      frames: entry.syntheticFrames,
      frameIndex: 0,
      elapsedSec: 0,
      finished: false,
    };
    return true;
  }

  public dance(): void {
    if (
      this.current &&
      !this.current.finished &&
      this.current.name !== 'idle' &&
      !this.current.name.startsWith('dance')
    ) {
      return;
    }
    if (this.hasAnim('danceLeft') && this.hasAnim('danceRight')) {
      const next = this.current?.name === 'danceLeft' ? 'danceRight' : 'danceLeft';
      this.playAnim(next, true);
    } else if (this.hasAnim('idle')) {
      this.playAnim('idle', true);
    }
  }

  public setFrameIndex(idx: number): void {
    if (!this.current || !this.activeEntry) return;
    const clamped = Math.max(0, Math.min(this.activeEntry.frameCount - 1, idx));
    this.current.frameIndex = clamped;
    this.current.elapsedSec = 0;
    this.current.finished = clamped === this.activeEntry.frameCount - 1 && !this.activeEntry.loop;
  }

  public update(dtSec: number): void {
    if (!this.current || !this.activeEntry || this.current.finished) return;
    const fps = this.fpsOverride ?? this.activeEntry.fps ?? this.defaultFps;
    const frameDur = 1 / Math.max(1, fps);
    this.current.elapsedSec += dtSec;

    while (this.current.elapsedSec >= frameDur) {
      this.current.elapsedSec -= frameDur;
      if (this.current.frameIndex < this.activeEntry.frameCount - 1) {
        this.current.frameIndex += 1;
      } else if (this.activeEntry.loop) {
        this.current.frameIndex = 0;
      } else {
        this.current.finished = true;
        break;
      }
    }
  }

  private drawSymbol(
    ctx: CanvasRenderingContext2D,
    sym: ParsedSymbol,
    frame: number,
    depth: number,
  ): void {
    if (depth > 16) return;

    // Adobe Animate JSON layers are ordered TOP-to-BOTTOM, so draw in reverse order
    for (let li = sym.layers.length - 1; li >= 0; li--) {
      const kf = findKeyframe(sym.layers[li], frame);
      if (!kf?.E || kf.E.length === 0) continue;
      const localF = frame - (kf.I || 0);

      // Elements within a keyframe are ordered BACK-to-FRONT
      for (let ei = 0; ei < kf.E.length; ei++) {
        const el = kf.E[ei];
        if (el.ASI) {
          const sp = this.sprites.get(el.ASI.N);
          if (!sp) continue;
          const m = getMatrix2D(el.ASI);
          ctx.save();
          ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
          if (sp.rotated) {
            ctx.translate(sp.h, 0);
            ctx.rotate(Math.PI / 2);
            ctx.drawImage(this.image, sp.x, sp.y, sp.w, sp.h, 0, 0, sp.w, sp.h);
          } else {
            ctx.drawImage(this.image, sp.x, sp.y, sp.w, sp.h, 0, 0, sp.w, sp.h);
          }
          ctx.restore();
        } else if (el.SI) {
          const child = this.lookupSymbol(el.SI.SN);
          if (!child) continue;
          const m = getMatrix2D(el.SI);
          const childFrame = resolveChildFrame(localF, child.totalFrames, el.SI.FF || 0, el.SI.LP);
          ctx.save();
          ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
          this.drawSymbol(ctx, child, childFrame, depth + 1);
          ctx.restore();
        }
      }
    }
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    anchorX: number,
    anchorY: number,
    options: SparrowDrawOptions = {},
  ): void {
    if (!this.current || !this.activeEntry || !this.image.complete || this.image.naturalWidth === 0) {
      return;
    }

    const scale = options.scale ?? this.charData?.scale ?? 1;
    const flipX = options.flipX ?? this.charData?.flipX ?? false;
    const antialiasing = options.antialiasing ?? this.charData?.antialiasing ?? true;
    const animOffX = this.current.def?.x ?? 0;
    const animOffY = this.current.def?.y ?? 0;
    const timelineFrame =
      this.activeEntry.frameIndices[this.current.frameIndex] ??
      this.activeEntry.frameIndices[0] ??
      0;

    ctx.save();
    ctx.globalAlpha = options.alpha ?? 1;
    ctx.imageSmoothingEnabled = antialiasing;
    ctx.translate(anchorX, anchorY);
    if (flipX) {
      ctx.scale(-1, 1);
    }
    ctx.scale(scale, scale);
    ctx.translate(-animOffX, -animOffY);

    // Draw symbol grounded at bottom-center anchor
    ctx.save();
    ctx.translate(-this.anchorOffsetX, -this.anchorOffsetY);
    this.drawSymbol(ctx, this.activeEntry.symbol, timelineFrame, 0);
    ctx.restore();

    if (options.showDebug) {
      ctx.strokeStyle = 'rgba(0, 200, 230, 0.85)';
      ctx.lineWidth = Math.max(1, 1.5 / scale);
      ctx.strokeRect(
        this.boundsMinX - this.anchorOffsetX,
        this.boundsMinY - this.anchorOffsetY,
        this.refWidth,
        this.refHeight,
      );

      ctx.strokeStyle = '#F9393F';
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 14);
      ctx.stroke();
    }

    ctx.restore();
  }
}

class SparrowAnimatorAdapter extends SparrowAnimator implements CharacterAnimatorLike {
  private refHeight: number;

  constructor(char: RuntimeCharacterAsset) {
    super(char.imageEl!, char.atlasData!, char.data);
    const idleFrames = this.hasAnim('idle')
      ? char.atlasData!.animationsByPrefix['idle'] || char.atlasData!.frames
      : char.atlasData!.frames;
    const first = idleFrames?.[0] || char.atlasData!.frames[0];
    this.refHeight = first ? Math.max(120, first.frameHeight) : 400;
  }

  public getReferenceHeight(): number {
    return this.refHeight;
  }
}

/**
 * Unified factory for driving either Sparrow `.png + .xml` spritesheets or
 * Adobe Animate Texture Atlas (`Animation.json` + `spritemap1.json` + `.png`) bundles.
 */
export function createCharacterAnimator(
  character: RuntimeCharacterAsset | null | undefined,
): CharacterAnimatorLike | null {
  if (!character || !character.hasAtlas || !character.imageEl) return null;
  if (character.atlasKind === 'animate' && character.animateData) {
    return new AnimateAtlasAnimator(character.imageEl, character.animateData, character.data);
  }
  if (character.atlasData) {
    return new SparrowAnimatorAdapter(character);
  }
  return null;
}
