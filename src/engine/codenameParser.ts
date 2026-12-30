import type {
  CodenameChart,
  CodenameEvent,
  CodenameMeta,
  CodenameNote,
  CodenameStrumLine,
} from '../types/codename';
import { mergeSongEvents, parseEventsJson } from './modBinding';

export interface ParsedModResult {
  meta: CodenameMeta;
  charts: Record<string, CodenameChart>;
  events: CodenameEvent[];
  detectedFormat: 'codename' | 'legacy-fnf';
  warnings: string[];
  scriptSource?: string;
  scriptName?: string;
  skippedHxScripts: string[];
  stats: {
    difficulties: string[];
    totalNotes: number;
    sustainNotes: number;
    strumLines: number;
    eventCount: number;
  };
}

/**
 * Validates and normalizes a Codename Engine `meta.json` object.
 */
export function parseCodenameMeta(raw: unknown, fallbackName = 'custom-song'): {
  meta: CodenameMeta;
  warnings: string[];
} {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') {
    throw new Error('meta.json must be a valid JSON object.');
  }
  const obj = raw as Record<string, unknown>;

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim()
      : fallbackName;

  const displayName =
    typeof obj.displayName === 'string' && obj.displayName.trim().length > 0
      ? obj.displayName.trim()
      : name;

  const bpmNum = Number(obj.bpm);
  const bpm = Number.isFinite(bpmNum) && bpmNum > 20 && bpmNum < 600 ? bpmNum : 120;
  if (!Number.isFinite(bpmNum) || bpmNum <= 20) {
    warnings.push('Missing or invalid BPM in meta.json; defaulted to 120 BPM.');
  }

  const difficulties = Array.isArray(obj.difficulties)
    ? obj.difficulties
        .map((d) => String(d).trim().toLowerCase())
        .filter(Boolean)
    : ['hard'];

  if (!Array.isArray(obj.difficulties)) {
    warnings.push('No difficulties array in meta.json; defaulted to ["hard"].');
  }

  const meta: CodenameMeta = {
    name,
    displayName,
    bpm,
    beatsPerMeasure: Number(obj.beatsPerMeasure) || 4,
    stepsPerBeat: Number(obj.stepsPerBeat) || 4,
    needsVoices: obj.needsVoices !== false,
    icon: typeof obj.icon === 'string' ? obj.icon : undefined,
    color: typeof obj.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.color) ? obj.color : '#F5A623',
    difficulties,
    coopAllowed: Boolean(obj.coopAllowed),
    opponentModeAllowed: obj.opponentModeAllowed !== false,
    artist: typeof obj.artist === 'string' ? obj.artist : 'Imported Mod',
    week: typeof obj.week === 'string' ? obj.week : 'Custom Mods',
    stage: typeof obj.stage === 'string' ? obj.stage : undefined,
  };

  return { meta, warnings };
}

/**
 * Parses either a native Codename Engine chart (`strumLines`) OR
 * a legacy FNF/Psych Engine chart (`song.notes` sections) into a normalized CodenameChart.
 */
