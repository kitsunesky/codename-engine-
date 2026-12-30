import { useEffect, useRef, useState } from 'react';
import { loadSparrowBundle, type LoadedNoteskin } from '../data/gameAssets';
import type { SparrowFrame } from '../types/codenameXml';

interface SparrowSpriteCanvasProps {
  imageUrl: string;
  xmlUrl: string;
  prefix: string;
  fps?: number;
  loop?: boolean;
  /** Fixed pixel height at which the frame's visual height is rendered */
  height: number;
  /** Horizontal alignment inside the canvas box */
  align?: 'left' | 'center' | 'bottom-center';
  /** Extra vertical margin ratio so positive/negative frameY never clips */
  padRatio?: number;
  /** Optional class applied to the canvas element */
  className?: string;
  /** Restart animation from frame 0 whenever this token changes */
  restartKey?: string | number;
  ariaLabel?: string;
}

function getFramesForPrefix(bundle: LoadedNoteskin, prefix: string): SparrowFrame[] {
  const direct = bundle.atlas.animationsByPrefix[prefix];
  if (direct && direct.length > 0) return direct;
  const lower = prefix.trim().toLowerCase();
  for (const [key, frames] of Object.entries(bundle.atlas.animationsByPrefix)) {
    if (key.trim().toLowerCase() === lower) return frames;
  }
  const partial = bundle.atlas.frames.filter((f) => f.name.toLowerCase().startsWith(lower));
  return partial;
}

export function SparrowSpriteCanvas({
  imageUrl,
  xmlUrl,
  prefix,
  fps = 24,
  loop = true,
  height,
  align = 'center',
  padRatio = 0.08,
  className = '',
  restartKey,
  ariaLabel,
}: SparrowSpriteCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [bundle, setBundle] = useState<LoadedNoteskin | null>(null);

  useEffect(() => {
    let active = true;
    loadSparrowBundle(imageUrl, xmlUrl).then((loaded) => {
      if (active) setBundle(loaded);
    });
    return () => {
      active = false;
    };
  }, [imageUrl, xmlUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bundle) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frames = getFramesForPrefix(bundle, prefix);
    if (frames.length === 0) return;

    // Compute stable display dimensions from the active animation's bounding frame
    let refW = 1;
    let refH = 1;
    for (const f of frames) {
      refW = Math.max(refW, f.frameWidth || f.width, f.width);
      refH = Math.max(refH, f.frameHeight || f.height, f.height);
    }

    const scale = height / refH;
    const padY = height * padRatio;
    const cssW = Math.ceil(refW * scale + (align === 'left' ? 8 : 12));
    const cssH = Math.ceil(height + padY * 2);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;

    let rafId: number | null = null;
    let startTime: number | null = null;

    const drawFrame = (frameIndex: number) => {
      const safeIdx = Math.max(0, Math.min(frames.length - 1, frameIndex));
      const f = frames[safeIdx];
      if (!f) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const drawW = f.width * scale;
      const drawH = f.height * scale;
      const frameDrawW = (f.frameWidth || f.width) * scale;
      const frameDrawH = (f.frameHeight || f.height) * scale;

      let originX = 6;
      if (align === 'left') {
        originX = 2;
      } else {
        originX = (cssW - frameDrawW) / 2;
      }

      let originY = padY;
      if (align === 'bottom-center') {
        // Feet stay planted at bottom baseline even when frameHeight varies slightly
        originY = cssH - padY - frameDrawH;
      }

      // Draw directly inside frame box; clamp tiny positive frameY offsets cleanly for menu button sprites
      const dx = originX - f.frameX * scale;
      const dy =
        align === 'bottom-center'
          ? originY - f.frameY * scale
          : padY + (height - drawH) / 2;

      ctx.drawImage(bundle.image, f.x, f.y, f.width, f.height, dx, dy, drawW, drawH);
    };

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const elapsedSec = Math.max(0, (now - startTime) / 1000);
      const rawIdx = Math.max(0, Math.floor(elapsedSec * fps));
      const idx = loop ? rawIdx % frames.length : Math.min(frames.length - 1, rawIdx);
      drawFrame(idx);

      if (loop || rawIdx < frames.length - 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    drawFrame(0);
    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [align, bundle, fps, height, loop, padRatio, prefix, restartKey]);

  return (
    <canvas
      ref={canvasRef}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      className={className}
    />
  );
}
