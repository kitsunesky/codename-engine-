import { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  FileAudio,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ModImportReport, SongEntry, StoredModRecord } from '../types/codename';
import {
  buildSampleModFiles,
  classifyUploadedFiles,
  validateAndBuildMod,
  type ClassifiedModFiles,
  type ParsedModResult,
} from '../engine/codenameParser';
import {
  parseCharacterXml,
  parseSparrowXml,
  parseStageXml,
} from '../engine/codenameXmlParser';
import { matchCharacterAsset, matchStageAsset } from '../engine/modBinding';
import { saveCharacterAsset, saveStageAsset } from '../engine/assetStorage';
import { saveModToDB } from '../engine/storage';
import { COVER_DEMO_TRACK, STAGE_NEON_ALLEY_BG } from '../data/demoTrack';
import { sharedAudioEngine } from '../engine/audioEngine';
import { XmlAssetStudio } from './XmlAssetStudio';
import { ModPackagerView } from './ModPackagerView';
import type {
  RuntimeCharacterAsset,
  RuntimeStageAsset,
  RuntimeWeekAsset,
} from '../types/codenameXml';

interface ModImporterViewProps {
  allSongs: SongEntry[];
  installedMods: SongEntry[];
  onModImported: (song: SongEntry) => void;
  onDeleteMod: (songId: string) => void;
  onPlaySong: (song: SongEntry, difficulty: string) => void;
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
  onZipImported: () => Promise<void>;
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const EMPTY_FILES: ClassifiedModFiles = {
  metaFile: null,
  chartFiles: [],
  eventsFiles: [],
  instFile: null,
  voicesFile: null,
  opponentVoicesFile: null,
  playerVoicesFile: null,
  coverFile: null,
  xmlFiles: [],
  imageFiles: [],
  jsScriptFiles: [],
  hxScriptFiles: [],
  unrecognized: [],
};

export function ModImporterView({
  allSongs,
  installedMods,
  onModImported,
  onDeleteMod,
  onPlaySong,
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
  onZipImported,
}: ModImporterViewProps) {
  const [modTab, setModTab] = useState<'songs' | 'xml' | 'zip'>('songs');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [staged, setStaged] = useState<ClassifiedModFiles>(EMPTY_FILES);
  const [parsed, setParsed] = useState<ParsedModResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lastReport, setLastReport] = useState<ModImportReport | null>(null);

  const processFiles = async (incoming: FileList | File[], merge = false) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const nextClass = classifyUploadedFiles(incoming);

    const combined: ClassifiedModFiles = merge
      ? {
          metaFile: nextClass.metaFile || staged.metaFile,
          chartFiles:
            nextClass.chartFiles.length > 0
              ? [
                  ...staged.chartFiles.filter(
                    (old) => !nextClass.chartFiles.some((n) => n.difficulty === old.difficulty),
                  ),
                  ...nextClass.chartFiles,
                ]
              : staged.chartFiles,
          eventsFiles: [...staged.eventsFiles, ...nextClass.eventsFiles],
          instFile: nextClass.instFile || staged.instFile,
          voicesFile: nextClass.voicesFile || staged.voicesFile,
          opponentVoicesFile: nextClass.opponentVoicesFile || staged.opponentVoicesFile,
          playerVoicesFile: nextClass.playerVoicesFile || staged.playerVoicesFile,
          coverFile: nextClass.coverFile || staged.coverFile,
          xmlFiles: [...staged.xmlFiles, ...nextClass.xmlFiles],
          imageFiles: [...staged.imageFiles, ...nextClass.imageFiles],
          jsScriptFiles: [...staged.jsScriptFiles, ...nextClass.jsScriptFiles],
          hxScriptFiles: [...staged.hxScriptFiles, ...nextClass.hxScriptFiles],
          unrecognized: [...staged.unrecognized, ...nextClass.unrecognized],
        }
      : nextClass;

    setStaged(combined);

    if (combined.chartFiles.length === 0) {
      setParsed(null);
      return;
    }