export function parseCodenameChart(raw: unknown): {
  chart: CodenameChart;
  format: 'codename' | 'legacy-fnf';
  warnings: string[];
} {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') {
    throw new Error('chart.json must be a valid JSON object.');
  }
  const obj = raw as Record<string, unknown>;

  // 1. Native Codename Engine chart format
  if (Array.isArray(obj.strumLines)) {
    const strumLines: CodenameStrumLine[] = obj.strumLines.map((slRaw, idx) => {
      const sl = (slRaw ?? {}) as Record<string, unknown>;
      const rawType = Number(sl.type);
      const type: 0 | 1 | 2 = rawType === 1 ? 1 : rawType === 2 ? 2 : 0;

      const rawNotes = Array.isArray(sl.notes) ? sl.notes : [];
      const notes: CodenameNote[] = [];
      for (const nRaw of rawNotes) {
        const n = (nRaw ?? {}) as Record<string, unknown>;
        const time = Number(n.time);
        const id = Number(n.id);
        const sLen = Number(n.sLen ?? 0);
        if (!Number.isFinite(time) || !Number.isFinite(id)) continue;
        notes.push({
          time: Math.max(0, time),
          id: Math.abs(Math.floor(id)) % 4,
          sLen: Number.isFinite(sLen) && sLen > 0 ? sLen : 0,
          type: Number.isFinite(Number(n.type)) ? Number(n.type) : 0,
        });
      }
      notes.sort((a, b) => a.time - b.time);

      return {
        characters: Array.isArray(sl.characters) ? sl.characters.map(String) : [type === 1 ? 'bf' : 'dad'],
        type,
        position: typeof sl.position === 'string' ? sl.position : type === 1 ? 'boyfriend' : 'dad',
        visible: sl.visible !== false,
        strumPos: Array.isArray(sl.strumPos) && sl.strumPos.length === 2 ? [Number(sl.strumPos[0]), Number(sl.strumPos[1])] : undefined,
        strumScale: Number.isFinite(Number(sl.strumScale)) ? Number(sl.strumScale) : undefined,
        vocalsSuffix: typeof sl.vocalsSuffix === 'string' ? sl.vocalsSuffix : undefined,
        notes,
      };
    });

    // Ensure at least one player strumLine if chart only had one
    if (!strumLines.some((s) => s.type === 1) && strumLines.length > 0) {
      warnings.push(`No player strumLine (type: 1) found; auto-assigned strumLine #${strumLines.length} as player.`);
      strumLines[strumLines.length - 1].type = 1;
    }

    const scrollSpeed =
      Number.isFinite(Number(obj.scrollSpeed)) && Number(obj.scrollSpeed) > 0
        ? Number(obj.scrollSpeed)
        : 2.6;

    return {
      format: 'codename',
      warnings,
      chart: {
        codenameChart: true,
        strumLines,
        scrollSpeed,
        stage: typeof obj.stage === 'string' ? obj.stage : undefined,
        noteTypes: Array.isArray(obj.noteTypes) ? obj.noteTypes.map(String) : [],
        events: Array.isArray(obj.events) ? (obj.events as CodenameChart['events']) : [],
        bpm: Number.isFinite(Number(obj.bpm)) ? Number(obj.bpm) : undefined,
      },
    };
  }

  // 2. Legacy base FNF / Psych Engine format (`song: { notes: [...] }`)
  const songObj = (obj.song && typeof obj.song === 'object' ? obj.song : obj) as Record<string, unknown>;
  if (Array.isArray(songObj.notes)) {
    warnings.push('Detected legacy FNF/Psych chart format; auto-converted sections into Codename Engine strumLines.');
    const oppNotes: CodenameNote[] = [];
    const playerNotes: CodenameNote[] = [];

    for (const secRaw of songObj.notes) {
      const sec = (secRaw ?? {}) as Record<string, unknown>;
      const mustHit = Boolean(sec.mustHitSection);
      const sectionNotes = Array.isArray(sec.sectionNotes) ? sec.sectionNotes : [];

      for (const tuple of sectionNotes) {
        if (!Array.isArray(tuple) || tuple.length < 2) continue;
        const time = Number(tuple[0]);
        const rawLane = Number(tuple[1]);
        const sLen = Number(tuple[2] ?? 0);
        if (!Number.isFinite(time) || !Number.isFinite(rawLane) || rawLane < 0) continue;

        const lane = Math.floor(rawLane) % 4;
        const isSecondHalf = rawLane >= 4;
        const goesToPlayer = mustHit ? !isSecondHalf : isSecondHalf;

        const note: CodenameNote = {
          time: Math.max(0, time),
          id: lane,
          sLen: Number.isFinite(sLen) && sLen > 0 ? sLen : 0,
          type: 0,
        };

        if (goesToPlayer) playerNotes.push(note);
        else oppNotes.push(note);
      }
    }

    oppNotes.sort((a, b) => a.time - b.time);
    playerNotes.sort((a, b) => a.time - b.time);

    const speed = Number(songObj.speed);
    const bpm = Number(songObj.bpm);

    return {
      format: 'legacy-fnf',
      warnings,
      chart: {
        codenameChart: true,
        scrollSpeed: Number.isFinite(speed) && speed > 0 ? speed : 2.6,
        stage: typeof songObj.stage === 'string' ? songObj.stage : undefined,
        bpm: Number.isFinite(bpm) && bpm > 20 ? bpm : undefined,
        noteTypes: [],
        events: [],
        strumLines: [
          {
            characters: [typeof songObj.player2 === 'string' ? songObj.player2 : 'dad'],
            type: 0,
            position: 'dad',
            visible: true,
            notes: oppNotes,
          },
          {
            characters: [typeof songObj.player1 === 'string' ? songObj.player1 : 'bf'],
            type: 1,
            position: 'boyfriend',
            visible: true,
            notes: playerNotes,
          },
        ],
      },
    };
  }

  throw new Error(
    'Unrecognized chart JSON format. Expected Codename Engine "strumLines" array or legacy FNF "song.notes" sections.',
  );
}

