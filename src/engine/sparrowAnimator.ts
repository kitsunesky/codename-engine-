import type {
  CharacterAnimDef,
  CharacterXmlData,
  SparrowAtlas,
  SparrowFrame,
} from '../types/codenameXml';
import { findSparrowFrames } from './codenameXmlParser';

export interface ActiveAnimationState {
  name: string;
  def?: CharacterAnimDef;
  frames: SparrowFrame[];
  frameIndex: number;
  elapsedSec: number;
  finished: boolean;
}

export interface SparrowDrawOptions {
  flipX?: boolean;
  scale?: number;
  alpha?: number;
  antialiasing?: boolean;
  showDebug?: boolean;
  tintColor?: string;
}

/**
 * High-performance Sparrow `.png + .xml` spritesheet animator compatible with
 * Codename Engine `character.xml` animation definitions, offsets, trim boxes,
 * `rotated="true"` SubTextures, `indices`, `flipX`, and `forced` flags.
 */
export class SparrowAnimator {
  private image: HTMLImageElement;
  private atlas: SparrowAtlas;
  private charData?: CharacterXmlData;
  private animMap: Map<string, CharacterAnimDef> = new Map();
  private framesCache: Map<string, SparrowFrame[]> = new Map();
  public current: ActiveAnimationState | null = null;
  public fpsOverride: number | null = null;

  constructor(image: HTMLImageElement, atlas: SparrowAtlas, charData?: CharacterXmlData) {
    this.image = image;
    this.atlas = atlas;
    this.charData = charData;

    if (charData) {
      for (const anim of charData.anims) {
        this.animMap.set(anim.name, anim);
        this.framesCache.set(anim.name, findSparrowFrames(atlas, anim.anim, anim.indices));
      }
    }

    // Fallback: expose raw Sparrow prefixes if not already mapped
    for (const prefix of Object.keys(atlas.animationsByPrefix)) {
      if (!this.framesCache.has(prefix)) {
        this.framesCache.set(prefix, atlas.animationsByPrefix[prefix]);
      }
    }

    // Play idle or first available animation
    if (this.hasAnim('idle')) {
      this.playAnim('idle', true);
    } else if (this.hasAnim('danceLeft')) {
      this.playAnim('danceLeft', true);
    } else {
      const first = this.getAvailableAnimNames()[0];
      if (first) this.playAnim(first, true);
    }
  }

  public getAvailableAnimNames(): string[] {
    if (this.charData && this.charData.anims.length > 0) {
      return this.charData.anims.map((a) => a.name);
    }
    return Object.keys(this.atlas.animationsByPrefix);
  }

  public hasAnim(name: string): boolean {
    const frames = this.framesCache.get(name);
    return Boolean(frames && frames.length > 0);
  }

  public playAnim(name: string, force = false): boolean {
    if (!this.hasAnim(name)) return false;

    if (this.current && !force) {
      if (this.current.name === name && !this.current.finished) return true;
      if (this.current.def?.forced && !this.current.finished) return false;
    }

    const frames = this.framesCache.get(name) || [];
    if (frames.length === 0) return false;

    this.current = {
      name,
      def: this.animMap.get(name),
      frames,
      frameIndex: 0,
      elapsedSec: 0,
      finished: false,
    };
    return true;
  }

  public dance(): void {
    if (this.current && !this.current.finished && this.current.name !== 'idle' && !this.current.name.startsWith('dance')) {
      return;
    }
    if (this.hasAnim('idle')) {
      this.playAnim('idle', true);
    } else if (this.hasAnim('danceLeft') && this.hasAnim('danceRight')) {
      const next = this.current?.name === 'danceLeft' ? 'danceRight' : 'danceLeft';
      this.playAnim(next, true);
    }
  }

  public setFrameIndex(idx: number): void {
    if (!this.current || this.current.frames.length === 0) return;
    const clamped = Math.max(0, Math.min(this.current.frames.length - 1, idx));
    this.current.frameIndex = clamped;
    this.current.elapsedSec = 0;
    this.current.finished = clamped === this.current.frames.length - 1 && !(this.current.def?.loop ?? false);
  }

  public update(dtSec: number): void {
    if (!this.current || this.current.finished || this.current.frames.length === 0) return;

    const fps = this.fpsOverride ?? this.current.def?.fps ?? 24;
    const frameDur = 1 / Math.max(1, fps);
    this.current.elapsedSec += dtSec;

    while (this.current.elapsedSec >= frameDur) {
      this.current.elapsedSec -= frameDur;
      if (this.current.frameIndex < this.current.frames.length - 1) {
        this.current.frameIndex += 1;
      } else if (this.current.def?.loop) {
        this.current.frameIndex = 0;
      } else {
        this.current.finished = true;
        break;
      }
    }
  }

  /**
   * Renders the current Sparrow SubTexture anchored at bottom-center `(anchorX, anchorY)`.
   * Accurately applies `frameX`, `frameY`, `frameWidth`, `frameHeight`, `rotated="true"`,
   * `character.xml` animation offsets, `flipX`, and `scale`.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    anchorX: number,
    anchorY: number,
    options: SparrowDrawOptions = {},
  ): void {
    if (!this.current || !this.image.complete || this.image.naturalWidth === 0) return;
    const frame = this.current.frames[this.current.frameIndex];
    if (!frame) return;

    const scale = options.scale ?? this.charData?.scale ?? 1;
    const flipX = options.flipX ?? this.charData?.flipX ?? false;
    const antialiasing = options.antialiasing ?? this.charData?.antialiasing ?? true;
    const animOffX = this.current.def?.x ?? 0;
    const animOffY = this.current.def?.y ?? 0;

    ctx.save();
    ctx.globalAlpha = options.alpha ?? 1;
    ctx.imageSmoothingEnabled = antialiasing;
    ctx.translate(anchorX, anchorY);

    if (flipX) {
      ctx.scale(-1, 1);
    }

    ctx.scale(scale, scale);

    // Apply Codename per-animation offset (subtracted to match FlxSprite offset behavior)
    ctx.translate(-animOffX, -animOffY);

    const drawTopLeftX = -frame.frameWidth / 2 - frame.frameX;
    const drawTopLeftY = -frame.frameHeight - frame.frameY;

    if (frame.rotated) {
      // Sparrow rotated="true" stores the subtexture rotated 90° CCW in the atlas
      ctx.save();
      ctx.translate(drawTopLeftX + frame.height, drawTopLeftY);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(
        this.image,
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        0,
        0,
        frame.width,
        frame.height,
      );
      ctx.restore();
    } else {
      ctx.drawImage(
        this.image,
        frame.x,
        frame.y,
        frame.width,
        frame.height,
        drawTopLeftX,
        drawTopLeftY,
        frame.width,
        frame.height,
      );
    }

    if (options.showDebug) {
      // Full untrimmed frame box
      ctx.strokeStyle = 'rgba(0, 200, 230, 0.85)';
      ctx.lineWidth = Math.max(1, 1.5 / scale);
      ctx.strokeRect(-frame.frameWidth / 2, -frame.frameHeight, frame.frameWidth, frame.frameHeight);

      // Trimmed visible SubTexture box
      ctx.strokeStyle = 'rgba(245, 166, 35, 0.9)';
      ctx.strokeRect(
        drawTopLeftX,
        drawTopLeftY,
        frame.rotated ? frame.height : frame.width,
        frame.rotated ? frame.width : frame.height,
      );

      // Anchor crosshair
      ctx.strokeStyle = '#F9393F';
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 12);
      ctx.stroke();
    }

    ctx.restore();
  }
}
