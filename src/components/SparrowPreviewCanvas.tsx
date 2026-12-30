import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FlipHorizontal2, Pause, Play, Crosshair } from 'lucide-react';
import type { RuntimeCharacterAsset, SparrowFrame } from '../types/codenameXml';
import {
  createCharacterAnimator,
  type CharacterAnimatorLike,
} from '../engine/animateAtlasAnimator';

interface SparrowPreviewCanvasProps {
  character: RuntimeCharacterAsset;
}

export function SparrowPreviewCanvas({ character }: SparrowPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animatorRef = useRef<CharacterAnimatorLike | null>(null);
  const playingRef = useRef(true);
  const flipXRef = useRef(character.data.flipX);
  const debugRef = useRef(true);
  const zoomRef = useRef(1);

  const [animNames, setAnimNames] = useState<string[]>([]);
  const [activeAnim, setActiveAnim] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(true);
  const [flipX, setFlipX] = useState(character.data.flipX);
  const [showDebug, setShowDebug] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [fpsOverride, setFpsOverride] = useState<number>(0);
  const [frameInfo, setFrameInfo] = useState<{
    index: number;
    total: number;
    frame: SparrowFrame | null;
    offsetX: number;
    offsetY: number;
  }>({ index: 0, total: 0, frame: null, offsetX: 0, offsetY: 0 });

  playingRef.current = isPlaying;
  flipXRef.current = flipX;
  debugRef.current = showDebug;
  zoomRef.current = zoom;

  useEffect(() => {
    setFlipX(character.data.flipX);
    flipXRef.current = character.data.flipX;
  }, [character]);

  useEffect(() => {
    const anim = createCharacterAnimator(character);
    animatorRef.current = anim;
    if (!anim) {
      setAnimNames([]);
      setActiveAnim('');
      setFrameInfo({ index: 0, total: 0, frame: null, offsetX: 0, offsetY: 0 });
      return;
    }

    const fitZoom = Math.max(
      0.3,
      Math.min(1.1, Math.round((255 / Math.max(120, anim.getReferenceHeight())) * 20) / 20),
    );
    setZoom(fitZoom);
    zoomRef.current = fitZoom;

    const names = anim.getAvailableAnimNames();
    setAnimNames(names);
    if (anim.current) {
      setActiveAnim(anim.current.name);
      setFrameInfo({
        index: anim.current.frameIndex,
        total: anim.current.frames.length,
        frame: anim.current.frames[0] || null,
        offsetX: anim.current.def?.x ?? 0,
        offsetY: anim.current.def?.y ?? 0,
      });
    }
  }, [character]);

  useEffect(() => {
    if (animatorRef.current) {
      animatorRef.current.fpsOverride = fpsOverride > 0 ? fpsOverride : null;
    }
  }, [fpsOverride]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastTime = performance.now();
    let lastFrameSync = 0;

    const loop = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Clean dark studio grid backdrop
      ctx.fillStyle = '#0D1017';
      ctx.fillRect(0, 0, cw, ch);

      const gridSize = 28;
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < cw; gx += gridSize) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ch);
        ctx.stroke();
      }
      for (let gy = 0; gy < ch; gy += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(cw, gy);
        ctx.stroke();
      }

      // Stage baseline
      const anchorX = cw / 2;
      const anchorY = ch - 44;
      ctx.strokeStyle = 'rgba(245,166,35,0.28)';
      ctx.beginPath();
      ctx.moveTo(24, anchorY);
      ctx.lineTo(cw - 24, anchorY);
      ctx.stroke();

      const animator = animatorRef.current;
      if (animator) {
        if (playingRef.current) {
          animator.update(dtSec);
        }
        animator.draw(ctx, anchorX, anchorY, {
          flipX: flipXRef.current,
          scale: character.data.scale * zoomRef.current,
          antialiasing: character.data.antialiasing,
          showDebug: debugRef.current,
        });

        if (now - lastFrameSync > 60 && animator.current) {
          setFrameInfo({
            index: animator.current.frameIndex,
            total: animator.current.frames.length,
            frame: animator.current.frames[animator.current.frameIndex] || null,
            offsetX: animator.current.def?.x ?? 0,
            offsetY: animator.current.def?.y ?? 0,
          });
          lastFrameSync = now;
        }
      } else {
        ctx.fillStyle = '#9BA3B4';
        ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Attach a Sparrow .png + .xml spritesheet to animate this character.', anchorX, ch / 2);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [character]);

  const handleSelectAnim = (name: string) => {
    setActiveAnim(name);
    if (animatorRef.current) {
      animatorRef.current.playAnim(name, true);
      if (animatorRef.current.current) {
        setFrameInfo({
          index: 0,
          total: animatorRef.current.current.frames.length,
          frame: animatorRef.current.current.frames[0] || null,
          offsetX: animatorRef.current.current.def?.x ?? 0,
          offsetY: animatorRef.current.current.def?.y ?? 0,
        });
      }
    }
  };

  const stepFrame = (delta: number) => {
    setIsPlaying(false);
    const anim = animatorRef.current;
    if (!anim?.current) return;
    const total = anim.current.frames.length;
    const nextIdx = (anim.current.frameIndex + delta + total) % Math.max(1, total);
    anim.setFrameIndex(nextIdx);
    setFrameInfo({
      index: nextIdx,
      total,
      frame: anim.current.frames[nextIdx] || null,
      offsetX: anim.current.def?.x ?? 0,
      offsetY: anim.current.def?.y ?? 0,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#0D1017]">
        <canvas ref={canvasRef} className="block h-[340px] w-full" />

        {/* Overlay playback controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 bg-[#121620] px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => stepFrame(-1)}
              aria-label="Previous frame"
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white/5 text-slate-200 hover:bg-white/15"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => setIsPlaying((v) => !v)}
              aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-[#F5A623] text-[#0E1015] hover:bg-[#FFB740]"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <button
              onClick={() => stepFrame(1)}
              aria-label="Next frame"
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white/5 text-slate-200 hover:bg-white/15"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="ml-2 font-mono-tabular text-xs text-slate-300">
              Frame {frameInfo.total > 0 ? frameInfo.index + 1 : 0} / {frameInfo.total}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setFlipX((v) => !v)}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                flipX ? 'border-[#F5A623] bg-[#F5A623]/15 text-[#F5A623]' : 'border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              FlipX
            </button>
            <button
              onClick={() => setShowDebug((v) => !v)}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                showDebug ? 'border-cyan-400/60 bg-cyan-400/12 text-cyan-300' : 'border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              Bounds
            </button>
            <label className="flex items-center gap-1.5 text-xs text-slate-400 ml-1">
              Zoom
              <input
                type="range"
                min={0.25}
                max={1.8}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                className="w-16 accent-[#F5A623]"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-400 ml-1">
              FPS
              <input
                type="number"
                min={0}
                max={60}
                value={fpsOverride}
                onChange={(e) => setFpsOverride(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
                title="0 = use character.xml FPS"
                className="w-12 rounded border border-white/10 bg-[#0E1015] px-1.5 py-0.5 font-mono-tabular text-xs text-white"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Animation buttons */}
      {animNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {animNames.map((name) => {
            const active = name === activeAnim;
            return (
              <button
                key={name}
                onClick={() => handleSelectAnim(name)}
                className={`rounded-md border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#F5A623] bg-[#F5A623] text-[#0E1015]'
                    : 'border-white/10 bg-[#151822] text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}

      {/* Atlas Metadata Strip */}
      {frameInfo.frame && character.atlasKind === 'animate' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-white/8 bg-[#121620] px-4 py-3 font-mono-tabular text-xs">
          <div>
            <div className="text-slate-500">Format</div>
            <div className="text-white truncate">Animate Atlas</div>
          </div>
          <div>
            <div className="text-slate-500">Symbol Frame</div>
            <div className="text-white truncate">{frameInfo.frame.name}</div>
          </div>
          <div>
            <div className="text-slate-500">Spritemap Slices</div>
            <div className="text-white">
              {character.animateData?.spritemap.ATLAS.SPRITES.length || 0} sprites
            </div>
          </div>
          <div>
            <div className="text-slate-500">Offset / Scale</div>
            <div className="text-white">
              ({frameInfo.offsetX},{frameInfo.offsetY}) · {character.data.scale.toFixed(2)}x
            </div>
          </div>
        </div>
      ) : (
        frameInfo.frame && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-white/8 bg-[#121620] px-4 py-3 font-mono-tabular text-xs">
            <div>
              <div className="text-slate-500">SubTexture</div>
              <div className="text-white truncate">{frameInfo.frame.name}</div>
            </div>
            <div>
              <div className="text-slate-500">Atlas Rect</div>
              <div className="text-white">
                {frameInfo.frame.x},{frameInfo.frame.y} · {frameInfo.frame.width}×{frameInfo.frame.height}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Trim / Offset</div>
              <div className="text-white">
                ({frameInfo.frame.frameX},{frameInfo.frame.frameY}) / ({frameInfo.offsetX},{frameInfo.offsetY})
              </div>
            </div>
            <div>
              <div className="text-slate-500">Rotated / Scale</div>
              <div className="text-white">
                {frameInfo.frame.rotated ? 'Yes (90°)' : 'No'} · {character.data.scale.toFixed(2)}x
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