export interface ClassifiedModFiles {
  metaFile: File | null;
  chartFiles: { difficulty: string; file: File }[];
  eventsFiles: File[];
  instFile: File | null;
  voicesFile: File | null;
  opponentVoicesFile: File | null;
  playerVoicesFile: File | null;
  coverFile: File | null;
  xmlFiles: File[];
  imageFiles: File[];
  jsScriptFiles: File[];
  hxScriptFiles: File[];
  unrecognized: string[];
}

export function classifyUploadedFiles(files: FileList | File[]): ClassifiedModFiles {
  const result: ClassifiedModFiles = {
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

  for (const file of Array.from(files)) {
    const lower = file.name.toLowerCase();
    const relPath = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || '').toLowerCase();

    if (lower === 'meta.json' || lower.endsWith('-meta.json')) {
      result.metaFile = file;
    } else if (lower === 'events.json' || lower.endsWith('-events.json') || (lower.includes('event') && lower.endsWith('.json'))) {
      result.eventsFiles.push(file);
    } else if (lower.endsWith('.json')) {
      const base = lower.replace(/\.json$/, '');
      const diff =
        base === 'chart'
          ? 'hard'
          : base.includes('easy')
            ? 'easy'
            : base.includes('normal')
              ? 'normal'
              : base.includes('hard')
                ? 'hard'
                : base;
      if (relPath.includes('charts/') || base !== 'meta') {
        result.chartFiles.push({ difficulty: diff, file });
      }
    } else if (lower.endsWith('.xml')) {
      result.xmlFiles.push(file);
    } else if (lower.endsWith('.js') || lower.endsWith('.mjs')) {
      result.jsScriptFiles.push(file);
    } else if (lower.endsWith('.hx') || lower.endsWith('.hxs') || lower.endsWith('.hxc')) {
      result.hxScriptFiles.push(file);
    } else if (/\.(ogg|mp3|wav|m4a)$/.test(lower)) {
      if (lower.startsWith('inst')) {
        result.instFile = file;
      } else if (lower.includes('voice') && (lower.includes('opp') || lower.includes('dad') || lower.includes('p2'))) {
        result.opponentVoicesFile = file;
      } else if (lower.includes('voice') && (lower.includes('player') || lower.includes('bf') || lower.includes('p1'))) {
        result.playerVoicesFile = file;
      } else if (lower.includes('voice')) {
        result.voicesFile = file;
      } else if (!result.instFile) {
        result.instFile = file;
      } else {
        result.unrecognized.push(file.name);
      }
    } else if (/\.(png|jpg|jpeg|webp)$/.test(lower)) {
      result.imageFiles.push(file);
      if (
        !result.coverFile &&
        !relPath.includes('/characters/') &&
        (lower.includes('cover') || lower.includes('icon') || lower.includes('bg') || lower.includes('stage') || !lower.includes('sprite'))
      ) {
        result.coverFile = file;
      }
    } else {
      result.unrecognized.push(file.name);
    }
  }

  if (!result.coverFile && result.imageFiles.length > 0) {
    result.coverFile = result.imageFiles[0];
  }

  return result;
}

