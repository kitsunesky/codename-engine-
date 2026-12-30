import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Download,
  FlipHorizontal2,
  Ghost,
  Pause,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Eye,
  X,
} from 'lucide-react';
import type {
  AnimateAtlasBundle,
  CharacterAnimDef,
  CharacterXmlData,
  RuntimeCharacterAsset,
  SparrowAtlas,
  StoredCharacterAsset,
} from '../types/codenameXml';
import {
  createCharacterAnimator,
  type CharacterAnimatorLike,
} from '../engine/animateAtlasAnimator';
import { parseCharacterXml, parseSparrowXml } from '../engine/codenameXmlParser';
import { serializeCharacterXml } from '../engine/codenameXmlSerializer';
import {
  loadAllCharacters,
  saveCharacterAsset,
} from '../engine/assetStorage';
import { generateSampleXmlPack } from '../engine/demoXmlAssets';
import { sharedAudioEngine } from '../engine/audioEngine';

interface CharacterEditorViewProps {
  characters: RuntimeCharacterAsset[];
  activeOpponentCharId: string | null;
  activePlayerCharId: string | null;
  activeGfCharId: string | null;
  onAssignOpponent: (id: string | null) => void;
  onAssignPlayer: (id: string | null) => void;
  onAssignGf: (id: string | null) => void;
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

const DEFAULT_NEW_CHAR: CharacterXmlData = {
  name: 'new-character',
  sprite: 'new-character',
  isPlayer: false,
  isGF: false,
  flipX: false,
  x: 0,
  y: 0,
  camX: 0,
  camY: -40,
  scale: 1,
  antialiasing: true,
  holdTime: 4,
  icon: 'new-character',
  color: '#00C8E6',
  skewX: 0,
  skewY: 0,
  anims: [
    { name: 'idle', anim: 'idle', x: 0, y: 0, fps: 12, loop: true, type: 'none', forced: false },
    { name: 'singLEFT', anim: 'left', x: 0, y: 0, fps: 14, loop: false, type: 'none', forced: false },
    { name: 'singDOWN', anim: 'down', x: 0, y: 0, fps: 14, loop: false, type: 'none', forced: false },
    { name: 'singUP', anim: 'up', x: 0, y: 0, fps: 14, loop: false, type: 'none', forced: false },
    { name: 'singRIGHT', anim: 'right', x: 0, y: 0, fps: 14, loop: false, type: 'none', forced: false },
  ],
  warnings: [],
};

function cloneCharData(d: CharacterXmlData): CharacterXmlData {
  return {
    ...d,
    anims: d.anims.map((a) => ({ ...a, indices: a.indices ? [...a.indices] : undefined })),
    warnings: [],
  };
}

export function CharacterEditorView({
  characters,
  activeOpponentCharId,
  activePlayerCharId,
  activeGfCharId,
  onAssignOpponent,
  onAssignPlayer,
  onAssignGf,
  onAssetsChanged,
}: CharacterEditorViewProps) {
  const [selectedId, setSelectedId] = useState<string>(characters[0]?.id || 'new');
  const [charData, setCharData] = useState<CharacterXmlData>(() =>
    characters[0] ? cloneCharData(characters[0].data) : cloneCharData(DEFAULT_NEW_CHAR),
  );
  const [atlasKind, setAtlasKind] = useState<'sparrow' | 'animate' | undefined>(characters[0]?.atlasKind);
  const [atlasData, setAtlasData] = useState<SparrowAtlas | undefined>(characters[0]?.atlasData);
  const [animateData, setAnimateData] = useState<AnimateAtlasBundle | undefined>(characters[0]?.animateData);
  const [atlasXmlText, setAtlasXmlText] = useState<string | undefined>(characters[0]?.atlasXmlText);
  const [imageEl, setImageEl] = useState<HTMLImageElement | undefined>(characters[0]?.imageEl);
  const [imageBlob, setImageBlob] = useState<Blob | undefined>(undefined);

  const [selectedAnimIdx, setSelectedAnimIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showGhost, setShowGhost] = useState(true);
  const [showDebug, setShowDebug] = useState(true);
  const [zoom, setZoom] = useState(0.55);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showXmlModal, setShowXmlModal] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const mainAnimRef = useRef<CharacterAnimatorLike | null>(null);
  const ghostAnimRef = useRef<CharacterAnimatorLike | null>(null);
  const charDataRef = useRef(charData);
  const isPlayingRef = useRef(isPlaying);
  const showGhostRef = useRef(showGhost);
  const showDebugRef = useRef(showDebug);
  const zoomRef = useRef(zoom);

