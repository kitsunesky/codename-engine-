import { useEffect, useRef } from 'react';
import type { RuntimeStageAsset } from '../types/codenameXml';

interface StagePreviewCanvasProps {
  stage: RuntimeStageAsset;
}

export function StagePreviewCanvas({ stage }: StagePreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const panRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;

    const render = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle = '#0D1017';
      ctx.fillRect(0, 0, cw, ch);

      const scaleFactor = (cw / 1280) * Math.min(1.15, stage.data.zoom);

      ctx.save();
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(scaleFactor, scaleFactor);
      ctx.translate(-stage.data.startCamPosX, -stage.data.startCamPosY);

      const panX = panRef.current.x;
      const panY = panRef.current.y;

      for (const el of stage.data.elements) {
        const px = el.x - panX * el.scrollX;
        const py = el.y - panY * el.scrollY;

        ctx.save();
        ctx.globalAlpha = el.alpha;

        if (el.kind === 'solid' || el.kind === 'box') {
          ctx.fillStyle = el.color || '#1A1E29';
          ctx.fillRect(px, py, el.width ?? 240, el.height ?? 160);
        } else if (el.kind === 'sprite') {
          const key = (el.sprite || el.name || '').toLowerCase().replace(/\.(png|jpg|jpeg|webp)$/i, '');
          const img = stage.spriteImages[key];
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.imageSmoothingEnabled = el.antialiasing;
            ctx.translate(px, py);
            if (el.angle) ctx.rotate((el.angle * Math.PI) / 180);
            ctx.scale(el.flipX ? -el.scaleX : el.scaleX, el.flipY ? -el.scaleY : el.scaleY);
            ctx.drawImage(img, 0, 0);
          } else {
            ctx.strokeStyle = 'rgba(245,166,35,0.5)';
            ctx.fillStyle = 'rgba(245,166,35,0.08)';
            ctx.lineWidth = 2;
            const w = el.width ?? 220;
            const h = el.height ?? 140;
            ctx.fillRect(px, py, w, h);
            ctx.strokeRect(px, py, w, h);
            ctx.fillStyle = '#F5A623';
            ctx.font = '600 16px "JetBrains Mono", monospace';
            ctx.fillText(`<sprite ${el.sprite || el.name}>`, px + 12, py + 28);
          }
        } else if (el.kind === 'dad' || el.kind === 'boyfriend' || el.kind === 'gf' || el.kind === 'character') {
          const color =
            el.kind === 'boyfriend' ? '#00C8E6' : el.kind === 'dad' ? '#F9393F' : '#F5A623';
          const label =
            el.kind === 'boyfriend' ? 'PLAYER (BF)' : el.kind === 'dad' ? 'OPPONENT (DAD)' : el.kind === 'gf' ? 'GF / EXTRA' : el.name.toUpperCase();
          // Stylized character anchor marker
          ctx.fillStyle = `${color}28`;
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(px - 52, py - 180, 104, 180, 18);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 14px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(label, px, py - 192);
        } else if (el.kind === 'combo') {
          ctx.strokeStyle = '#12E25A';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px - 18, py);
          ctx.lineTo(px + 18, py);
          ctx.moveTo(px, py - 18);
          ctx.lineTo(px, py + 18);
          ctx.stroke();
          ctx.fillStyle = '#12E25A';
          ctx.font = '600 13px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('COMBO', px, py - 24);
        }

        ctx.restore();
      }

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [stage]);

  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0D1017]">
      <canvas
        ref={canvasRef}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const nx = (e.clientX - rect.left) / rect.width - 0.5;
          const ny = (e.clientY - rect.top) / rect.height - 0.5;
          panRef.current = { x: nx * 160, y: ny * 90 };
        }}
        onPointerLeave={() => {
          panRef.current = { x: 0, y: 0 };
        }}
        className="block h-[310px] w-full cursor-crosshair"
      />
      <div className="flex items-center justify-between border-t border-white/8 bg-[#121620] px-4 py-2 text-xs text-slate-400">
        <span>Move cursor to preview layer parallax scroll factors</span>
        <span className="font-mono-tabular text-slate-300">
          zoom {stage.data.zoom.toFixed(2)} · {stage.data.elements.length} layers
        </span>
      </div>
    </div>
  );
}
