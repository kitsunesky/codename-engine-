import JSZip from 'jszip';
import type {
  CodenameChart,
  CodenameEvent,
  ModImportReport,
  SongEntry,
  StoredModRecord,
} from '../types/codename';
import type {
  StoredCharacterAsset,
  StoredStageAsset,
  StoredWeekAsset,
} from '../types/codenameXml';
import {
  getModAudioFromDB,
  loadAllModsFromDB,
  saveModToDB,
} from './storage';
import {
  loadAllCharacters,
  loadAllStages,
  loadAllWeeks,
  saveCharacterAsset,
  saveStageAsset,
  saveWeekAsset,
} from './assetStorage';
import {
  parseCodenameChart,
  parseCodenameMeta,
} from './codenameParser';
import {
  parseCharacterXml,
  parseSparrowXml,
  parseStageXml,
  parseWeekXml,
} from './codenameXmlParser';
import {
  serializeCharacterXml,
  serializeStageXml,
  serializeWeekXml,
} from './codenameXmlSerializer';
import {
  matchCharacterAsset,
  matchStageAsset,
  mergeSongEvents,
  parseEventsJson,
} from './modBinding';
import { COVER_DEMO_TRACK, STAGE_NEON_ALLEY_BG } from '../data/demoTrack';

export interface ModPackManifest {
  name: string;
  author: string;
  description: string;
  version: string;
  color: string;
  api_version: number;
}

export interface PackSelection {
  songIds: string[];
  characterIds: string[];
  stageIds: string[];
  weekIds: string[];
}

export interface ZipImportSummary {
  songsImported: number;
  charactersImported: number;
  stagesImported: number;
  weeksImported: number;
  totalEventsMerged: number;
  jsScriptsLoaded: string[];
  skippedHxScripts: string[];
  songReports: { name: string; report: ModImportReport }[];
  warnings: string[];
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'codename-mod'
  );
}

function guessAudioExt(name?: string, blob?: Blob): string {
  if (name) {
    const m = name.toLowerCase().match(/\.(ogg|mp3|wav|m4a)$/);
    if (m) return m[1];
  }
  if (blob?.type) {
    if (blob.type.includes('ogg')) return 'ogg';
    if (blob.type.includes('wav')) return 'wav';
    if (blob.type.includes('mpeg') || blob.type.includes('mp3')) return 'mp3';
  }
  return 'ogg';
}

/**
 * Computes the exact file tree paths that will be generated inside the .zip archive.
 */
export function buildZipPreviewPaths(
  manifest: ModPackManifest,
  songs: SongEntry[],
  characters: { id: string; name: string; sprite: string; hasAtlas: boolean }[],
  stages: { id: string; name: string; folder: string; spriteKeys: string[] }[],
  weeks: { id: string; name: string; hasBanner: boolean }[],
  selection: PackSelection,
): string[] {
  const root = `${slugify(manifest.name)}`;
  const paths: string[] = [`${root}/pack.json`, `${root}/README.txt`];

  for (const song of songs) {
    if (!selection.songIds.includes(song.id)) continue;
    const sSlug = slugify(song.meta.name);
    paths.push(`${root}/songs/${sSlug}/meta.json`);
    for (const diff of Object.keys(song.charts)) {
      paths.push(`${root}/songs/${sSlug}/charts/${diff}.json`);
    }
    if (song.events && song.events.length > 0) {
      paths.push(`${root}/songs/${sSlug}/events.json`);
    }
    if (song.scriptSource) {
      paths.push(`${root}/songs/${sSlug}/scripts/${song.scriptName || 'modchart.js'}`);
    }
    if (song.audioInfo?.hasInst) {
      paths.push(`${root}/songs/${sSlug}/song/Inst.${guessAudioExt(song.audioInfo.instName)}`);
    }
    if (song.audioInfo?.hasVoices) {
      paths.push(`${root}/songs/${sSlug}/song/Voices.${guessAudioExt(song.audioInfo.voicesName)}`);
    }
    if (song.audioInfo?.hasOpponentVoices) {
      paths.push(`${root}/songs/${sSlug}/song/Voices-Opponent.ogg`);
    }
    if (song.audioInfo?.hasPlayerVoices) {
      paths.push(`${root}/songs/${sSlug}/song/Voices-Player.ogg`);
    }
  }

  for (const ch of characters) {
    if (!selection.characterIds.includes(ch.id)) continue;
    const cSlug = slugify(ch.name);
    const sprSlug = slugify(ch.sprite || ch.name);
    paths.push(`${root}/data/characters/${cSlug}.xml`);
    if (ch.hasAtlas) {
      paths.push(`${root}/images/characters/${sprSlug}.png`);
      paths.push(`${root}/images/characters/${sprSlug}.xml`);
    }
  }

  for (const st of stages) {
    if (!selection.stageIds.includes(st.id)) continue;
    const stSlug = slugify(st.name);
    paths.push(`${root}/data/stages/${stSlug}.xml`);
    const folderClean = st.folder.replace(/^\/+|\/+$/g, '') || `stages/${stSlug}`;
    for (const key of st.spriteKeys) {
      paths.push(`${root}/images/${folderClean}/${key}.png`);
    }
  }

  for (const wk of weeks) {
    if (!selection.weekIds.includes(wk.id)) continue;
    const wSlug = slugify(wk.name);
    paths.push(`${root}/data/weeks/weeks/${wSlug}.xml`);
    if (wk.hasBanner) {
      paths.push(`${root}/images/menus/storymenu/titles/${wSlug}.png`);
    }
  }

  return paths;
}