  charDataRef.current = charData;
  isPlayingRef.current = isPlaying;
  showGhostRef.current = showGhost;
  showDebugRef.current = showDebug;
  zoomRef.current = zoom;

  const selectedCharRuntime = characters.find((c) => c.id === selectedId) || null;
  const activeAnim = charData.anims[selectedAnimIdx] || charData.anims[0] || null;

  // Rebuild animators when atlas/image/character data changes
  useEffect(() => {
    const previewAsset: RuntimeCharacterAsset = {
      id: selectedId,
      name: charData.name,
      data: charData,
      atlasKind: atlasKind || (animateData ? 'animate' : 'sparrow'),
      atlasData,
      animateData,
      imageEl,
      hasAtlas: Boolean(imageEl && (atlasData || animateData)),
      xmlText: '',
      atlasXmlText,
    };
    const main = createCharacterAnimator(previewAsset);
    if (!main) {
      mainAnimRef.current = null;
      ghostAnimRef.current = null;
      return;
    }
    if (activeAnim) main.playAnim(activeAnim.name, true);
    mainAnimRef.current = main;

    const ghost = createCharacterAnimator(previewAsset);
    if (ghost) {
      if (ghost.hasAnim('idle')) ghost.playAnim('idle', true);
      else if (ghost.hasAnim('danceLeft')) ghost.playAnim('danceLeft', true);
    }
    ghostAnimRef.current = ghost;
  }, [selectedId, atlasKind, atlasData, animateData, atlasXmlText, imageEl, charData, activeAnim?.name]);

  // Auto-fit zoom whenever switching characters
  useEffect(() => {
    const refH = mainAnimRef.current?.getReferenceHeight();
    if (!refH) return;
    const fitZoom = Math.max(0.25, Math.min(1.1, Math.round((305 / Math.max(120, refH)) * 20) / 20));
    setZoom(fitZoom);
    zoomRef.current = fitZoom;
  }, [selectedId, imageEl]);

