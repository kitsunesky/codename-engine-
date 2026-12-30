import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCode2,
  Image as ImageIcon,
  Layers,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  RuntimeCharacterAsset,
  RuntimeStageAsset,
  RuntimeWeekAsset,
  StoredCharacterAsset,
  StoredStageAsset,
  StoredWeekAsset,
} from '../types/codenameXml';
import {
  parseCharacterXml,
  parseSparrowXml,
  parseStageXml,
  parseWeekXml,
} from '../engine/codenameXmlParser';
import {
  deleteCharacterAsset,
  deleteStageAsset,
  deleteWeekAsset,
  saveCharacterAsset,
  saveStageAsset,
  saveWeekAsset,
} from '../engine/assetStorage';
import {
  SAMPLE_CHARACTER_XML,
  SAMPLE_STAGE_XML,
  SAMPLE_WEEK_XML,
  generateSampleXmlPack,
} from '../engine/demoXmlAssets';
import { SparrowPreviewCanvas } from './SparrowPreviewCanvas';
import { StagePreviewCanvas } from './StagePreviewCanvas';
import { sharedAudioEngine } from '../engine/audioEngine';

interface XmlAssetStudioProps {
  characters: RuntimeCharacterAsset[];
  stages: RuntimeStageAsset[];
  weeks: RuntimeWeekAsset[];
  activeOpponentCharId: string | null;
  activePlayerCharId: string | null;
  activeGfCharId: string | null;
  activeStageId: string | null;
  onAssignOpponent: (id: string | null) => void;
  onAssignPlayer: (id: string | null) => void;
  onAssignGf: (id: string | null) => void;
  onAssignStage: (id: string | null) => void;
  onAssetsChanged: () => Promise<void>;
  initialSection?: 'characters' | 'stages' | 'weeks';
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

export function XmlAssetStudio({
  characters,
  stages,
  weeks,
  activeOpponentCharId,
  activePlayerCharId,
  activeGfCharId,
  activeStageId,
  onAssignOpponent,
  onAssignPlayer,
  onAssignGf,
  onAssignStage,
  onAssetsChanged,
  initialSection = 'characters',
}: XmlAssetStudioProps) {
  const [section, setSection] = useState<'characters' | 'stages' | 'weeks'>(initialSection);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Selected preview items
  const [selectedCharId, setSelectedCharId] = useState<string | null>(characters[0]?.id ?? null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(stages[0]?.id ?? null);

  // File inputs
  const charInputRef = useRef<HTMLInputElement | null>(null);
  const stageInputRef = useRef<HTMLInputElement | null>(null);
  const weekInputRef = useRef<HTMLInputElement | null>(null);

  const selectedChar = characters.find((c) => c.id === selectedCharId) || characters[0] || null;
  const selectedStage = stages.find((s) => s.id === selectedStageId) || stages[0] || null;

  const flashSuccess = (msg: string) => {
    setErrorMsg(null);
    setSuccessMsg(msg);
    sharedAudioEngine.playMenuSfx('confirm');
  };

  const handleLoadSamplePack = async () => {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const pack = await generateSampleXmlPack();
      await saveCharacterAsset(pack.character);
      await saveStageAsset(pack.stage);
      await saveWeekAsset(pack.week);
      await onAssetsChanged();
      setSelectedCharId(pack.character.id);
      setSelectedStageId(pack.stage.id);
      onAssignOpponent(pack.character.id);
      flashSuccess(
        'Generated and installed sample Volt Sparrow character (.png + .xml + character.xml), cyber-deck stage.xml, and Volt Demo Session week.xml.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate sample XML pack.');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Imports any combination of `character.xml`, Sparrow `.xml` (`<TextureAtlas>`), and `.png` spritesheet.
   */
  const handleCharacterFiles = async (files: FileList) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      let charXmlText: string | null = null;
      let charFileName = 'custom-character';
      let atlasXmlText: string | null = null;
      let pngFile: File | null = null;

      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.xml')) {
          const text = await file.text();
          if (/<TextureAtlas[\s>]/i.test(text)) {
            atlasXmlText = text;
          } else if (/<character[\s>]/i.test(text)) {
            charXmlText = text;
            charFileName = file.name.replace(/\.xml$/i, '');
          }
        } else if (/\.(png|webp)$/i.test(lower)) {
          pngFile = file;
        }
      }

      if (!charXmlText && !atlasXmlText) {
        throw new Error(
          'Include a character.xml (<character>) and/or a Sparrow spritesheet XML (<TextureAtlas>).',
        );
      }

      const atlasData = atlasXmlText ? parseSparrowXml(atlasXmlText) : undefined;
      const charData = charXmlText
        ? parseCharacterXml(charXmlText, charFileName)
        : parseCharacterXml(
            `<character name="${(pngFile?.name || 'sparrow-char').replace(/\.(png|webp)$/i, '')}" sprite="atlas">
              ${Object.keys(atlasData?.animationsByPrefix || {})
                .map((prefix) => `<anim name="${prefix}" anim="${prefix}" fps="24" loop="${prefix.toLowerCase().includes('idle')}" />`)
                .join('\n')}
            </character>`,
            'sparrow-char',
          );

      const id = `char-${charData.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-${Date.now()}`;
      const record: StoredCharacterAsset = {
        id,
        name: charData.name,
        xmlText: charXmlText || '',
        data: charData,
        atlasXmlText: atlasXmlText || undefined,
        atlasData,
        imageBlob: pngFile || undefined,
        hasAtlas: Boolean(atlasData && pngFile),
        importedAt: new Date().toISOString(),
      };

      await saveCharacterAsset(record);
      await onAssetsChanged();
      setSelectedCharId(id);
      flashSuccess(
        `Imported character "${charData.name}" (${charData.anims.length} anims${record.hasAtlas ? `, ${atlasData?.frames.length} Sparrow frames` : ''}).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import character XML.');
    } finally {
      setBusy(false);
    }
  };

  const handleStageFiles = async (files: FileList) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      let stageXmlText: string | null = null;
      let stageName = 'custom-stage';
      const sprites: Record<string, Blob> = {};
      const spriteAtlases: Record<string, string> = {};

      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.xml')) {
          const text = await file.text();
          if (/<stage[\s>]/i.test(text)) {
            stageXmlText = text;
            stageName = file.name.replace(/\.xml$/i, '');
          } else if (/<TextureAtlas[\s>]/i.test(text)) {
            const key = lower.replace(/\.xml$/, '');
            spriteAtlases[key] = text;
          }
        } else if (/\.(png|jpg|jpeg|webp)$/i.test(lower)) {
          const key = lower.replace(/\.(png|jpg|jpeg|webp)$/, '');
          sprites[key] = file;
        }
      }

      if (!stageXmlText) {
        throw new Error('Please include a valid Codename Engine stage.xml file (<stage>).');
      }

      const data = parseStageXml(stageXmlText, stageName);
      const id = `stage-${data.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-${Date.now()}`;
      const record: StoredStageAsset = {
        id,
        name: data.name,
        xmlText: stageXmlText,
        data,
        sprites,
        spriteAtlases,
        importedAt: new Date().toISOString(),
      };

      await saveStageAsset(record);
      await onAssetsChanged();
      setSelectedStageId(id);
      flashSuccess(
        `Imported stage "${data.name}" (${data.elements.length} layers, ${Object.keys(sprites).length} sprite textures).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import stage.xml.');
    } finally {
      setBusy(false);
    }
  };

  const handleWeekFiles = async (files: FileList) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      let weekXmlText: string | null = null;
      let weekFileName = 'custom-week';
      let bannerBlob: Blob | undefined;

      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.xml')) {
          const text = await file.text();
          if (/<week[\s>]/i.test(text)) {
            weekXmlText = text;
            weekFileName = file.name.replace(/\.xml$/i, '');
          }
        } else if (/\.(png|jpg|jpeg|webp)$/i.test(lower)) {
          bannerBlob = file;
        }
      }

      if (!weekXmlText) {
        throw new Error('Please include a valid Codename Engine weeks/*.xml file (<week>).');
      }

      const data = parseWeekXml(weekXmlText, weekFileName);
      const id = `week-${data.id}-${Date.now()}`;
      const record: StoredWeekAsset = {
        id,
        name: data.name,
        xmlText: weekXmlText,
        data,
        bannerBlob,
        importedAt: new Date().toISOString(),
      };

      await saveWeekAsset(record);
      await onAssetsChanged();
      flashSuccess(
        `Imported week "${data.name}" (${data.songs.length} songs). It is now available in Story Mode.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import week XML.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-lg bg-[#151822] p-1 border border-white/8">
          {(
            [
              { id: 'characters', label: `Characters (${characters.length})` },
              { id: 'stages', label: `Stages (${stages.length})` },
              { id: 'weeks', label: `Weeks (${weeks.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                sharedAudioEngine.playMenuSfx('scroll');
                setSection(tab.id);
              }}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                section === tab.id ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              downloadXml('volt-character.xml', SAMPLE_CHARACTER_XML);
              downloadXml('cyber-deck-stage.xml', SAMPLE_STAGE_XML);
              downloadXml('volt-week.xml', SAMPLE_WEEK_XML);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#161A24] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2330] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Sample XMLs
          </button>
          <button
            disabled={busy}
            onClick={handleLoadSamplePack}
            className="flex items-center gap-1.5 rounded-lg border border-[#F5A623]/40 bg-[#F5A623]/12 px-3.5 py-2 text-xs font-semibold text-[#F5A623] hover:bg-[#F5A623]/20 disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busy ? 'Generating...' : 'Load Sample Sparrow Pack'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-300">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm text-emerald-300">
          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* ---------------- CHARACTERS + SPARROW ---------------- */}
      {section === 'characters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="rounded-xl border border-dashed border-white/15 bg-[#151822] p-6 text-center">
              <FileCode2 className="mx-auto h-7 w-7 text-[#F5A623] mb-2" />
              <h3 className="font-display italic text-2xl font-bold uppercase text-white">
                Import character.xml + Sparrow
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Select <code className="text-slate-200">character.xml</code> together with a Sparrow{' '}
                <code className="text-slate-200">.png</code> + <code className="text-slate-200">.xml</code> atlas.
              </p>
              <button
                disabled={busy}
                onClick={() => charInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold uppercase text-[#0E1015] hover:bg-[#FFB740]"
              >
                <Upload className="h-3.5 w-3.5" />
                Select Character Files
              </button>
              <input
                ref={charInputRef}
                type="file"
                multiple
                accept=".xml,.png,.webp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) handleCharacterFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              {characters.length === 0 ? (
                <div className="rounded-xl border border-white/8 bg-[#151822] p-5 text-center text-xs text-slate-400">
                  No characters imported yet. Click &ldquo;Load Sample Sparrow Pack&rdquo; above to preview a live animated spritesheet.
                </div>
              ) : (
                characters.map((ch) => {
                  const isSel = selectedChar?.id === ch.id;
                  const isOpp = activeOpponentCharId === ch.id;
                  const isPly = activePlayerCharId === ch.id;
                  const isGf = activeGfCharId === ch.id;
                  const isAnimate = ch.atlasKind === 'animate';
                  const atlasLabel = isAnimate
                    ? `${ch.animateData?.spritemap.ATLAS.SPRITES.length || 0} slices · Animate Atlas`
                    : ch.hasAtlas
                      ? `${ch.atlasData?.frames.length || 0} frames`
                      : 'XML only';
                  return (
                    <div
                      key={ch.id}
                      onClick={() => setSelectedCharId(ch.id)}
                      className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                        isSel ? 'border-[#F5A623] bg-[#1C2130]' : 'border-white/8 bg-[#151822] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-display italic text-2xl font-bold uppercase text-white truncate">
                            {ch.name}
                          </div>
                          <div className="text-xs text-slate-400">
                            <span>{ch.data.anims.length} anims</span>
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            <span>{atlasLabel}</span>
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            <span className="font-mono-tabular">{ch.data.scale.toFixed(2)}x</span>
                          </div>
                        </div>
                        {ch.isBuiltin ? (
                          <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap pt-1">
                            Built-in Test
                          </span>
                        ) : (
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              await deleteCharacterAsset(ch.id);
                              if (activeOpponentCharId === ch.id) onAssignOpponent(null);
                              if (activePlayerCharId === ch.id) onAssignPlayer(null);
                              if (activeGfCharId === ch.id) onAssignGf(null);
                              await onAssetsChanged();
                            }}
                            aria-label={`Delete ${ch.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-red-500/25 text-red-400 hover:bg-red-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {ch.hasAtlas && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onAssignOpponent(isOpp ? null : ch.id);
                            }}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              isOpp
                                ? 'border-[#F5A623] bg-[#F5A623] text-[#0E1015]'
                                : 'border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            {isOpp ? 'Active Opponent' : 'Use as Opponent'}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onAssignPlayer(isPly ? null : ch.id);
                            }}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              isPly
                                ? 'border-[#00C8E6] bg-[#00C8E6] text-[#0E1015]'
                                : 'border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            {isPly ? 'Active Player' : 'Use as Player'}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onAssignGf(isGf ? null : ch.id);
                            }}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              isGf
                                ? 'border-[#F9393F] bg-[#F9393F] text-white'
                                : 'border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            {isGf ? 'Active GF' : 'Use as GF'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            {selectedChar ? (
              <SparrowPreviewCanvas character={selectedChar} />
            ) : (
              <div className="flex h-[340px] flex-col items-center justify-center rounded-xl border border-white/10 bg-[#0D1017] p-6 text-center text-sm text-slate-400">
                Import a character or load the Sample Sparrow Pack to test the animator.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- STAGES ---------------- */}
      {section === 'stages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="rounded-xl border border-dashed border-white/15 bg-[#151822] p-6 text-center">
              <Layers className="mx-auto h-7 w-7 text-[#F5A623] mb-2" />
              <h3 className="font-display italic text-2xl font-bold uppercase text-white">
                Import stage.xml + Sprites
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Select <code className="text-slate-200">stage.xml</code> and any referenced PNG/JPG stage textures.
              </p>
              <button
                disabled={busy}
                onClick={() => stageInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold uppercase text-[#0E1015] hover:bg-[#FFB740]"
              >
                <Upload className="h-3.5 w-3.5" />
                Select Stage Files
              </button>
              <input
                ref={stageInputRef}
                type="file"
                multiple
                accept=".xml,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) handleStageFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              {stages.length === 0 ? (
                <div className="rounded-xl border border-white/8 bg-[#151822] p-5 text-center text-xs text-slate-400">
                  No stages imported yet.
                </div>
              ) : (
                stages.map((st) => {
                  const isSel = selectedStage?.id === st.id;
                  const isActive = activeStageId === st.id;
                  return (
                    <div
                      key={st.id}
                      onClick={() => setSelectedStageId(st.id)}
                      className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                        isSel ? 'border-[#F5A623] bg-[#1C2130]' : 'border-white/8 bg-[#151822] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-display italic text-2xl font-bold uppercase text-white">
                            {st.name}
                          </div>
                          <div className="text-xs text-slate-400">
                            {st.data.elements.length} layers · zoom {st.data.zoom.toFixed(2)}
                          </div>
                        </div>
                        <button
                          onClick={async (e) => {
                            e.stopPropagation();
                            await deleteStageAsset(st.id);
                            if (activeStageId === st.id) onAssignStage(null);
                            await onAssetsChanged();
                          }}
                          aria-label={`Delete ${st.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-red-500/25 text-red-400 hover:bg-red-500/15"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-3">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onAssignStage(isActive ? null : st.id);
                          }}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            isActive
                              ? 'border-[#F5A623] bg-[#F5A623] text-[#0E1015]'
                              : 'border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {isActive ? 'Active Stage in Gameplay' : 'Use in Gameplay'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-7 flex flex-col gap-4">
            {selectedStage ? (
              <>
                <StagePreviewCanvas stage={selectedStage} />
                <div className="rounded-xl border border-white/10 bg-[#121620] p-4">
                  <div className="text-xs font-semibold text-white mb-2.5">Parsed Z-Order Layer Stack</div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-white/6 text-xs font-mono-tabular">
                    {selectedStage.data.elements.map((el, i) => (
                      <div key={el.id} className="flex items-center justify-between py-1.5 text-slate-300">
                        <span>
                          {i + 1}. &lt;{el.kind}&gt; <span className="text-white">{el.name}</span>
                        </span>
                        <span className="text-slate-500">
                          ({el.x}, {el.y}) · scroll {el.scrollX.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-[310px] items-center justify-center rounded-xl border border-white/10 bg-[#0D1017] p-6 text-sm text-slate-400">
                Import a stage.xml or load the Sample Sparrow Pack to preview layers.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- WEEKS ---------------- */}
      {section === 'weeks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 rounded-xl border border-dashed border-white/15 bg-[#151822] p-6 text-center">
            <ImageIcon className="mx-auto h-7 w-7 text-[#F5A623] mb-2" />
            <h3 className="font-display italic text-2xl font-bold uppercase text-white">
              Import weeks/*.xml
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Select a Codename Engine <code className="text-slate-200">week.xml</code> and optional banner image. Imported weeks automatically appear in Story Mode.
            </p>
            <button
              disabled={busy}
              onClick={() => weekInputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold uppercase text-[#0E1015] hover:bg-[#FFB740]"
            >
              <Upload className="h-3.5 w-3.5" />
              Select Week XML
            </button>
            <input
              ref={weekInputRef}
              type="file"
              multiple
              accept=".xml,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleWeekFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          <div className="lg:col-span-7 flex flex-col gap-3">
            {weeks.length === 0 ? (
              <div className="rounded-xl border border-white/8 bg-[#151822] p-8 text-center text-sm text-slate-400">
                No week XML files imported yet.
              </div>
            ) : (
              weeks.map((wk) => (
                <div key={wk.id} className="rounded-xl border border-white/10 bg-[#161A24] p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-display italic text-3xl font-extrabold uppercase text-white">
                        {wk.data.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        <span>Chars: {wk.data.chars.join(', ')}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>Diffs: {wk.data.difficulties.join(', ')}</span>
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await deleteWeekAsset(wk.id);
                        await onAssetsChanged();
                      }}
                      aria-label={`Delete ${wk.data.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-md border border-red-500/25 text-red-400 hover:bg-red-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 text-xs font-mono-tabular">
                    {wk.data.songs.map((s, idx) => (
                      <span
                        key={`${s.name}-${idx}`}
                        className="rounded border border-white/10 bg-[#0E1015] px-2.5 py-1 text-slate-200"
                      >
                        {idx + 1}. {s.displayName || s.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