/**
 * Generates a real compressed Codename Engine `.zip` mod package via JSZip
 * and returns both the Blob and suggested filename.
 */
export async function exportCodenameZip(
  manifest: ModPackManifest,
  allSongs: SongEntry[],
  selection: PackSelection,
): Promise<{ blob: Blob; filename: string; fileCount: number }> {
  const zip = new JSZip();
  const rootSlug = slugify(manifest.name);
  const root = zip.folder(rootSlug);
  if (!root) throw new Error('Unable to initialize ZIP root folder.');

  root.file(
    'pack.json',
    JSON.stringify(
      {
        name: manifest.name,
        author: manifest.author || 'Codename Web Creator',
        description: manifest.description || 'Packaged with Codename Engine Web.',
        version: manifest.version || '1.0.0',
        color: manifest.color || '#F5A623',
        api_version: manifest.api_version || 1,
      },
      null,
      2,
    ),
  );

  root.file(
    'README.txt',
    [
      `${manifest.name} (${manifest.version || '1.0.0'})`,
      `Author: ${manifest.author || 'Unknown'}`,
      '',
      manifest.description || 'Codename Engine mod package.',
      '',
      'To install in desktop Codename Engine, extract this folder into your "mods/" directory.',
      'Generated by Codename Engine Web.',
    ].join('\n'),
  );

  const [storedMods, storedChars, storedStages, storedWeeks] = await Promise.all([
    loadAllModsFromDB(),
    loadAllCharacters(),
    loadAllStages(),
    loadAllWeeks(),
  ]);

  let fileCount = 2;

  // Songs
  for (const song of allSongs) {
    if (!selection.songIds.includes(song.id)) continue;
    const sSlug = slugify(song.meta.name);
    const songFolder = root.folder(`songs/${sSlug}`);
    if (!songFolder) continue;

    songFolder.file('meta.json', JSON.stringify(song.meta, null, 2));
    fileCount += 1;

    const chartsFolder = songFolder.folder('charts');
    for (const [diff, chart] of Object.entries(song.charts)) {
      chartsFolder?.file(`${diff}.json`, JSON.stringify({ codenameChart: true, ...chart }, null, 2));
      fileCount += 1;
    }

    if (song.events && song.events.length > 0) {
      songFolder.file('events.json', JSON.stringify({ events: song.events }, null, 2));
      fileCount += 1;
    }

    if (song.scriptSource) {
      const scriptsFolder = songFolder.folder('scripts');
      scriptsFolder?.file(song.scriptName || 'modchart.js', song.scriptSource);
      fileCount += 1;
    }

    if (song.source === 'mod') {
      const modRec = storedMods.find((m) => m.id === song.id) || (await getModAudioFromDB(song.id));
      if (modRec?.audio) {
        const audioFolder = songFolder.folder('song');
        if (modRec.audio.instBlob) {
          audioFolder?.file(`Inst.${guessAudioExt(modRec.audioInfo?.instName, modRec.audio.instBlob)}`, modRec.audio.instBlob);
          fileCount += 1;
        }
        if (modRec.audio.voicesBlob) {
          audioFolder?.file(`Voices.${guessAudioExt(modRec.audioInfo?.voicesName, modRec.audio.voicesBlob)}`, modRec.audio.voicesBlob);
          fileCount += 1;
        }
        if (modRec.audio.opponentVoicesBlob) {
          audioFolder?.file(`Voices-Opponent.${guessAudioExt(undefined, modRec.audio.opponentVoicesBlob)}`, modRec.audio.opponentVoicesBlob);
          fileCount += 1;
        }
        if (modRec.audio.playerVoicesBlob) {
          audioFolder?.file(`Voices-Player.${guessAudioExt(undefined, modRec.audio.playerVoicesBlob)}`, modRec.audio.playerVoicesBlob);
          fileCount += 1;
        }
      }
    }
  }

  // Characters + Sparrow Atlases
  for (const ch of storedChars) {
    if (!selection.characterIds.includes(ch.id)) continue;
    const cSlug = slugify(ch.name);
    const sprSlug = slugify(ch.data.sprite || ch.name);
    root.file(`data/characters/${cSlug}.xml`, serializeCharacterXml(ch.data));
    fileCount += 1;

    if (ch.imageBlob) {
      root.file(`images/characters/${sprSlug}.png`, ch.imageBlob);
      fileCount += 1;
    }
    if (ch.atlasXmlText) {
      root.file(`images/characters/${sprSlug}.xml`, ch.atlasXmlText);
      fileCount += 1;
    }
  }

  // Stages + Textures
  for (const st of storedStages) {
    if (!selection.stageIds.includes(st.id)) continue;
    const stSlug = slugify(st.name);
    root.file(`data/stages/${stSlug}.xml`, serializeStageXml(st.data));
    fileCount += 1;

    const folderClean = st.data.folder.replace(/^\/+|\/+$/g, '') || `stages/${stSlug}`;
    for (const [key, blob] of Object.entries(st.sprites || {})) {
      root.file(`images/${folderClean}/${key}.png`, blob);
      fileCount += 1;
    }
    for (const [key, xml] of Object.entries(st.spriteAtlases || {})) {
      root.file(`images/${folderClean}/${key}.xml`, xml);
      fileCount += 1;
    }
  }

  // Weeks
  for (const wk of storedWeeks) {
    if (!selection.weekIds.includes(wk.id)) continue;
    const wSlug = slugify(wk.name);
    root.file(`data/weeks/weeks/${wSlug}.xml`, serializeWeekXml(wk.data));
    fileCount += 1;
    if (wk.bannerBlob) {
      root.file(`images/menus/storymenu/titles/${wSlug}.png`, wk.bannerBlob);
      fileCount += 1;
    }
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    blob,
    filename: `${rootSlug}.zip`,
    fileCount,
  };
}