    try {
      const result = await validateAndBuildMod(combined);
      setParsed(result);
    } catch (err) {
      setParsed(null);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse mod files.');
    }
  };

  const handleImportSave = async (playImmediately = false) => {
    if (!parsed) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const reportWarnings = [...parsed.warnings];
      const charAtlasXmlBySlug = new Map<string, string>();
      const imageBlobBySlug = new Map<string, Blob>();
      for (const imgFile of staged.imageFiles) {
        const slug = imgFile.name.toLowerCase().replace(/\.(png|jpg|jpeg|webp)$/i, '');
        imageBlobBySlug.set(slug, imgFile);
      }

      const pendingCharXmls: { slug: string; text: string }[] = [];
      const pendingStageXmls: { slug: string; text: string }[] = [];

      for (const xmlFile of staged.xmlFiles) {
        const text = await xmlFile.text();
        const slug = xmlFile.name.toLowerCase().replace(/\.xml$/i, '');
        if (/<character[\s>]/i.test(text)) {
          pendingCharXmls.push({ slug, text });
        } else if (/<stage[\s>]/i.test(text)) {
          pendingStageXmls.push({ slug, text });
        } else if (/<TextureAtlas[\s>]/i.test(text)) {
          charAtlasXmlBySlug.set(slug, text);
        }
      }

      const newlyAddedChars: { id: string; name: string; data: { name: string } }[] = [];
      for (const ch of pendingCharXmls) {
        try {
          const data = parseCharacterXml(ch.text, ch.slug);
          const sprKey = (data.sprite || ch.slug).toLowerCase();
          const atlasXmlText = charAtlasXmlBySlug.get(sprKey) || charAtlasXmlBySlug.get(ch.slug);
          const imageBlob = imageBlobBySlug.get(sprKey) || imageBlobBySlug.get(ch.slug);
          const atlasData = atlasXmlText ? parseSparrowXml(atlasXmlText) : undefined;
          const charId = `mod-char-${ch.slug}-${Date.now()}-${newlyAddedChars.length}`;
          await saveCharacterAsset({
            id: charId,
            name: data.name,
            xmlText: ch.text,
            data,
            atlasXmlText,
            atlasData,
            imageBlob,
            hasAtlas: Boolean(atlasData && imageBlob),
            importedAt: new Date().toISOString(),
          });
          newlyAddedChars.push({ id: charId, name: data.name, data });
        } catch {
          reportWarnings.push(`Skipped invalid bundled character XML: ${ch.slug}.xml.`);
        }
      }

      const newlyAddedStages: { id: string; name: string; data: { name: string } }[] = [];
      for (const st of pendingStageXmls) {
        try {
          const data = parseStageXml(st.text, st.slug);
          const spritesObj: Record<string, Blob> = {};
          const atlasesObj: Record<string, string> = {};
          for (const el of data.elements) {
            if (el.kind === 'sprite' && el.sprite) {
              const key = el.sprite.toLowerCase().replace(/\.(png|jpg|jpeg|webp)$/i, '');
              if (imageBlobBySlug.has(key)) spritesObj[key] = imageBlobBySlug.get(key)!;
              if (charAtlasXmlBySlug.has(key)) atlasesObj[key] = charAtlasXmlBySlug.get(key)!;
            }
          }
          const stageId = `mod-stage-${st.slug}-${Date.now()}-${newlyAddedStages.length}`;
          await saveStageAsset({
            id: stageId,
            name: data.name,
            xmlText: st.text,
            data,
            sprites: spritesObj,
            spriteAtlases: atlasesObj,
            importedAt: new Date().toISOString(),
          });
          newlyAddedStages.push({ id: stageId, name: data.name, data });
        } catch {
          reportWarnings.push(`Skipped invalid bundled stage XML: ${st.slug}.xml.`);
        }
      }

      if (newlyAddedChars.length > 0 || newlyAddedStages.length > 0) {
        await onAssetsChanged();
      }

      // Auto-match bundled/library characters & stage to this song record
      const allCandidateChars = [...newlyAddedChars, ...characters];
      const allCandidateStages = [...newlyAddedStages, ...stages];

      const primaryChart = parsed.charts.hard || parsed.charts.normal || Object.values(parsed.charts)[0];
      const oppReq = primaryChart?.strumLines.find((s) => s.type === 0)?.characters?.[0];
      const plyReq = primaryChart?.strumLines.find((s) => s.type === 1)?.characters?.[0];
      const gfReq = primaryChart?.strumLines.find((s) => s.type === 2)?.characters?.[0];
      const stageReq = parsed.meta.stage || primaryChart?.stage;

      const matchedOpp = matchCharacterAsset(oppReq, allCandidateChars);
      const matchedPly = matchCharacterAsset(plyReq, allCandidateChars);
      const matchedGf = matchCharacterAsset(gfReq, allCandidateChars);
      const matchedStage =
        matchStageAsset(stageReq, allCandidateStages) ||
        (newlyAddedStages.length === 1 ? newlyAddedStages[0] : undefined);

      const audioStems: string[] = [];
      if (staged.instFile) audioStems.push(staged.instFile.name);
      if (staged.voicesFile) audioStems.push(staged.voicesFile.name);
      if (staged.opponentVoicesFile) audioStems.push(staged.opponentVoicesFile.name);
      if (staged.playerVoicesFile) audioStems.push(staged.playerVoicesFile.name);

      const matchedCharacters: ModImportReport['matchedCharacters'] = [];
      if (oppReq) matchedCharacters.push({ slot: 'opponent', requested: oppReq, matched: matchedOpp?.name });
      if (plyReq) matchedCharacters.push({ slot: 'player', requested: plyReq, matched: matchedPly?.name });
      if (gfReq) matchedCharacters.push({ slot: 'gf', requested: gfReq, matched: matchedGf?.name });

      const report: ModImportReport = {
        charts: Object.keys(parsed.charts),
        audioStems,
        hasCoverArt: Boolean(staged.coverFile),
        stageName: matchedStage?.name || stageReq,
        stageMatched: Boolean(matchedStage),
        matchedCharacters,
        eventCount: parsed.events.length,
        jsScriptName: parsed.scriptName,
        skippedHxScripts: parsed.skippedHxScripts,
        warnings: reportWarnings,
      };

      const id = `mod-${parsed.meta.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}-${Date.now()}`;
      const record: StoredModRecord = {
        id,
        source: 'mod',
        meta: parsed.meta,
        charts: parsed.charts,
        events: parsed.events,
        stageBackgroundUrl: STAGE_NEON_ALLEY_BG,
        coverArtUrl: COVER_DEMO_TRACK,
        accentColor: parsed.meta.color || '#F5A623',
        description: `Imported ${parsed.detectedFormat === 'codename' ? 'Codename Engine' : 'converted FNF'} chart package.`,
        importedAt: new Date().toISOString(),
        boundStageId: matchedStage?.id,
        boundOpponentCharId: matchedOpp?.id,
        boundPlayerCharId: matchedPly?.id,
        boundGfCharId: matchedGf?.id,
        scriptSource: parsed.scriptSource,
        scriptName: parsed.scriptName,
        skippedHxScripts: parsed.skippedHxScripts,
        importReport: report,
        audioInfo: {
          hasInst: Boolean(staged.instFile),
          hasVoices: Boolean(staged.voicesFile),
          hasOpponentVoices: Boolean(staged.opponentVoicesFile),
          hasPlayerVoices: Boolean(staged.playerVoicesFile),
          instName: staged.instFile?.name,
          voicesName: staged.voicesFile?.name,
        },
        audio: {
          instBlob: staged.instFile || undefined,
          voicesBlob: staged.voicesFile || undefined,
          opponentVoicesBlob: staged.opponentVoicesFile || undefined,
          playerVoicesBlob: staged.playerVoicesFile || undefined,
          coverBlob: staged.coverFile || undefined,
        },
      };

      await saveModToDB(record);

      const coverUrl = staged.coverFile ? URL.createObjectURL(staged.coverFile) : COVER_DEMO_TRACK;
      // Use uploaded cover/stage artwork as background when no stage XML was matched
      const stageBgUrl = matchedStage ? STAGE_NEON_ALLEY_BG : coverUrl || STAGE_NEON_ALLEY_BG;
      const entry: SongEntry = {
        id: record.id,
        source: 'mod',
        meta: record.meta,
        charts: record.charts,
        events: record.events,
        stageBackgroundUrl: stageBgUrl,
        coverArtUrl: coverUrl,
        accentColor: record.accentColor,
        description: record.description,
        importedAt: record.importedAt,
        boundStageId: record.boundStageId,
        boundOpponentCharId: record.boundOpponentCharId,
        boundPlayerCharId: record.boundPlayerCharId,
        boundGfCharId: record.boundGfCharId,
        scriptSource: record.scriptSource,
        scriptName: record.scriptName,
        skippedHxScripts: record.skippedHxScripts,
        importReport: report,
        audioInfo: record.audioInfo,
      };

      onModImported(entry);
      setLastReport(report);
      sharedAudioEngine.playMenuSfx('confirm');
      setSuccessMsg(`Imported "${entry.meta.displayName || entry.meta.name}" into your local library.`);
      setStaged(EMPTY_FILES);
      setParsed(null);

      if (playImmediately) {
        const firstDiff = Object.keys(entry.charts)[0] || 'hard';
        onPlaySong(entry, firstDiff);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save mod to browser storage.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSample = async () => {
    const sample = buildSampleModFiles();
    const metaFile = new File([sample.metaJson], 'meta.json', { type: 'application/json' });
    const chartFile = new File([sample.chartJson], 'hard.json', { type: 'application/json' });
    await processFiles([metaFile, chartFile], false);
  };

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display italic text-5xl font-extrabold uppercase tracking-tight text-white">
            Mod Importer
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Load Codename Engine songs (meta.json, chart.json, audio) plus character.xml, stage.xml, weeks/*.xml, and Sparrow atlases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#151822] p-1 border border-white/8">
            <button
              onClick={() => {
                sharedAudioEngine.playMenuSfx('scroll');
                setModTab('songs');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                modTab === 'songs' ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
              }`}
            >
              Song Packages
            </button>
            <button
              onClick={() => {
                sharedAudioEngine.playMenuSfx('scroll');
                setModTab('xml');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                modTab === 'xml' ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
              }`}
            >
              XML &amp; Sparrow
            </button>
            <button
              onClick={() => {
                sharedAudioEngine.playMenuSfx('scroll');
                setModTab('zip');
              }}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                modTab === 'zip' ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
              }`}
            >
              .zip Packager
            </button>
          </div>
          {modTab === 'songs' && (
            <>
              <button
                onClick={() => {
                  const s = buildSampleModFiles();
                  downloadTextFile('meta.json', s.metaJson);
                  downloadTextFile('hard.json', s.chartJson);
                }}
                className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#161A24] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E2330] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download Templates
              </button>
              <button
                onClick={handleLoadSample}
                className="flex items-center gap-2 rounded-lg border border-[#F5A623]/40 bg-[#F5A623]/10 px-4 py-2 text-xs font-semibold text-[#F5A623] hover:bg-[#F5A623]/20 whitespace-nowrap"
              >
                Stage Sample Mod
              </button>
            </>
          )}
        </div>
      </div>

      {modTab === 'zip' ? (
        <div className="mt-8">
          <ModPackagerView
            songs={allSongs}
            characters={characters}
            stages={stages}
            weeks={weeks}
            onZipImported={onZipImported}
          />
        </div>
      ) : modTab === 'xml' ? (
        <div className="mt-8">
          <XmlAssetStudio
            characters={characters}
            stages={stages}
            weeks={weeks}
            activeOpponentCharId={activeOpponentCharId}
            activePlayerCharId={activePlayerCharId}
            activeGfCharId={activeGfCharId}
            activeStageId={activeStageId}
            onAssignOpponent={onAssignOpponent}
            onAssignPlayer={onAssignPlayer}
            onAssignGf={onAssignGf}
            onAssignStage={onAssignStage}
            onAssetsChanged={onAssetsChanged}
          />
        </div>
      ) : (
        <>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Drop Zone & Staged Files */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                processFiles(e.dataTransfer.files, true);
              }
            }}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
              isDragging
                ? 'border-[#F5A623] bg-[#F5A623]/10'
                : 'border-white/15 bg-[#151822] hover:border-white/30'
            }`}
          >
            <Upload className="h-9 w-9 text-[#F5A623] mb-3" />
            <h2 className="font-display italic text-3xl font-bold uppercase text-white">
              Drop Mod Files Here
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-400">
              Accepts Codename Engine <code className="text-slate-200">meta.json</code>,{' '}
              <code className="text-slate-200">charts/*.json</code> (or legacy FNF JSON charts),{' '}
              <code className="text-slate-200">Inst.ogg/.mp3/.wav</code>, and{' '}
              <code className="text-slate-200">Voices.ogg/.mp3/.wav</code>.
            </p>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-2 rounded-lg bg-[#F5A623] px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-[#0E1015] hover:bg-[#FFB740]"
              >
                <FileJson className="h-4 w-4" />
                Select Files
              </button>
              <button
                onClick={() => folderInputRef.current?.click()}
                className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
              >
                <FolderOpen className="h-4 w-4" />
                Select Song Folder
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".json,.xml,.js,.mjs,.hx,.hxs,.hxc,.ogg,.mp3,.wav,.m4a,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) processFiles(e.target.files, true);
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              webkitdirectory=""
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) processFiles(e.target.files, false);
                e.target.value = '';
              }}
            />
          </div>

          {/* Slot Status Checklist */}
          <div className="rounded-xl border border-white/10 bg-[#161A24] p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Detected Package Slots</h3>
              {(staged.metaFile || staged.chartFiles.length > 0 || staged.instFile) && (
                <button
                  onClick={() => {
                    setStaged(EMPTY_FILES);
                    setParsed(null);
                    setErrorMsg(null);
                  }}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Clear staged
                </button>
              )}
            </div>

            <div className="mt-4 divide-y divide-white/8 text-sm">
              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <FileJson className="h-4 w-4 text-slate-400" />
                  <span>meta.json</span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 truncate max-w-[220px]">
                  {staged.metaFile ? staged.metaFile.name : 'Optional (auto-generated)'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <FileJson className="h-4 w-4 text-slate-400" />
                  <span>Chart JSONs</span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 truncate max-w-[240px]">
                  {staged.chartFiles.length > 0
                    ? staged.chartFiles.map((c) => `${c.difficulty} (${c.file.name})`).join(', ')
                    : 'Required'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <FileAudio className="h-4 w-4 text-slate-400" />
                  <span>Instrumental (Inst)</span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 truncate max-w-[220px]">
                  {staged.instFile ? staged.instFile.name : 'Not attached'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <FileAudio className="h-4 w-4 text-slate-400" />
                  <span>Vocals (Voices)</span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 truncate max-w-[220px]">
                  {staged.voicesFile
                    ? staged.voicesFile.name
                    : staged.opponentVoicesFile || staged.playerVoicesFile
                      ? 'Split Opp / Player stems'
                      : 'Optional'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <ImageIcon className="h-4 w-4 text-slate-400" />
                  <span>Cover Art / Images</span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 truncate max-w-[220px]">
                  {staged.coverFile
                    ? `${staged.coverFile.name}${staged.imageFiles.length > 1 ? ` (+${staged.imageFiles.length - 1})` : ''}`
                    : 'Optional (uses default)'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <Sparkles className="h-4 w-4 text-slate-400" />
                  <span>Events &amp; XML Assets</span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 truncate max-w-[240px]">
                  {staged.eventsFiles.length} events.json · {staged.xmlFiles.length} XML
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5 text-slate-200">
                  <Code2 className="h-4 w-4 text-slate-400" />
                  <span>Scripts (.js / .hx)</span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 truncate max-w-[240px]">
                  {staged.jsScriptFiles.length > 0 || staged.hxScriptFiles.length > 0
                    ? `${staged.jsScriptFiles.length} JS · ${staged.hxScriptFiles.length} .hx (skipped)`
                    : 'Optional'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Validation Preview & Actions */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {errorMsg && (
            <div className="flex items-start gap-3 rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-300">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {lastReport && (
            <div className="rounded-xl border border-white/12 bg-[#161A24] p-5 text-xs">
              <div className="flex items-center justify-between border-b border-white/8 pb-2.5 mb-3">
                <span className="font-semibold text-white">Last Import Report</span>
                <span className="font-mono text-emerald-400">
                  {lastReport.eventCount} events
                </span>
              </div>
              <div className="space-y-1.5 text-slate-300">
                <div>
                  <span className="text-slate-500">Charts:</span>{' '}
                  <span className="font-mono capitalize">{lastReport.charts.join(', ')}</span>
                </div>
                <div>
                  <span className="text-slate-500">Audio:</span>{' '}
                  <span className="font-mono">
                    {lastReport.audioStems.length > 0 ? lastReport.audioStems.join(', ') : 'None (visual mode)'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Stage:</span>{' '}
                  <span className={lastReport.stageMatched ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                    {lastReport.stageMatched
                      ? `${lastReport.stageName} (bound)`
                      : lastReport.hasCoverArt
                        ? 'Using bundled cover/background art'
                        : lastReport.stageName
                          ? `${lastReport.stageName} (unmatched)`
                          : 'Default stage'}
                  </span>
                </div>
                {lastReport.matchedCharacters.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
                    {lastReport.matchedCharacters.map((ch) => (
                      <span key={`${ch.slot}-${ch.requested}`}>
                        <span className="text-slate-500 capitalize">{ch.slot}:</span>{' '}
                        <span className={ch.matched ? 'text-emerald-300' : 'text-amber-300'}>
                          {ch.matched ? `${ch.matched} ✓` : `${ch.requested} (fallback)`}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
                {lastReport.jsScriptName && (
                  <div className="text-cyan-300">
                    JS Modchart: <span className="font-mono">{lastReport.jsScriptName}</span>
                  </div>
                )}
                {lastReport.skippedHxScripts.length > 0 && (
                  <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Skipped .hx script(s): <span className="font-mono">{lastReport.skippedHxScripts.join(', ')}</span> — port manually to a JS <code className="text-white">createModScript(game)</code> hook.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-[#161A24] p-6">
            <h3 className="text-sm font-semibold text-white">Validation Summary</h3>

            {!parsed ? (
              <p className="mt-4 text-sm text-slate-400 leading-relaxed">
                Drop a chart JSON and optional meta/audio files on the left to inspect strumLines, BPM, sustain notes, and save to your browser library.
              </p>
            ) : (
              <div className="mt-4">
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/8">
                  <div>
                    <div className="font-display italic text-3xl font-extrabold uppercase text-white">
                      {parsed.meta.displayName || parsed.meta.name}
                    </div>
                    <div className="text-xs text-slate-400">
                      {parsed.detectedFormat === 'codename'
                        ? 'Native Codename Chart'
                        : 'Converted Legacy FNF Chart'}
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span className="font-mono-tabular">{parsed.meta.bpm} BPM</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 py-4 border-b border-white/8 font-mono-tabular text-sm">
                  <div>
                    <div className="text-xs text-slate-400">Difficulties</div>
                    <div className="font-semibold text-white capitalize">
                      {parsed.stats.difficulties.join(', ')}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">StrumLines</div>
                    <div className="font-semibold text-white">{parsed.stats.strumLines}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Total Notes</div>
                    <div className="font-semibold text-white">{parsed.stats.totalNotes}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Hold Sustains</div>
                    <div className="font-semibold text-white">{parsed.stats.sustainNotes}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Merged Events</div>
                    <div className="font-semibold text-cyan-300">{parsed.stats.eventCount}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Mod Scripts</div>
                    <div className="font-semibold text-white">
                      {parsed.scriptName
                        ? parsed.scriptName
                        : parsed.skippedHxScripts.length > 0
                          ? `${parsed.skippedHxScripts.length} .hx skipped`
                          : 'None'}
                    </div>
                  </div>
                </div>

                {parsed.warnings.length > 0 && (
                  <ul className="mt-4 space-y-1.5 text-xs text-amber-300">
                    {parsed.warnings.map((w, i) => (
                      <li key={i}>• {w}</li>
                    ))}
                  </ul>
                )}

                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    disabled={saving}
                    onClick={() => handleImportSave(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A623] px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#0E1015] hover:bg-[#FFB740] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" />
                    {saving ? 'Saving...' : 'Import & Play Now'}
                  </button>
                  <button
                    disabled={saving}
                    onClick={() => handleImportSave(false)}
                    className="w-full rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10 disabled:opacity-50"
                  >
                    Save to Library
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Installed Mods Library */}
      <section className="mt-12 border-t border-white/10 pt-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display italic text-3xl font-bold uppercase text-white">
            Installed Mods ({installedMods.length})
          </h2>
          <span className="text-xs text-slate-400">Stored locally in IndexedDB</span>
        </div>

        {installedMods.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#151822] p-8 text-center text-sm text-slate-400">
            No custom mods imported yet. Drop a Codename Engine song package above or click &ldquo;Stage Sample Mod&rdquo;.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {installedMods.map((mod) => {
              const firstDiff = Object.keys(mod.charts)[0] || 'hard';
              return (
                <div
                  key={mod.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#161A24] p-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <img
                      src={mod.coverArtUrl}
                      alt={mod.meta.displayName || mod.meta.name}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-lg object-cover bg-[#0E1015] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-display italic text-2xl font-bold uppercase text-white truncate">
                        {mod.meta.displayName || mod.meta.name}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        <span className="font-mono-tabular">{mod.meta.bpm} BPM</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{Object.keys(mod.charts).join(', ')}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{mod.audioInfo?.hasInst ? 'Audio Ready' : 'No Inst Audio'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onPlaySong(mod, firstDiff)}
                      className="flex items-center gap-1.5 rounded-lg bg-[#F5A623] px-3.5 py-2 text-xs font-bold text-[#0E1015] hover:bg-[#FFB740]"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Play
                    </button>
                    <button
                      onClick={() => onDeleteMod(mod.id)}
                      aria-label={`Remove ${mod.meta.displayName || mod.meta.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
        </>
      )}
    </main>
  );
}
