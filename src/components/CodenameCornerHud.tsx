import { useEffect, useState } from 'react';

interface CodenameCornerHudProps {
  fps?: number;
  className?: string;
}

/**
 * Authentic top-left Codename Engine v1.0.1 debug readout.
 * Subtle, non-interactive white monospace overlay matching the reference screenshots.
 */
export function CodenameCornerHud({ fps, className = '' }: CodenameCornerHudProps) {
  const [measuredFps, setMeasuredFps] = useState(60);

  useEffect(() => {
    if (fps !== undefined) return;
    let frames = 0;
    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - lastTime;
      if (elapsed >= 500) {
        setMeasuredFps(Math.round((frames * 1000) / elapsed));
        frames = 0;
        lastTime = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [fps]);

  const displayFps = fps !== undefined ? fps : measuredFps;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed left-2.5 top-2 z-30 select-none font-mono leading-[1.2] text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${className}`}
    >
      <div className="text-[13px] font-medium tabular-nums">
        {displayFps} <span className="text-[10px] opacity-85">FPS</span>
      </div>
      <div className="text-[10px] opacity-85">Codename Engine v1.0.1</div>
    </div>
  );
}