  // 60fps canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Clean studio grid
      ctx.fillStyle = '#0D1017';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < cw; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ch);
        ctx.stroke();
      }
      for (let gy = 0; gy < ch; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(cw, gy);
        ctx.stroke();
      }

      const anchorX = cw / 2;
      const anchorY = ch - 56;
      const d = charDataRef.current;

      // Baseline floor
      ctx.strokeStyle = 'rgba(245,166,35,0.35)';
      ctx.beginPath();
      ctx.moveTo(20, anchorY);
      ctx.lineTo(cw - 20, anchorY);
      ctx.stroke();

      // Onion-skin idle ghost frame
      if (showGhostRef.current && ghostAnimRef.current && mainAnimRef.current?.current?.name !== 'idle') {
        ghostAnimRef.current.draw(ctx, anchorX, anchorY, {
          flipX: d.flipX,
          scale: d.scale * zoomRef.current,
          alpha: 0.3,
          antialiasing: d.antialiasing,
        });
      }

      if (mainAnimRef.current) {
        if (isPlayingRef.current) mainAnimRef.current.update(dt);
        mainAnimRef.current.draw(ctx, anchorX, anchorY, {
          flipX: d.flipX,
          scale: d.scale * zoomRef.current,
          antialiasing: d.antialiasing,
          showDebug: showDebugRef.current,
        });
      } else {
        ctx.fillStyle = '#9BA3B4';
        ctx.textAlign = 'center';
        ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Import a Sparrow .png + .xml or click "Load Sample Character" to animate.', anchorX, ch / 2);
      }

      // Camera target crosshair (camX, camY)
      if (showDebugRef.current) {
        const camX = anchorX + (d.camX * zoomRef.current);
        const camY = anchorY - 140 * d.scale * zoomRef.current + (d.camY * zoomRef.current);
        ctx.strokeStyle = '#12E25A';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(camX, camY, 8, 0, Math.PI * 2);
        ctx.moveTo(camX - 14, camY);
        ctx.lineTo(camX + 14, camY);
        ctx.moveTo(camX, camY - 14);
        ctx.lineTo(camX, camY + 14);
        ctx.stroke();
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const selectCharacterFromLibrary = async (id: string) => {
    setSelectedId(id);
    setSelectedAnimIdx(0);
    setStatusMsg(null);
    if (id === 'new') {
      setCharData(cloneCharData(DEFAULT_NEW_CHAR));
      setAtlasKind(undefined);
      setAtlasData(undefined);
      setAnimateData(undefined);
      setAtlasXmlText(undefined);
      setImageEl(undefined);
      setImageBlob(undefined);
      return;
    }
    const rt = characters.find((c) => c.id === id);
    if (rt) {
      setCharData(cloneCharData(rt.data));
      setAtlasKind(rt.atlasKind);
      setAtlasData(rt.atlasData);
      setAnimateData(rt.animateData);
      setAtlasXmlText(rt.atlasXmlText);
      setImageEl(rt.imageEl);
      if (rt.isBuiltin) {
        setImageBlob(undefined);
      } else {
        const stored = await loadAllCharacters();
        const match = stored.find((s) => s.id === id);
        setImageBlob(match?.imageBlob);
      }
    }
  };

  const handleImportFiles = async (files: FileList) => {
    let nextCharXml: string | null = null;
    let nextAtlasXml: string | null = atlasXmlText || null;
    let nextAtlas: SparrowAtlas | undefined = atlasData;
    let nextImgEl: HTMLImageElement | undefined = imageEl;
    let nextImgBlob: Blob | undefined = imageBlob;

    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xml')) {
        const text = await file.text();
        if (/<TextureAtlas[\s>]/i.test(text)) {
          nextAtlasXml = text;
          nextAtlas = parseSparrowXml(text);
        } else if (/<character[\s>]/i.test(text)) {
          nextCharXml = text;
        }
      } else if (/\.(png|webp)$/i.test(lower)) {
        nextImgBlob = file;
        const url = URL.createObjectURL(file);
        nextImgEl = await new Promise<HTMLImageElement>((res) => {
          const img = new Image();
          img.onload = () => res(img);
          img.src = url;
        });
      }
    }

    if (nextCharXml) setCharData(parseCharacterXml(nextCharXml, charData.name));
    setAtlasKind('sparrow');
    setAnimateData(undefined);
    setAtlasXmlText(nextAtlasXml || undefined);
    setAtlasData(nextAtlas);
    setImageEl(nextImgEl);
    setImageBlob(nextImgBlob);
    setStatusMsg('Loaded files into Character Editor.');
  };

  const handleLoadSample = async () => {
    const pack = await generateSampleXmlPack();
    await saveCharacterAsset(pack.character);
    await onAssetsChanged();
    setSelectedId(pack.character.id);
    setCharData(cloneCharData(pack.character.data));
    setAtlasKind('sparrow');
    setAnimateData(undefined);
    setAtlasData(pack.character.atlasData);
    setAtlasXmlText(pack.character.atlasXmlText);
    setImageBlob(pack.character.imageBlob);
    if (pack.character.imageBlob) {
      const url = URL.createObjectURL(pack.character.imageBlob);
      const img = new Image();
      img.onload = () => setImageEl(img);
      img.src = url;
    }
    setSelectedAnimIdx(0);
    sharedAudioEngine.playMenuSfx('confirm');
    setStatusMsg('Loaded Volt Sparrow character pack.');
  };

  const handleSaveToLibrary = async () => {
    const xmlText = serializeCharacterXml(charData);
    const isBuiltinAnimate = Boolean(selectedCharRuntime?.isBuiltin && atlasKind === 'animate');
    if (isBuiltinAnimate) {
      setStatusMsg('Built-in Animate Atlas offsets cannot be overwritten in IndexedDB; use Export XML to download your edited definition.');
      return;
    }
    const isCopyFromBuiltin = Boolean(selectedCharRuntime?.isBuiltin);
    const id =
      selectedId === 'new' || isCopyFromBuiltin
        ? `char-${charData.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-${Date.now()}`
        : selectedId;
    let blobToSave = imageBlob;
    if (!blobToSave && selectedCharRuntime?.imageUrl) {
      try {
        const res = await fetch(selectedCharRuntime.imageUrl);
        if (res.ok) blobToSave = await res.blob();
      } catch {
        // leave undefined if unable to read image
      }
    }
    const rec: StoredCharacterAsset = {
      id,
      name: isCopyFromBuiltin ? `${charData.name}-custom` : charData.name,
      xmlText,
      data: charData,
      atlasXmlText,
      atlasData,
      imageBlob: blobToSave,
      hasAtlas: Boolean(atlasData && (blobToSave || imageEl)),
      importedAt: new Date().toISOString(),
    };
    await saveCharacterAsset(rec);
    await onAssetsChanged();
    setSelectedId(id);
    setImageBlob(blobToSave);
    sharedAudioEngine.playMenuSfx('confirm');
    setStatusMsg(
      isCopyFromBuiltin
        ? `Saved custom copy "${rec.name}" to browser library (original built-in preserved).`
        : `Saved "${rec.name}" to browser library.`,
    );
  };

  const updateAnim = (idx: number, patch: Partial<CharacterAnimDef>) => {
    setCharData((prev) => ({
      ...prev,
      anims: prev.anims.map((a, i) => (i === idx ? { ...a, ...patch } : a)),
    }));
  };

  const prefixOptions = atlasData ? Object.keys(atlasData.animationsByPrefix) : [];
  const xmlPreview = serializeCharacterXml(charData);

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#151822] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedId}
            onChange={(e) => selectCharacterFromLibrary(e.target.value)}
            aria-label="Select character"
            className="rounded-lg border border-white/10 bg-[#0E1015] px-3 py-2 text-xs font-medium text-white"
          >
            {characters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name} ({ch.atlasKind === 'animate' ? 'Animate' : ch.hasAtlas ? 'Sparrow' : 'XML'})
              </option>
            ))}
            <option value="new">+ New Blank Character</option>
          </select>

          <button
            onClick={() => importRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1D2230] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#262C3D]"
          >
            <Upload className="h-3.5 w-3.5" />
            Load XML / Sparrow
          </button>
          <input
            ref={importRef}
            type="file"
            multiple
            accept=".xml,.png,.webp"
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
            Sample Character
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
            onClick={() => downloadXml(`${charData.name || 'character'}.xml`, xmlPreview)}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1D2230] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#262C3D]"
          >
            <Download className="h-3.5 w-3.5" />
            Export XML
          </button>
          <button
            onClick={handleSaveToLibrary}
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
        {/* Live Offset Canvas */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0D1017]">
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                if (!activeAnim) return;
                dragRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: activeAnim.x,
                  origY: activeAnim.y,
                };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current || !activeAnim) return;
                const invScale = 1 / Math.max(0.1, charData.scale * zoom);
                const dx = (e.clientX - dragRef.current.startX) * invScale;
                const dy = (e.clientY - dragRef.current.startY) * invScale;
                const flipMul = charData.flipX ? -1 : 1;
                updateAnim(selectedAnimIdx, {
                  x: Math.round(dragRef.current.origX - dx * flipMul),
                  y: Math.round(dragRef.current.origY - dy),
                });
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onPointerLeave={() => {
                dragRef.current = null;
              }}
              className="block h-[400px] w-full cursor-move"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#141822] px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setIsPlaying((v) => !v)}
                  className="flex h-8 w-8 items-center justify-center rounded-md bg-[#F5A623] text-[#0E1015] hover:bg-[#FFB740]"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <button
                  onClick={() => setShowGhost((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    showGhost ? 'border-purple-400/60 bg-purple-400/15 text-purple-200' : 'border-white/10 text-slate-300'
                  }`}
                >
                  <Ghost className="h-3.5 w-3.5" />
                  Ghost
                </button>
                <button
                  onClick={() => setShowDebug((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    showDebug ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200' : 'border-white/10 text-slate-300'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Gizmos
                </button>
                <button
                  onClick={() => setCharData((prev) => ({ ...prev, flipX: !prev.flipX }))}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    charData.flipX ? 'border-[#F5A623] bg-[#F5A623]/15 text-[#F5A623]' : 'border-white/10 text-slate-300'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  FlipX
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-400">
                Zoom
                <input
                  type="range"
                  min={0.25}
                  max={1.8}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  className="w-20 accent-[#F5A623]"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Drag character on canvas to tweak active animation offset live.</span>
            {selectedCharRuntime?.hasAtlas && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() =>
                    onAssignOpponent(activeOpponentCharId === selectedId ? null : selectedId)
                  }
                  className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                    activeOpponentCharId === selectedId
                      ? 'border-[#F5A623] bg-[#F5A623] text-[#0E1015]'
                      : 'border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {activeOpponentCharId === selectedId ? 'Active Opponent' : 'Assign Opponent'}
                </button>
                <button
                  onClick={() =>
                    onAssignPlayer(activePlayerCharId === selectedId ? null : selectedId)
                  }
                  className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                    activePlayerCharId === selectedId
                      ? 'border-[#00C8E6] bg-[#00C8E6] text-[#0E1015]'
                      : 'border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {activePlayerCharId === selectedId ? 'Active Player' : 'Assign Player'}
                </button>
                <button
                  onClick={() =>
                    onAssignGf(activeGfCharId === selectedId ? null : selectedId)
                  }
                  className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                    activeGfCharId === selectedId
                      ? 'border-[#F9393F] bg-[#F9393F] text-white'
                      : 'border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {activeGfCharId === selectedId ? 'Active GF' : 'Assign GF'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Inspector: Root Properties + Anims */}
        <div className="lg:col-span-5 flex flex-col gap-4 rounded-xl border border-white/10 bg-[#151822] p-5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-400">Name</label>
              <input
                type="text"
                value={charData.name}
                onChange={(e) => setCharData({ ...charData, name: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Sprite Sheet Key</label>
              <input
                type="text"
                value={charData.sprite}
                onChange={(e) => setCharData({ ...charData, sprite: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Icon Key</label>
              <input
                type="text"
                value={charData.icon}
                onChange={(e) => setCharData({ ...charData, icon: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Bar Color</label>
              <input
                type="color"
                value={charData.color}
                onChange={(e) => setCharData({ ...charData, color: e.target.value })}
                className="mt-1 h-8 w-full cursor-pointer rounded border border-white/10 bg-[#0E1015] p-0.5"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Scale</label>
              <input
                type="number"
                step={0.05}
                min={0.1}
                max={4}
                value={charData.scale}
                onChange={(e) => setCharData({ ...charData, scale: Math.max(0.1, Number(e.target.value) || 1) })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Hold Time (beats)</label>
              <input
                type="number"
                step={0.5}
                min={1}
                max={12}
                value={charData.holdTime}
                onChange={(e) => setCharData({ ...charData, holdTime: Math.max(1, Number(e.target.value) || 4) })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Cam Offset X</label>
              <input
                type="number"
                value={charData.camX}
                onChange={(e) => setCharData({ ...charData, camX: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Cam Offset Y</label>
              <input
                type="number"
                value={charData.camY}
                onChange={(e) => setCharData({ ...charData, camY: Number(e.target.value) || 0 })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 border-y border-white/8 py-2.5 text-slate-300">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={charData.isPlayer}
                onChange={(e) => setCharData({ ...charData, isPlayer: e.target.checked })}
                className="accent-[#F5A623]"
              />
              isPlayer
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={charData.isGF}
                onChange={(e) => setCharData({ ...charData, isGF: e.target.checked })}
                className="accent-[#F5A623]"
              />
              isGF
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={charData.antialiasing}
                onChange={(e) => setCharData({ ...charData, antialiasing: e.target.checked })}
                className="accent-[#F5A623]"
              />
              antialiasing
            </label>
          </div>

          {/* Animations List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-white">Animations ({charData.anims.length})</span>
              <button
                onClick={() => {
                  const newAnim: CharacterAnimDef = {
                    name: `anim_${charData.anims.length}`,
                    anim: prefixOptions[0] || 'idle',
                    x: 0,
                    y: 0,
                    fps: 24,
                    loop: false,
                    type: 'none',
                    forced: false,
                  };
                  setCharData((prev) => ({ ...prev, anims: [...prev.anims, newAnim] }));
                  setSelectedAnimIdx(charData.anims.length);
                }}
                className="flex items-center gap-1 rounded border border-[#F5A623]/40 bg-[#F5A623]/12 px-2 py-1 text-[11px] font-semibold text-[#F5A623]"
              >
                <Plus className="h-3 w-3" />
                Add Anim
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 mb-3">
              {charData.anims.map((a, idx) => (
                <button
                  key={`${a.name}-${idx}`}
                  onClick={() => setSelectedAnimIdx(idx)}
                  className={`rounded border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                    idx === selectedAnimIdx
                      ? 'border-[#F5A623] bg-[#F5A623] text-[#0E1015]'
                      : 'border-white/10 bg-[#0E1015] text-slate-300 hover:border-white/25'
                  }`}
                >
                  {a.name}
                </button>
              ))}
            </div>

            {activeAnim && (
              <div className="rounded-lg border border-white/10 bg-[#0E1015] p-3.5 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-400">Anim Name</label>
                    <input
                      type="text"
                      value={activeAnim.name}
                      onChange={(e) => updateAnim(selectedAnimIdx, { name: e.target.value })}
                      className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2 py-1 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">Sparrow Prefix</label>
                    {prefixOptions.length > 0 ? (
                      <select
                        value={activeAnim.anim}
                        onChange={(e) => updateAnim(selectedAnimIdx, { anim: e.target.value })}
                        className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2 py-1 font-mono text-white"
                      >
                        {prefixOptions.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                        {!prefixOptions.includes(activeAnim.anim) && (
                          <option value={activeAnim.anim}>{activeAnim.anim}</option>
                        )}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={activeAnim.anim}
                        onChange={(e) => updateAnim(selectedAnimIdx, { anim: e.target.value })}
                        className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2 py-1 font-mono text-white"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-400">Offset X</label>
                    <input
                      type="number"
                      value={activeAnim.x}
                      onChange={(e) => updateAnim(selectedAnimIdx, { x: Number(e.target.value) || 0 })}
                      className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2 py-1 font-mono-tabular text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">Offset Y</label>
                    <input
                      type="number"
                      value={activeAnim.y}
                      onChange={(e) => updateAnim(selectedAnimIdx, { y: Number(e.target.value) || 0 })}
                      className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2 py-1 font-mono-tabular text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">FPS</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={activeAnim.fps}
                      onChange={(e) => updateAnim(selectedAnimIdx, { fps: Math.max(1, Number(e.target.value) || 24) })}
                      className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2 py-1 font-mono-tabular text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-3 text-slate-300">
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={activeAnim.loop}
                        onChange={(e) => updateAnim(selectedAnimIdx, { loop: e.target.checked })}
                        className="accent-[#F5A623]"
                      />
                      loop
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={activeAnim.forced}
                        onChange={(e) => updateAnim(selectedAnimIdx, { forced: e.target.checked })}
                        className="accent-[#F5A623]"
                      />
                      forced
                    </label>
                  </div>
                  <button
                    onClick={() => {
                      setCharData((prev) => ({
                        ...prev,
                        anims: prev.anims.filter((_, i) => i !== selectedAnimIdx),
                      }));
                      setSelectedAnimIdx(0);
                    }}
                    className="flex items-center gap-1 text-red-400 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* XML Preview Modal */}
      {showXmlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#141822]">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <span className="font-mono text-xs font-semibold text-white">{charData.name}.xml</span>
              <button onClick={() => setShowXmlModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto bg-[#0B0D12] p-5 font-mono text-xs text-slate-200 leading-relaxed">
              {xmlPreview}
            </pre>
            <div className="flex justify-end border-t border-white/10 px-5 py-3">
              <button
                onClick={() => downloadXml(`${charData.name || 'character'}.xml`, xmlPreview)}
                className="flex items-center gap-1.5 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold text-[#0E1015]"
              >
                <Download className="h-3.5 w-3.5" />
                Download {charData.name}.xml
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