export async function validateAndBuildMod(
  classified: ClassifiedModFiles,
  fallbackName?: string,
): Promise<ParsedModResult> {
  const warnings: string[] = [];

  if (classified.chartFiles.length === 0) {
    throw new Error('Please provide at least one chart JSON file (e.g., hard.json or chart.json).');
  }

  // Parse standalone events.json file(s)
  let standaloneEvents: CodenameEvent[] = [];
  for (const evFile of classified.eventsFiles) {
    try {
      const evText = await evFile.text();
      const parsedEv = parseEventsJson(JSON.parse(evText));
      standaloneEvents = mergeSongEvents(standaloneEvents, parsedEv);
    } catch {
      warnings.push(`Failed to parse events file "${evFile.name}"; skipped.`);
    }
  }

  // Parse charts and merge events into every chart
  const charts: Record<string, CodenameChart> = {};
  let detectedFormat: 'codename' | 'legacy-fnf' = 'codename';
  let inferredBpm: number | undefined;
  let totalNotes = 0;
  let sustainNotes = 0;
  let strumLines = 0;
  let allEvents: CodenameEvent[] = [...standaloneEvents];

  for (const item of classified.chartFiles) {
    const text = await item.file.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Invalid JSON syntax inside "${item.file.name}".`);
    }
    const parsed = parseCodenameChart(json);
    const mergedChartEvents = mergeSongEvents(parsed.chart.events, standaloneEvents);
    parsed.chart.events = mergedChartEvents;
    allEvents = mergeSongEvents(allEvents, mergedChartEvents);

    charts[item.difficulty.toLowerCase()] = parsed.chart;
    if (parsed.format === 'legacy-fnf') detectedFormat = 'legacy-fnf';
    if (!inferredBpm && parsed.chart.bpm) inferredBpm = parsed.chart.bpm;
    warnings.push(...parsed.warnings);

    strumLines = Math.max(strumLines, parsed.chart.strumLines.length);
    for (const sl of parsed.chart.strumLines) {
      totalNotes += sl.notes.length;
      sustainNotes += sl.notes.filter((n) => n.sLen > 0).length;
    }
  }

  // Parse optional JS modchart script (createModScript(game))
  let scriptSource: string | undefined;
  let scriptName: string | undefined;
  for (const jsFile of classified.jsScriptFiles) {
    const content = await jsFile.text();
    if (!scriptSource && /createModScript/.test(content)) {
      scriptSource = content;
      scriptName = jsFile.name;
    } else if (!scriptSource) {
      scriptSource = content;
      scriptName = jsFile.name;
      warnings.push(`Attached JS script "${jsFile.name}" (ensure it defines createModScript(game)).`);
    }
  }

  // Never silently drop HScript files
  const skippedHxScripts = classified.hxScriptFiles.map((f) => f.name);
  if (skippedHxScripts.length > 0) {
    warnings.push(
      `Skipped ${skippedHxScripts.length} HScript (.hx) file(s): ${skippedHxScripts.join(', ')}. Port them to a JS createModScript(game) hook to run in browser.`,
    );
  }

  // Parse meta.json (or synthesize one cleanly if omitted)
  let meta: CodenameMeta;
  if (classified.metaFile) {
    const text = await classified.metaFile.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Invalid JSON syntax inside "${classified.metaFile.name}".`);
    }
    const parsedMeta = parseCodenameMeta(json, fallbackName);
    meta = parsedMeta.meta;
    warnings.push(...parsedMeta.warnings);
  } else {
    warnings.push('No meta.json provided; generated default metadata from chart filename.');
    const rawName = fallbackName || classified.chartFiles[0].file.name.replace(/\.json$/i, '');
    meta = {
      name: rawName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-'),
      displayName: rawName.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      bpm: inferredBpm || 120,
      beatsPerMeasure: 4,
      stepsPerBeat: 4,
      needsVoices: Boolean(classified.voicesFile || classified.opponentVoicesFile || classified.playerVoicesFile),
      color: '#F5A623',
      difficulties: Object.keys(charts),
      opponentModeAllowed: true,
      artist: 'Imported Mod',
      week: 'Custom Mods',
    };
  }

  // Ensure meta.difficulties matches available chart files
  const chartDiffs = Object.keys(charts);
  meta.difficulties = chartDiffs;

  // Inherit stage name from first chart if meta didn't define one
  if (!meta.stage) {
    const firstChartStage = Object.values(charts).find((c) => c.stage)?.stage;
    if (firstChartStage) meta.stage = firstChartStage;
  }

  if (!classified.instFile) {
    warnings.push('No Inst audio stem attached — chart will play with visual timeline and optional hitsounds.');
  }

  return {
    meta,
    charts,
    events: allEvents,
    detectedFormat,
    warnings: Array.from(new Set(warnings)),
    scriptSource,
    scriptName,
    skippedHxScripts,
    stats: {
      difficulties: chartDiffs,
      totalNotes,
      sustainNotes,
      strumLines,
      eventCount: allEvents.length,
    },
  };
}