/**
 * Extracts and imports a real Codename Engine `.zip` mod archive into IndexedDB.
 */
export async function importCodenameZip(file: File): Promise<ZipImportSummary> {
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  const warnings: string[] = [];

  const summary: ZipImportSummary = {
    songsImported: 0,
    charactersImported: 0,
    stagesImported: 0,
    weeksImported: 0,
    totalEventsMerged: 0,
    jsScriptsLoaded: [],
    skippedHxScripts: [],
    songReports: [],
    warnings,
  };

  // Group files by detected Codename path
  const songBuckets = new Map<
    string,
    {
      metaText?: string;
      charts: Record<string, string>;
      eventsTexts: string[];
      instBlob?: Blob;
      instName?: string;
      voicesBlob?: Blob;
      voicesName?: string;
      oppVoicesBlob?: Blob;
      playerVoicesBlob?: Blob;
      coverBlob?: Blob;
      scriptSource?: string;
      scriptName?: string;
      skippedHxScripts: string[];
    }
  >();

  const globalJsScripts: { name: string; source: string }[] = [];
  const globalHxScripts: string[] = [];

  const charXmlEntries: { slug: string; text: string }[] = [];
  const charImages = new Map<string, Blob>();
  const charAtlases = new Map<string, string>();

  const stageXmlEntries: { slug: string; text: string }[] = [];
  const stageSprites = new Map<string, Blob>();
  const stageAtlases = new Map<string, string>();

  const weekXmlEntries: { slug: string; text: string }[] = [];
  const weekBanners = new Map<string, Blob>();

  for (const entry of entries) {
    const norm = entry.name.replace(/\\/g, '/');
    const lower = norm.toLowerCase();
    const parts = norm.split('/');
    const fileName = parts[parts.length - 1];
    const lowerName = fileName.toLowerCase();

    // Songs: .../songs/<songName>/...
    const songsIdx = parts.findIndex((p) => p.toLowerCase() === 'songs');
    if (songsIdx !== -1 && parts[songsIdx + 1]) {
      const sSlug = parts[songsIdx + 1];
      if (!songBuckets.has(sSlug)) {
        songBuckets.set(sSlug, { charts: {}, eventsTexts: [], skippedHxScripts: [] });
      }
      const bucket = songBuckets.get(sSlug)!;
      const subPath = parts.slice(songsIdx + 2).join('/').toLowerCase();

      if (lowerName === 'meta.json') {
        bucket.metaText = await entry.async('string');
      } else if (lowerName === 'events.json' || (lowerName.includes('event') && lowerName.endsWith('.json'))) {
        bucket.eventsTexts.push(await entry.async('string'));
      } else if (subPath.startsWith('charts/') && lowerName.endsWith('.json')) {
        const diff = lowerName.replace(/\.json$/, '');
        bucket.charts[diff] = await entry.async('string');
      } else if (lowerName.endsWith('.js') || lowerName.endsWith('.mjs')) {
        const src = await entry.async('string');
        if (!bucket.scriptSource) {
          bucket.scriptSource = src;
          bucket.scriptName = fileName;
        }
      } else if (lowerName.endsWith('.hx') || lowerName.endsWith('.hxs') || lowerName.endsWith('.hxc')) {
        bucket.skippedHxScripts.push(norm);
        summary.skippedHxScripts.push(norm);
      } else if (/\.(ogg|mp3|wav|m4a)$/.test(lowerName)) {
        const blob = await entry.async('blob');
        if (lowerName.startsWith('inst')) {
          bucket.instBlob = blob;
          bucket.instName = fileName;
        } else if (lowerName.includes('voice') && (lowerName.includes('opp') || lowerName.includes('dad'))) {
          bucket.oppVoicesBlob = blob;
        } else if (lowerName.includes('voice') && (lowerName.includes('player') || lowerName.includes('bf'))) {
          bucket.playerVoicesBlob = blob;
        } else if (lowerName.includes('voice')) {
          bucket.voicesBlob = blob;
          bucket.voicesName = fileName;
        }
      } else if (/\.(png|jpg|jpeg|webp)$/.test(lowerName) && !bucket.coverBlob) {
        bucket.coverBlob = await entry.async('blob');
      }
      continue;
    }

    // Track global HScript (.hx) files so they are never silently ignored
    if (lowerName.endsWith('.hx') || lowerName.endsWith('.hxs') || lowerName.endsWith('.hxc')) {
      globalHxScripts.push(norm);
      summary.skippedHxScripts.push(norm);
      continue;
    }

    // Optional global JS modchart scripts
    if ((lower.includes('/scripts/') || lower.includes('/modcharts/')) && (lowerName.endsWith('.js') || lowerName.endsWith('.mjs'))) {
      globalJsScripts.push({ name: fileName, source: await entry.async('string') });
      continue;
    }

    // Characters XML
    if (lower.includes('/characters/') && lowerName.endsWith('.xml')) {
      const text = await entry.async('string');
      const slug = lowerName.replace(/\.xml$/, '');
      if (/<character[\s>]/i.test(text)) {
        charXmlEntries.push({ slug, text });
      } else if (/<TextureAtlas[\s>]/i.test(text)) {
        charAtlases.set(slug, text);
      }
      continue;
    }

    // Character PNG spritesheets
    if (lower.includes('images/characters/') && /\.(png|webp)$/.test(lowerName)) {
      const slug = lowerName.replace(/\.(png|webp)$/, '');
      charImages.set(slug, await entry.async('blob'));
      continue;
    }

    // Stage XML
    if (lower.includes('data/stages/') && lowerName.endsWith('.xml')) {
      const text = await entry.async('string');
      if (/<stage[\s>]/i.test(text)) {
        stageXmlEntries.push({ slug: lowerName.replace(/\.xml$/, ''), text });
      }
      continue;
    }

    // Stage images & optional atlases
    if (lower.includes('images/stages/')) {
      if (/\.(png|jpg|jpeg|webp)$/.test(lowerName)) {
        stageSprites.set(lowerName.replace(/\.(png|jpg|jpeg|webp)$/, ''), await entry.async('blob'));
      } else if (lowerName.endsWith('.xml')) {
        stageAtlases.set(lowerName.replace(/\.xml$/, ''), await entry.async('string'));
      }
      continue;
    }

    // Weeks XML
    if (lower.includes('weeks/') && lowerName.endsWith('.xml')) {
      const text = await entry.async('string');
      if (/<week[\s>]/i.test(text)) {
        weekXmlEntries.push({ slug: lowerName.replace(/\.xml$/, ''), text });
      }
      continue;
    }

    if (lower.includes('storymenu/titles/') && /\.(png|jpg|jpeg|webp)$/.test(lowerName)) {
      weekBanners.set(lowerName.replace(/\.(png|jpg|jpeg|webp)$/, ''), await entry.async('blob'));
    }
  }

  // 1. Persist characters FIRST so imported songs can auto-bind to them
  const persistedChars: StoredCharacterAsset[] = [];
  for (const ch of charXmlEntries) {
    try {
      const data = parseCharacterXml(ch.text, ch.slug);
      const sprKey = (data.sprite || ch.slug).toLowerCase();
      const atlasXmlText = charAtlases.get(sprKey) || charAtlases.get(ch.slug);
      const imageBlob = charImages.get(sprKey) || charImages.get(ch.slug);
      const atlasData = atlasXmlText ? parseSparrowXml(atlasXmlText) : undefined;

      const rec: StoredCharacterAsset = {
        id: `zip-char-${slugify(data.name)}-${Date.now()}-${summary.charactersImported}`,
        name: data.name,
        xmlText: ch.text,
        data,
        atlasXmlText,
        atlasData,
        imageBlob,
        hasAtlas: Boolean(atlasData && imageBlob),
        importedAt: new Date().toISOString(),
      };
      await saveCharacterAsset(rec);
      persistedChars.push(rec);
      summary.charactersImported += 1;
    } catch {
      warnings.push(`Skipped invalid character XML: ${ch.slug}.xml.`);
    }
  }

  // 2. Persist stages FIRST so imported songs can auto-bind to them
  const persistedStages: StoredStageAsset[] = [];
  for (const st of stageXmlEntries) {
    try {
      const data = parseStageXml(st.text, st.slug);
      const spritesObj: Record<string, Blob> = {};
      const atlasesObj: Record<string, string> = {};
      for (const el of data.elements) {
        if (el.kind === 'sprite' && el.sprite) {
          const key = el.sprite.toLowerCase().replace(/\.(png|jpg|jpeg|webp)$/, '');
          if (stageSprites.has(key)) spritesObj[key] = stageSprites.get(key)!;
          if (stageAtlases.has(key)) atlasesObj[key] = stageAtlases.get(key)!;
        }
      }
      const rec: StoredStageAsset = {
        id: `zip-stage-${slugify(data.name)}-${Date.now()}-${summary.stagesImported}`,
        name: data.name,
        xmlText: st.text,
        data,
        sprites: spritesObj,
        spriteAtlases: atlasesObj,
        importedAt: new Date().toISOString(),
      };
      await saveStageAsset(rec);
      persistedStages.push(rec);
      summary.stagesImported += 1;
    } catch {
      warnings.push(`Skipped invalid stage XML: ${st.slug}.xml.`);
    }
  }

  // Combine newly imported assets with already-installed assets for auto-matching
  const existingChars = await loadAllCharacters();
  const existingStages = await loadAllStages();
  const charPool = [...persistedChars, ...existingChars];
  const stagePool = [...persistedStages, ...existingStages];

  // 3. Persist songs with unified bindings (characters, stage, events, cover art, scripts)
  for (const [slug, bucket] of songBuckets.entries()) {
    const chartEntries = Object.entries(bucket.charts);
    if (chartEntries.length === 0) continue;

    // Parse standalone events.json for this song
    let standaloneEvents: CodenameEvent[] = [];
    for (const evRaw of bucket.eventsTexts) {
      try {
        standaloneEvents = mergeSongEvents(standaloneEvents, parseEventsJson(JSON.parse(evRaw)));
      } catch {
        warnings.push(`Skipped invalid events.json inside ${slug}.`);
      }
    }

    const charts: Record<string, CodenameChart> = {};
    let mergedEvents: CodenameEvent[] = [...standaloneEvents];
    for (const [diff, rawText] of chartEntries) {
      try {
        const parsed = parseCodenameChart(JSON.parse(rawText));
        const chartMerged = mergeSongEvents(parsed.chart.events, standaloneEvents);
        parsed.chart.events = chartMerged;
        mergedEvents = mergeSongEvents(mergedEvents, chartMerged);
        charts[diff] = parsed.chart;
      } catch {
        warnings.push(`Skipped invalid chart ${slug}/charts/${diff}.json.`);
      }
    }
    if (Object.keys(charts).length === 0) continue;

    let meta;
    if (bucket.metaText) {
      try {
        meta = parseCodenameMeta(JSON.parse(bucket.metaText), slug).meta;
      } catch {
        warnings.push(`Invalid meta.json in ${slug}; generated defaults.`);
        meta = parseCodenameMeta({ name: slug, displayName: slug, bpm: 120 }, slug).meta;
      }
    } else {
      meta = parseCodenameMeta({ name: slug, displayName: slug, bpm: 120 }, slug).meta;
    }
    meta.difficulties = Object.keys(charts);

    const primaryChart = charts.hard || charts.normal || Object.values(charts)[0];
    const oppReq = primaryChart?.strumLines.find((s) => s.type === 0)?.characters?.[0];
    const plyReq = primaryChart?.strumLines.find((s) => s.type === 1)?.characters?.[0];
    const gfReq = primaryChart?.strumLines.find((s) => s.type === 2)?.characters?.[0];
    const stageReq = meta.stage || primaryChart?.stage;
    if (!meta.stage && stageReq) meta.stage = stageReq;

    const matchedOpp = matchCharacterAsset(oppReq, charPool);
    const matchedPly = matchCharacterAsset(plyReq, charPool);
    const matchedGf = matchCharacterAsset(gfReq, charPool);
    const matchedStage =
      matchStageAsset(stageReq, stagePool) ||
      (persistedStages.length === 1 ? persistedStages[0] : undefined);

    const scriptSource = bucket.scriptSource || globalJsScripts[0]?.source;
    const scriptName = bucket.scriptName || (bucket.scriptSource ? undefined : globalJsScripts[0]?.name);
    if (scriptName && !summary.jsScriptsLoaded.includes(scriptName)) {
      summary.jsScriptsLoaded.push(scriptName);
    }

    const audioStems: string[] = [];
    if (bucket.instName) audioStems.push(bucket.instName);
    if (bucket.voicesName) audioStems.push(bucket.voicesName);
    if (bucket.oppVoicesBlob) audioStems.push('Voices-Opponent');
    if (bucket.playerVoicesBlob) audioStems.push('Voices-Player');

    const matchedCharacters: ModImportReport['matchedCharacters'] = [];
    if (oppReq) matchedCharacters.push({ slot: 'opponent', requested: oppReq, matched: matchedOpp?.name });
    if (plyReq) matchedCharacters.push({ slot: 'player', requested: plyReq, matched: matchedPly?.name });
    if (gfReq) matchedCharacters.push({ slot: 'gf', requested: gfReq, matched: matchedGf?.name });

    const skippedForSong = [...bucket.skippedHxScripts, ...globalHxScripts];
    const report: ModImportReport = {
      charts: Object.keys(charts),
      audioStems,
      hasCoverArt: Boolean(bucket.coverBlob),
      stageName: matchedStage?.name || stageReq,
      stageMatched: Boolean(matchedStage),
      matchedCharacters,
      eventCount: mergedEvents.length,
      jsScriptName: scriptName,
      skippedHxScripts: skippedForSong,
      warnings: [],
    };

    const modRecord: StoredModRecord = {
      id: `zip-song-${slug}-${Date.now()}-${summary.songsImported}`,
      source: 'mod',
      meta,
      charts,
      events: mergedEvents,
      stageBackgroundUrl: STAGE_NEON_ALLEY_BG,
      coverArtUrl: COVER_DEMO_TRACK,
      accentColor: meta.color || '#F5A623',
      description: `Extracted from ${file.name}.`,
      importedAt: new Date().toISOString(),
      boundStageId: matchedStage?.id,
      boundOpponentCharId: matchedOpp?.id,
      boundPlayerCharId: matchedPly?.id,
      boundGfCharId: matchedGf?.id,
      scriptSource,
      scriptName,
      skippedHxScripts: skippedForSong,
      importReport: report,
      audioInfo: {
        hasInst: Boolean(bucket.instBlob),
        hasVoices: Boolean(bucket.voicesBlob),
        hasOpponentVoices: Boolean(bucket.oppVoicesBlob),
        hasPlayerVoices: Boolean(bucket.playerVoicesBlob),
        instName: bucket.instName,
        voicesName: bucket.voicesName,
      },
      audio: {
        instBlob: bucket.instBlob,
        voicesBlob: bucket.voicesBlob,
        opponentVoicesBlob: bucket.oppVoicesBlob,
        playerVoicesBlob: bucket.playerVoicesBlob,
        coverBlob: bucket.coverBlob,
      },
    };
    await saveModToDB(modRecord);
    summary.songsImported += 1;
    summary.totalEventsMerged += mergedEvents.length;
    summary.songReports.push({ name: meta.displayName || meta.name, report });
  }

  // 4. Persist weeks
  for (const wk of weekXmlEntries) {
    try {
      const data = parseWeekXml(wk.text, wk.slug);
      const rec: StoredWeekAsset = {
        id: `zip-week-${data.id}-${Date.now()}-${summary.weeksImported}`,
        name: data.name,
        xmlText: wk.text,
        data,
        bannerBlob: weekBanners.get(data.sprite.toLowerCase()) || weekBanners.get(wk.slug),
        importedAt: new Date().toISOString(),
      };
      await saveWeekAsset(rec);
      summary.weeksImported += 1;
    } catch {
      warnings.push(`Skipped invalid week XML: ${wk.slug}.xml.`);
    }
  }

  if (summary.skippedHxScripts.length > 0) {
    warnings.push(
      `Skipped ${summary.skippedHxScripts.length} HScript (.hx) file(s) requiring manual JS porting into createModScript(game).`,
    );
  }

  if (
    summary.songsImported === 0 &&
    summary.charactersImported === 0 &&
    summary.stagesImported === 0 &&
    summary.weeksImported === 0
  ) {
    warnings.push(
      'No Codename Engine assets were recognized. Expected folders like songs/, data/characters/, data/stages/, or data/weeks/.',
    );
  }

  return summary;
}
