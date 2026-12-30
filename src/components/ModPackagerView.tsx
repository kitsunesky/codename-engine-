import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileArchive,
  FolderTree,
  Upload,
} from 'lucide-react';
import type { SongEntry } from '../types/codename';
import type {
  RuntimeCharacterAsset,
  RuntimeStageAsset,
  RuntimeWeekAsset,
} from '../types/codenameXml';
import {
  buildZipPreviewPaths,
  exportCodenameZip,
  importCodenameZip,
  type ModPackManifest,
  type PackSelection,
  type ZipImportSummary,
} from '../engine/zipPackager';
import { sharedAudioEngine } from '../engine/audioEngine';

interface ModPackagerViewProps {
  songs: SongEntry[];
  characters: RuntimeCharacterAsset[];
  stages: RuntimeStageAsset[];
  weeks: RuntimeWeekAsset[];
  onZipImported: () => Promise<void>;
}

export function ModPackagerView({
  songs,
  characters,
  stages,
  weeks,
  onZipImported,
}: ModPackagerViewProps) {
  const [manifest, setManifest] = useState<ModPackManifest>({
    name: 'My Codename Mod',
    author: 'Web Creator',
    description: 'Custom charts, characters, stages, and weeks built with Codename Engine Web.',
    version: '1.0.0',
    color: '#F5A623',
    api_version: 1,
  });

  const [selection, setSelection] = useState<PackSelection>(() => ({
    songIds: songs.map((s) => s.id),
    characterIds: characters.map((c) => c.id),
    stageIds: stages.map((st) => st.id),
    weekIds: weeks.map((w) => w.id),
  }));

  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<ZipImportSummary | null>(null);

  const zipInputRef = useRef<HTMLInputElement | null>(null);

  const toggleId = (group: keyof PackSelection, id: string) => {
    setSelection((prev) => {
      const exists = prev[group].includes(id);
      return {
        ...prev,
        [group]: exists ? prev[group].filter((x) => x !== id) : [...prev[group], id],
      };
    });
  };

  const previewPaths = useMemo(
    () =>
      buildZipPreviewPaths(
        manifest,
        songs,
        characters.map((c) => ({
          id: c.id,
          name: c.name,
          sprite: c.data.sprite,
          hasAtlas: c.hasAtlas,
        })),
        stages.map((st) => ({
          id: st.id,
          name: st.name,
          folder: st.data.folder,
          spriteKeys: Object.keys(st.spriteUrls),
        })),
        weeks.map((w) => ({
          id: w.id,
          name: w.name,
          hasBanner: Boolean(w.bannerUrl),
        })),
        selection,
      ),
    [characters, manifest, selection, songs, stages, weeks],
  );

  const handleExportZip = async () => {
    setExporting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const result = await exportCodenameZip(manifest, songs, selection);
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      sharedAudioEngine.playMenuSfx('confirm');
      setSuccessMsg(`Packaged ${result.fileCount} files into "${result.filename}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build .zip archive.');
    } finally {
      setExporting(false);
    }
  };

  const handleImportZip = async (file: File) => {
    setImporting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setImportSummary(null);
    try {
      const summary = await importCodenameZip(file);
      setImportSummary(summary);
      await onZipImported();
      sharedAudioEngine.playMenuSfx('confirm');
      setSuccessMsg(
        `Extracted ${summary.songsImported} song(s), ${summary.charactersImported} character(s), ${summary.stagesImported} stage(s), and ${summary.weeksImported} week(s) from "${file.name}".`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to extract .zip archive.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Import existing .zip archive strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-white/15 bg-[#151822] p-5">
        <div className="flex items-start gap-3.5">
          <FileArchive className="h-7 w-7 text-[#F5A623] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display italic text-2xl font-bold uppercase text-white">
              Import Codename .zip Archive
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Extracts songs/, data/characters/, images/characters/, data/stages/, and data/weeks/ straight into your local library.
            </p>
          </div>
        </div>
        <div>
          <button
            disabled={importing}
            onClick={() => zipInputRef.current?.click()}
            className="flex items-center gap-2 rounded-lg bg-[#F5A623] px-5 py-2.5 text-xs font-bold uppercase text-[#0E1015] hover:bg-[#FFB740] disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            {importing ? 'Extracting...' : 'Import .zip Mod'}
          </button>
          <input
            ref={zipInputRef}
            type="file"
            accept=".zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportZip(f);
              e.target.value = '';
            }}
          />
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

      {importSummary && (
        <div className="rounded-xl border border-white/12 bg-[#161A24] p-5 text-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-2.5">
            <span className="font-semibold text-white">Archive Import Report</span>
            <span className="font-mono text-emerald-300">
              {importSummary.songsImported} song(s) · {importSummary.totalEventsMerged} event(s) · {importSummary.charactersImported} char(s) · {importSummary.stagesImported} stage(s)
            </span>
          </div>

          {importSummary.songReports.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {importSummary.songReports.map((item) => (
                <div
                  key={item.name}
                  className="rounded-lg border border-white/8 bg-[#0E1015]/70 p-3 space-y-1 text-slate-300"
                >
                  <div className="font-semibold text-white">{item.name}</div>
                  <div>
                    <span className="text-slate-500">Charts:</span>{' '}
                    <span className="font-mono capitalize">{item.report.charts.join(', ')}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Audio:</span>{' '}
                    <span className="font-mono">
                      {item.report.audioStems.length > 0 ? item.report.audioStems.join(', ') : 'None'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Stage:</span>{' '}
                    <span className={item.report.stageMatched ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                      {item.report.stageMatched
                        ? `${item.report.stageName} (bound)`
                        : item.report.hasCoverArt
                          ? 'Using cover art background'
                          : item.report.stageName || 'Default'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Events:</span>{' '}
                    <span className="font-mono text-cyan-300">{item.report.eventCount}</span>
                    {item.report.jsScriptName && (
                      <span className="ml-2 text-cyan-200">
                        · JS: <span className="font-mono">{item.report.jsScriptName}</span>
                      </span>
                    )}
                  </div>
                  {item.report.matchedCharacters.length > 0 && (
                    <div className="flex flex-wrap gap-x-2 gap-y-0.5 pt-0.5">
                      {item.report.matchedCharacters.map((ch) => (
                        <span key={`${ch.slot}-${ch.requested}`}>
                          <span className="text-slate-500 capitalize">{ch.slot}:</span>{' '}
                          <span className={ch.matched ? 'text-emerald-300' : 'text-amber-300'}>
                            {ch.matched ? `${ch.matched} ✓` : `${ch.requested} (fallback)`}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {importSummary.skippedHxScripts.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  Skipped {importSummary.skippedHxScripts.length} HScript (.hx) file(s)
                </div>
                <div className="mt-0.5 font-mono text-[11px] break-all">
                  {importSummary.skippedHxScripts.join(', ')}
                </div>
                <div className="mt-1 text-amber-200/80">
                  Port HScript modcharts manually to a JS <code className="text-white">createModScript(game)</code> file to run them in the browser.
                </div>
              </div>
            </div>
          )}

          {importSummary.warnings.length > 0 && (
            <ul className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-2.5 text-amber-200 space-y-1">
              {importSummary.warnings.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Packager Builder Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Manifest & Asset Selection */}
        <div className="lg:col-span-7 flex flex-col gap-5 rounded-xl border border-white/10 bg-[#151822] p-6">
          <div className="flex items-center gap-2 border-b border-white/8 pb-3">
            <Archive className="h-4 w-4 text-[#F5A623]" />
            <h3 className="text-sm font-semibold text-white">Mod Pack Metadata (pack.json)</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] text-slate-400">Mod Name</label>
              <input
                type="text"
                value={manifest.name}
                onChange={(e) => setManifest({ ...manifest, name: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Author</label>
              <input
                type="text"
                value={manifest.author}
                onChange={(e) => setManifest({ ...manifest, author: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Version</label>
              <input
                type="text"
                value={manifest.version}
                onChange={(e) => setManifest({ ...manifest, version: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-400">Accent Color</label>
              <input
                type="color"
                value={manifest.color}
                onChange={(e) => setManifest({ ...manifest, color: e.target.value })}
                className="mt-1 h-9 w-full cursor-pointer rounded border border-white/10 bg-[#0E1015] p-0.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] text-slate-400">Description</label>
              <input
                type="text"
                value={manifest.description}
                onChange={(e) => setManifest({ ...manifest, description: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-2 text-white"
              />
            </div>
          </div>

          {/* Selection Checklists */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/8 text-xs">
            <div>
              <div className="font-semibold text-white mb-2">Songs ({selection.songIds.length}/{songs.length})</div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {songs.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.songIds.includes(s.id)}
                      onChange={() => toggleId('songIds', s.id)}
                      className="accent-[#F5A623]"
                    />
                    <span className="truncate">{s.meta.displayName || s.meta.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="font-semibold text-white mb-2">Characters ({selection.characterIds.length}/{characters.length})</div>
              {characters.length === 0 ? (
                <p className="text-slate-500">No characters imported yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {characters.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selection.characterIds.includes(c.id)}
                        onChange={() => toggleId('characterIds', c.id)}
                        className="accent-[#F5A623]"
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="font-semibold text-white mb-2">Stages ({selection.stageIds.length}/{stages.length})</div>
              {stages.length === 0 ? (
                <p className="text-slate-500">No stages imported yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {stages.map((st) => (
                    <label key={st.id} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selection.stageIds.includes(st.id)}
                        onChange={() => toggleId('stageIds', st.id)}
                        className="accent-[#F5A623]"
                      />
                      <span className="truncate">{st.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="font-semibold text-white mb-2">Weeks ({selection.weekIds.length}/{weeks.length})</div>
              {weeks.length === 0 ? (
                <p className="text-slate-500">No weeks imported yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {weeks.map((wk) => (
                    <label key={wk.id} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selection.weekIds.includes(wk.id)}
                        onChange={() => toggleId('weekIds', wk.id)}
                        className="accent-[#F5A623]"
                      />
                      <span className="truncate">{wk.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: File Tree Preview & Export Button */}
        <div className="lg:col-span-5 flex flex-col gap-4 rounded-xl border border-white/10 bg-[#151822] p-6">
          <div className="flex items-center justify-between border-b border-white/8 pb-3">
            <div className="flex items-center gap-2">
              <FolderTree className="h-4 w-4 text-[#F5A623]" />
              <h3 className="text-sm font-semibold text-white">Archive Layout Preview</h3>
            </div>
            <span className="font-mono-tabular text-xs text-slate-400">
              {previewPaths.length} files
            </span>
          </div>

          <pre className="max-h-72 overflow-y-auto rounded-lg border border-white/8 bg-[#0B0D12] p-4 font-mono text-[11px] leading-relaxed text-slate-300">
            {previewPaths.join('\n')}
          </pre>

          <button
            disabled={exporting}
            onClick={handleExportZip}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A623] px-5 py-3.5 text-sm font-bold uppercase tracking-wide text-[#0E1015] hover:bg-[#FFB740] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Building .zip Archive...' : 'Export Codename .zip Mod'}
          </button>
        </div>
      </div>
    </div>
  );
}