/** Sample Codename Engine meta.json & chart.json downloads for testing the importer */
export function buildSampleModFiles(): { metaJson: string; chartJson: string } {
  const meta: CodenameMeta = {
    name: 'sample-groove',
    displayName: 'Sample Groove',
    bpm: 120,
    beatsPerMeasure: 4,
    stepsPerBeat: 4,
    needsVoices: true,
    color: '#00C8E6',
    difficulties: ['hard'],
    coopAllowed: false,
    opponentModeAllowed: true,
    artist: 'Codename Template',
    week: 'Custom Mods',
  };

  const stepMs = 125; // 120 BPM 16th note
  const oppNotes: CodenameNote[] = [
    { time: stepMs * 16, id: 0, sLen: 0, type: 0 },
    { time: stepMs * 18, id: 2, sLen: 0, type: 0 },
    { time: stepMs * 20, id: 1, sLen: 0, type: 0 },
    { time: stepMs * 22, id: 3, sLen: stepMs * 2, type: 0 },
    { time: stepMs * 28, id: 0, sLen: 0, type: 0 },
    { time: stepMs * 30, id: 1, sLen: 0, type: 0 },
  ];
  const playerNotes: CodenameNote[] = [
    { time: stepMs * 32, id: 0, sLen: 0, type: 0 },
    { time: stepMs * 34, id: 2, sLen: 0, type: 0 },
    { time: stepMs * 36, id: 1, sLen: 0, type: 0 },
    { time: stepMs * 38, id: 3, sLen: stepMs * 2, type: 0 },
    { time: stepMs * 44, id: 2, sLen: 0, type: 0 },
    { time: stepMs * 46, id: 3, sLen: stepMs * 3, type: 0 },
  ];

  const chart: CodenameChart = {
    codenameChart: true,
    scrollSpeed: 2.6,
    stage: 'neon_alley',
    noteTypes: [],
    events: [],
    strumLines: [
      { characters: ['dad'], type: 0, position: 'dad', visible: true, notes: oppNotes },
      { characters: ['bf'], type: 1, position: 'boyfriend', visible: true, notes: playerNotes },
    ],
  };

  return {
    metaJson: JSON.stringify(meta, null, 2),
    chartJson: JSON.stringify(chart, null, 2),
  };
}
