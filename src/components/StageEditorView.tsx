import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  Move,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  RuntimeStageAsset,
  StageElement,
  StageElementType,
  StageXmlData,
  StoredStageAsset,
} from '../types/codenameXml';
import { parseStageXml } from '../engine/codenameXmlParser';
import { serializeStageXml } from '../engine/codenameXmlSerializer';
import { loadAllStages, saveStageAsset } from '../engine/assetStorage';
import { generateSampleXmlPack } from '../engine/demoXmlAssets';
import { sharedAudioEngine } from '../engine/audioEngine';

interface StageEditorViewProps {
  stages: RuntimeStageAsset[];
  activeStageId: string | null;
  onAssignStage: (id: string | null) => void;
  onAssetsChanged: () => Promise<void>;
}

function downloadXml(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const DEFAULT_STAGE: StageXmlData = {
  name: 'new-stage',
  zoom: 0.9,
  folder: 'stages/new-stage/',
  startCamPosX: 640,
  startCamPosY: 380,
  warnings: [],
  elements: [
    { id: 'solid-1', kind: 'solid', name: 'sky', x: -300, y: -200, width: 1900, height: 1100, scrollX: 0, scrollY: 0, scaleX: 1, scaleY: 1, alpha: 1, angle: 0, antialiasing: true, flipX: false, flipY: false, color: '#111622' },
    { id: 'solid-2', kind: 'solid', name: 'floor', x: -240, y: 540, width: 1760, height: 340, scrollX: 1, scrollY: 1, scaleX: 1, scaleY: 1, alpha: 1, angle: 0, antialiasing: true, flipX: false, flipY: false, color: '#1B2231' },
    { id: 'gf-1', kind: 'gf', name: 'gf', x: 640, y: 580, scrollX: 0.95, scrollY: 0.95, scaleX: 1, scaleY: 1, alpha: 1, angle: 0, antialiasing: true, flipX: false, flipY: false },
    { id: 'dad-1', kind: 'dad', name: 'dad', x: 330, y: 610, scrollX: 1, scrollY: 1, scaleX: 1, scaleY: 1, alpha: 1, angle: 0, antialiasing: true, flipX: false, flipY: false },
    { id: 'bf-1', kind: 'boyfriend', name: 'boyfriend', x: 950, y: 610, scrollX: 1, scrollY: 1, scaleX: 1, scaleY: 1, alpha: 1, angle: 0, antialiasing: true, flipX: false, flipY: false },
  ],
};

function cloneStage(d: StageXmlData): StageXmlData {
  return {
    ...d,
    elements: d.elements.map((e) => ({ ...e, anims: e.anims ? e.anims.map((a) => ({ ...a })) : undefined })),
    warnings: [],
  };
}

export function StageEditorView({
  stages,
  activeStageId,
  onAssignStage,
  onAssetsChanged,
}: StageEditorViewProps) {
  const [selectedId, setSelectedId] = useState<string>(stages[0]?.id || 'new');
  const [stageData, setStageData] = useState<StageXmlData>(() =>
    stages[0] ? cloneStage(stages[0].data) : cloneStage(DEFAULT_STAGE),
  );
  const [spriteBlobs, setSpriteBlobs] = useState<Record<string, Blob>>({});
  const [spriteImages, setSpriteImages] = useState<Record<string, HTMLImageElement>>(
    stages[0]?.spriteImages || {},
  );
  const [selectedElIdx, setSelectedElIdx] = useState<number>(0);
  const [mode, setMode] = useState<'drag' | 'parallax'>('drag');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showXmlModal, setShowXmlModal] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const texRef = useRef<HTMLInputElement | null>(null);
  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef<{ idx: number; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const stageRef = useRef(stageData);
  const imgsRef = useRef(spriteImages);
  const selIdxRef = useRef(selectedElIdx);
  const modeRef = useRef(mode);

  stageRef.current = stageData;
  imgsRef.current = spriteImages;
  selIdxRef.current = selectedElIdx;
  modeRef.current = mode;

  const selectedEl = stageData.elements[selectedElIdx] || null;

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

      const st = stageRef.current;
      const scaleFactor = (cw / 1280) * Math.min(1.15, st.zoom);

      ctx.save();
      ctx.translate(cw / 2, ch / 2);
      ctx.scale(scaleFactor, scaleFactor);
      ctx.translate(-st.startCamPosX, -st.startCamPosY);

      const panX = modeRef.current === 'parallax' ? panRef.current.x : 0;
      const panY = modeRef.current === 'parallax' ? panRef.current.y : 0;

      st.elements.forEach((el, idx) => {
        const px = el.x - panX * el.scrollX;
        const py = el.y - panY * el.scrollY;
        const isSel = idx === selIdxRef.current;

        ctx.save();
        ctx.globalAlpha = el.alpha;

        if (el.kind === 'solid' || el.kind === 'box') {
          const w = el.width ?? 240;
          const h = el.height ?? 160;
          ctx.fillStyle = el.color || '#1A1E29';
          ctx.fillRect(px, py, w, h);
          if (isSel) {
            ctx.strokeStyle = '#F5A623';
            ctx.lineWidth = 4;
            ctx.strokeRect(px, py, w, h);
          }
        } else if (el.kind === 'sprite') {
          const key = (el.sprite || el.name || '').toLowerCase().replace(/\.(png|jpg|jpeg|webp)$/i, '');
          const img = imgsRef.current[key];
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.imageSmoothingEnabled = el.antialiasing;
            ctx.translate(px, py);
            if (el.angle) ctx.rotate((el.angle * Math.PI) / 180);
            ctx.scale(el.flipX ? -el.scaleX : el.scaleX, el.flipY ? -el.scaleY : el.scaleY);
            ctx.drawImage(img, 0, 0);
            if (isSel) {
              ctx.strokeStyle = '#F5A623';
              ctx.lineWidth = 4;
              ctx.strokeRect(0, 0, img.naturalWidth, img.naturalHeight);
            }
          } else {
            const w = el.width ?? 220;
            const h = el.height ?? 130;
            ctx.fillStyle = 'rgba(245,166,35,0.1)';
            ctx.strokeStyle = isSel ? '#FFFFFF' : 'rgba(245,166,35,0.55)';
            ctx.lineWidth = isSel ? 4 : 2;
            ctx.fillRect(px, py, w, h);
            ctx.strokeRect(px, py, w, h);
            ctx.fillStyle = '#F5A623';
            ctx.font = '600 16px "JetBrains Mono", monospace';
            ctx.fillText(`<sprite ${el.sprite || el.name}>`, px + 12, py + 28);
          }
        } else if (el.kind === 'dad' || el.kind === 'boyfriend' || el.kind === 'gf' || el.kind === 'character') {
          const color = el.kind === 'boyfriend' ? '#00C8E6' : el.kind === 'dad' ? '#F9393F' : '#F5A623';
          const label = el.kind === 'boyfriend' ? 'BF' : el.kind === 'dad' ? 'DAD' : el.kind === 'gf' ? 'GF' : el.name;
          ctx.fillStyle = `${color}2E`;
          ctx.strokeStyle = isSel ? '#FFFFFF' : color;
          ctx.lineWidth = isSel ? 5 : 3;
          ctx.beginPath();
          ctx.roundRect(px - 52, py - 180, 104, 180, 16);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 16px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(label, px, py - 194);
        } else if (el.kind === 'combo') {
          ctx.strokeStyle = isSel ? '#FFFFFF' : '#12E25A';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px - 20, py);
          ctx.lineTo(px + 20, py);
          ctx.moveTo(px, py - 20);
          ctx.lineTo(px, py + 20);
          ctx.stroke();
          ctx.fillStyle = '#12E25A';
          ctx.font = '700 14px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('COMBO', px, py - 28);
        }

        ctx.restore();
      });

      // Start Camera Position crosshair
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(st.startCamPosX - 18, st.startCamPosY);
      ctx.lineTo(st.startCamPosX + 18, st.startCamPosY);
      ctx.moveTo(st.startCamPosX, st.startCamPosY - 18);
      ctx.lineTo(st.startCamPosX, st.startCamPosY + 18);
      ctx.stroke();

      ctx.restore();
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const selectStage = async (id: string) => {
    setSelectedId(id);
    setSelectedElIdx(0);
    setStatusMsg(null);
    if (id === 'new') {
      setStageData(cloneStage(DEFAULT_STAGE));
      setSpriteBlobs({});
      setSpriteImages({});
      return;
    }
    const rt = stages.find((s) => s.id === id);
    if (rt) {
      setStageData(cloneStage(rt.data));
      setSpriteImages(rt.spriteImages);
      const stored = await loadAllStages();
      const match = stored.find((s) => s.id === id);
      setSpriteBlobs(match?.sprites || {});
    }
  };

  const handleLoadSample = async () => {
    const pack = await generateSampleXmlPack();
    await saveStageAsset(pack.stage);
    await onAssetsChanged();
    setSelectedId(pack.stage.id);
    setStageData(cloneStage(pack.stage.data));
    setSpriteBlobs({});
    setSpriteImages({});
    setSelectedElIdx(0);
    sharedAudioEngine.playMenuSfx('confirm');
    setStatusMsg('Loaded sample cyber-deck stage.');
  };

  const handleImportFiles = async (files: FileList) => {
    const nextBlobs = { ...spriteBlobs };
    const nextImgs = { ...spriteImages };
    let xmlText: string | null = null;
    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xml')) {
        const text = await file.text();
        if (/<stage[\s>]/i.test(text)) xmlText = text;
      } else if (/\.(png|jpg|jpeg|webp)$/.test(lower)) {
        const key = lower.replace(/\.(png|jpg|jpeg|webp)$/, '');
        nextBlobs[key] = file;
        const url = URL.createObjectURL(file);
        nextImgs[key] = await new Promise<HTMLImageElement>((res) => {
          const img = new Image();
          img.onload = () => res(img);
          img.src = url;
        });
      }
    }
    if (xmlText) setStageData(parseStageXml(xmlText, stageData.name));
    setSpriteBlobs(nextBlobs);
    setSpriteImages(nextImgs);
    setStatusMsg('Imported stage files into editor.');
  };

  const handleSave = async () => {
    const id = selectedId === 'new' ? `stage-${stageData.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-${Date.now()}` : selectedId;
    const rec: StoredStageAsset = {
      id,
      name: stageData.name,
      xmlText: serializeStageXml(stageData),
      data: stageData,
      sprites: spriteBlobs,
      importedAt: new Date().toISOString(),
    };
    await saveStageAsset(rec);
    await onAssetsChanged();
    setSelectedId(id);
    sharedAudioEngine.playMenuSfx('confirm');
    setStatusMsg(`Saved stage "${stageData.name}" to library.`);
  };

  const updateEl = (patch: Partial<StageElement>) => {
    setStageData((prev) => ({
      ...prev,
      elements: prev.elements.map((el, i) => (i === selectedElIdx ? { ...el, ...patch } : el)),
    }));
  };

  const moveLayer = (dir: -1 | 1) => {
    const nextIdx = selectedElIdx + dir;
    if (nextIdx < 0 || nextIdx >= stageData.elements.length) return;
    setStageData((prev) => {
      const els = [...prev.elements];
      const [item] = els.splice(selectedElIdx, 1);
      els.splice(nextIdx, 0, item);
      return { ...prev, elements: els };
    });
    setSelectedElIdx(nextIdx);
  };

  const addElement = (kind: StageElementType) => {
    const el: StageElement = {
      id: `${kind}-${Date.now()}`,
      kind,
      name: `${kind}_${stageData.elements.length + 1}`,
      sprite: kind === 'sprite' ? 'prop' : undefined,
      x: 520,
      y: 360,
      width: kind === 'solid' || kind === 'box' ? 280 : undefined,
      height: kind === 'solid' || kind === 'box' ? 120 : undefined,
      scrollX: 1,
      scrollY: 1,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      angle: 0,
      antialiasing: true,
      flipX: false,
      flipY: false,
      color: kind === 'solid' || kind === 'box' ? '#253147' : undefined,
    };
    setStageData((prev) => ({ ...prev, elements: [...prev.elements, el] }));
    setSelectedElIdx(stageData.elements.length);
  };

  const screenToStage = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleFactor = (rect.width / 1280) * Math.min(1.15, stageData.zoom);
    return {
      x: (e.clientX - rect.left - rect.width / 2) / scaleFactor + stageData.startCamPosX,
      y: (e.clientY - rect.top - rect.height / 2) / scaleFactor + stageData.startCamPosY,
    };
  };

  const xmlPreview = serializeStageXml(stageData);

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#151822] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedId}
            onChange={(e) => selectStage(e.target.value)}
            aria-label="Select stage"
            className="rounded-lg border border-white/10 bg-[#0E1015] px-3 py-2 text-xs font-medium text-white"
          >
            {stages.map((st) => (
              <option key={st.id} value={st.id}>{st.name}</option>
            ))}
            <option value="new">+ New Blank Stage</option>
          </select>

          <button
            onClick={() => importRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1D2230] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#262C3D]"
          >
            <Upload className="h-3.5 w-3.5" />
            Load XML / PNGs
          </button>
          <input
            ref={importRef}
            type="file"
            multiple
            accept=".xml,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) handleImportFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            onClick={handleLoadSample}
            className="flex items-center gap-1.5 rounded-lg border border-[#F5A623]/40 bg-[#F5A623]/12 px-3 py-2 text-xs font-semibold text-[#F5A623] hover:bg-[#F5A623]/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Sample Stage
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowXmlModal(true)}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E1015] px-3 py-2 text-xs text-slate-300 hover:text-white"
          >
            <Eye className="h-3.5 w-3.5" />
            XML
          </button>
          <button
            onClick={() => downloadXml(`${stageData.name || 'stage'}.xml`, xmlPreview)}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1D2230] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#262C3D]"
          >
            <Download className="h-3.5 w-3.5" />
            Export XML
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold uppercase text-[#0E1015] hover:bg-[#FFB740]"
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Stage Canvas + Layer Stack */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0D1017]">
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                if (mode !== 'drag' || !selectedEl) return;
                const pt = screenToStage(e);
                dragRef.current = {
                  idx: selectedElIdx,
                  startX: pt.x,
                  startY: pt.y,
                  origX: selectedEl.x,
                  origY: selectedEl.y,
                };
              }}
              onPointerMove={(e) => {
                if (mode === 'parallax') {
                  const rect = e.currentTarget.getBoundingClientRect();
                  panRef.current = {
                    x: ((e.clientX - rect.left) / rect.width - 0.5) * 180,
                    y: ((e.clientY - rect.top) / rect.height - 0.5) * 90,
                  };
                  return;
                }
                if (dragRef.current) {
                  const pt = screenToStage(e);
                  updateEl({
                    x: Math.round(dragRef.current.origX + (pt.x - dragRef.current.startX)),
                    y: Math.round(dragRef.current.origY + (pt.y - dragRef.current.startY)),
                  });
                }
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onPointerLeave={() => {
                dragRef.current = null;
                panRef.current = { x: 0, y: 0 };
              }}
              className={`block h-[350px] w-full ${mode === 'drag' ? 'cursor-move' : 'cursor-crosshair'}`}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#141822] px-4 py-2 text-xs">
              <div className="flex items-center gap-1 rounded bg-[#0E1015] p-0.5">
                <button
                  onClick={() => setMode('drag')}
                  className={`flex items-center gap-1 rounded px-2.5 py-1 font-semibold ${
                    mode === 'drag' ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300'
                  }`}
                >
                  <Move className="h-3 w-3" />
                  Drag Layer
                </button>
                <button
                  onClick={() => setMode('parallax')}
                  className={`rounded px-2.5 py-1 font-semibold ${
                    mode === 'parallax' ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300'
                  }`}
                >
                  Parallax Preview
                </button>
              </div>
              <button
                onClick={() => onAssignStage(activeStageId === selectedId ? null : selectedId)}
                disabled={selectedId === 'new'}
                className={`rounded border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                  activeStageId === selectedId
                    ? 'border-[#F5A623] bg-[#F5A623] text-[#0E1015]'
                    : 'border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                {activeStageId === selectedId ? 'Active in Gameplay' : 'Use in Gameplay'}
              </button>
            </div>
          </div>

          {/* Layer Stack */}
          <div className="rounded-xl border border-white/10 bg-[#151822] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-white">
                Layer Stack ({stageData.elements.length})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button onClick={() => addElement('solid')} className="rounded border border-white/10 bg-[#0E1015] px-2 py-1 text-[11px] text-slate-200 hover:border-[#F5A623]">+ Solid</button>
                <button onClick={() => addElement('sprite')} className="rounded border border-white/10 bg-[#0E1015] px-2 py-1 text-[11px] text-slate-200 hover:border-[#F5A623]">+ Sprite</button>
                <button onClick={() => addElement('dad')} className="rounded border border-white/10 bg-[#0E1015] px-2 py-1 text-[11px] text-slate-200 hover:border-[#F5A623]">+ Dad</button>
                <button onClick={() => addElement('boyfriend')} className="rounded border border-white/10 bg-[#0E1015] px-2 py-1 text-[11px] text-slate-200 hover:border-[#F5A623]">+ BF</button>
                <button onClick={() => addElement('combo')} className="rounded border border-white/10 bg-[#0E1015] px-2 py-1 text-[11px] text-slate-200 hover:border-[#F5A623]">+ Combo</button>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-white/6 rounded-lg border border-white/8 bg-[#0E1015]">
              {stageData.elements.map((el, idx) => (
                <div
                  key={el.id}
                  onClick={() => setSelectedElIdx(idx)}
                  className={`flex cursor-pointer items-center justify-between px-3 py-2 text-xs ${
                    idx === selectedElIdx ? 'bg-[#F5A623]/15 text-white' : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <span className="font-mono truncate">
                    {idx + 1}. &lt;{el.kind}&gt; {el.name}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0 ml-2">
                    ({el.x}, {el.y}) · s:{el.scrollX.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Inspector */}
        <div className="lg:col-span-5 flex flex-col gap-4 rounded-xl border border-white/10 bg-[#151822] p-5 text-xs">
          <div className="grid grid-cols-2 gap-3 pb-4 border-b border-white/8">
            <div>
              <label className="text-[11px] text-slate-400">Stage Name</label>
              <input
                type="text"
                value={stageData.name}
                onChange={(e) => setStageData({ ...stageData, name: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Default Zoom</label>
              <input
                type="number"
                step={0.05}
                min={0.3}
                max={2.5}
                value={stageData.zoom}
                onChange={(e) => setStageData({ ...stageData, zoom: Math.max(0.3, Number(e.target.value) || 1) })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Start Cam X</label>
              <input
                type="number"
                value={stageData.startCamPosX}
                onChange={(e) => setStageData({ ...stageData, startCamPosX: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Start Cam Y</label>
              <input
                type="number"
                value={stageData.startCamPosY}
                onChange={(e) => setStageData({ ...stageData, startCamPosY: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
              />
            </div>
          </div>

          {selectedEl && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Selected: &lt;{selectedEl.kind}&gt;</span>
                <div className="flex items-center gap-1">
                  <button onClick={() => moveLayer(-1)} aria-label="Move layer back" className="rounded border border-white/10 p-1.5 text-slate-300 hover:text-white"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button onClick={() => moveLayer(1)} aria-label="Move layer forward" className="rounded border border-white/10 p-1.5 text-slate-300 hover:text-white"><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button
                    onClick={() => {
                      const copy: StageElement = { ...selectedEl, id: `${selectedEl.kind}-${Date.now()}`, name: `${selectedEl.name}_copy`, x: selectedEl.x + 30 };
                      setStageData((prev) => ({ ...prev, elements: [...prev.elements, copy] }));
                      setSelectedElIdx(stageData.elements.length);
                    }}
                    aria-label="Duplicate layer"
                    className="rounded border border-white/10 p-1.5 text-slate-300 hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      setStageData((prev) => ({ ...prev, elements: prev.elements.filter((_, i) => i !== selectedElIdx) }));
                      setSelectedElIdx(Math.max(0, selectedElIdx - 1));
                    }}
                    aria-label="Delete layer"
                    className="rounded border border-red-500/30 p-1.5 text-red-400 hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] text-slate-400">Name</label>
                  <input type="text" value={selectedEl.name} onChange={(e) => updateEl({ name: e.target.value })} className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono text-white" />
                </div>
                {selectedEl.kind === 'sprite' && (
                  <div>
                    <label className="text-[11px] text-slate-400">Sprite Key</label>
                    <div className="mt-1 flex gap-1">
                      <input type="text" value={selectedEl.sprite || ''} onChange={(e) => updateEl({ sprite: e.target.value })} className="w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono text-white" />
                      <button onClick={() => texRef.current?.click()} title="Upload sprite PNG" className="rounded border border-white/10 bg-[#1D2230] px-2 text-slate-200 hover:bg-[#262C3D]">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        ref={texRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const key = (selectedEl.sprite || file.name).toLowerCase().replace(/\.(png|jpg|jpeg|webp)$/, '');
                          setSpriteBlobs((p) => ({ ...p, [key]: file }));
                          const url = URL.createObjectURL(file);
                          const img = new Image();
                          img.onload = () => setSpriteImages((p) => ({ ...p, [key]: img }));
                          img.src = url;
                          updateEl({ sprite: key });
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>
                )}
                <div>
                  <label className="text-[11px] text-slate-400">X</label>
                  <input type="number" value={selectedEl.x} onChange={(e) => updateEl({ x: Number(e.target.value) || 0 })} className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono-tabular text-white" />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">Y</label>
                  <input type="number" value={selectedEl.y} onChange={(e) => updateEl({ y: Number(e.target.value) || 0 })} className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono-tabular text-white" />
                </div>
                {(selectedEl.kind === 'solid' || selectedEl.kind === 'box') && (
                  <>
                    <div>
                      <label className="text-[11px] text-slate-400">Width</label>
                      <input type="number" value={selectedEl.width ?? 200} onChange={(e) => updateEl({ width: Math.max(10, Number(e.target.value) || 200) })} className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono-tabular text-white" />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">Height</label>
                      <input type="number" value={selectedEl.height ?? 160} onChange={(e) => updateEl({ height: Math.max(10, Number(e.target.value) || 160) })} className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono-tabular text-white" />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">Color</label>
                      <input type="color" value={selectedEl.color || '#1A1E29'} onChange={(e) => updateEl({ color: e.target.value })} className="mt-1 h-7 w-full rounded border border-white/10 bg-[#0E1015] p-0.5" />
                    </div>
                  </>
                )}
                <div>
                  <label className="text-[11px] text-slate-400">Scroll X</label>
                  <input type="number" step={0.05} value={selectedEl.scrollX} onChange={(e) => updateEl({ scrollX: Number(e.target.value) || 0 })} className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono-tabular text-white" />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">Scroll Y</label>
                  <input type="number" step={0.05} value={selectedEl.scrollY} onChange={(e) => updateEl({ scrollY: Number(e.target.value) || 0 })} className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono-tabular text-white" />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">Alpha ({Math.round(selectedEl.alpha * 100)}%)</label>
                  <input type="range" min={0} max={1} step={0.05} value={selectedEl.alpha} onChange={(e) => updateEl({ alpha: parseFloat(e.target.value) })} className="mt-2 w-full accent-[#F5A623]" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* XML Modal */}
      {showXmlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#141822]">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <span className="font-mono text-xs font-semibold text-white">{stageData.name}.xml</span>
              <button onClick={() => setShowXmlModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto bg-[#0B0D12] p-5 font-mono text-xs text-slate-200 leading-relaxed">
              {xmlPreview}
            </pre>
            <div className="flex justify-end border-t border-white/10 px-5 py-3">
              <button
                onClick={() => downloadXml(`${stageData.name || 'stage'}.xml`, xmlPreview)}
                className="flex items-center gap-1.5 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold text-[#0E1015]"
              >
                <Download className="h-3.5 w-3.5" />
                Download {stageData.name}.xml
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
