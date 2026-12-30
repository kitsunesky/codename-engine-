import type { CodenameChart, CodenameNote, SongEntry } from '../types/codename';
import { assetUrl } from '../utils/assetUrl';

export const MENU_ROOFTOP_BG = assetUrl('src/assets/images/menu_rooftop_bg_1798541329126.jpg');
export const STAGE_NEON_ALLEY_BG = assetUrl('src/assets/images/stage_neon_alley_1798541329437.jpg');
export const STAGE_MIDNIGHT_STUDIO_BG = assetUrl('src/assets/images/stage_midnight_studio_1798541329737.jpg');
export const COVER_DEMO_TRACK = assetUrl('src/assets/images/cover_demo_track_1798541331084.jpg');

/** Compact helper to author musical patterns in step coordinates (1 step = 1/4 beat) */
type PatternTuple = [step: number, lane: number, sustainSteps?: number];

function buildNotes(
  bpm: number,
  barStart: number,
  pattern: PatternTuple[],
): CodenameNote[] {
  const stepMs = (60 / bpm / 4) * 1000;
  const barOffsetMs = barStart * 16 * stepMs;
  return pattern.map(([step, lane, sustainSteps = 0]) => ({
    time: Math.round(barOffsetMs + step * stepMs),
    id: lane,
    sLen: sustainSteps > 0 ? Math.round(sustainSteps * stepMs) : 0,
    type: 0,
  }));
}

function buildNeonAlleyChart(diff: 'easy' | 'normal' | 'hard'): CodenameChart {
  const bpm = 128;

  const oppA_hard: PatternTuple[] = [
    [0, 0], [2, 1], [4, 2], [6, 3], [8, 2], [10, 1], [12, 0, 3],
    [16, 1], [18, 2], [20, 3], [22, 1], [24, 0], [26, 2], [28, 3, 3],
  ];
  const oppB_hard: PatternTuple[] = [
    [0, 3], [2, 2], [3, 1], [4, 0], [6, 2], [8, 3, 2], [12, 1], [14, 0],
    [16, 2], [18, 3], [19, 2], [20, 1], [22, 0], [24, 2], [26, 1], [28, 3, 3],
  ];
  const oppDrop_hard: PatternTuple[] = [
    [0, 0], [1, 1], [2, 2], [4, 3], [5, 2], [6, 1], [8, 0, 2], [11, 2], [12, 3], [14, 1],
    [16, 3], [17, 2], [18, 1], [20, 0], [22, 2], [24, 1], [26, 3], [28, 2, 3],
  ];

  const easyTrim = (p: PatternTuple[]): PatternTuple[] =>
    p.filter(([s]) => s % 4 === 0 || s % 8 === 6).map(([s, l, len]) => [s, l, len]);

  const normalTrim = (p: PatternTuple[]): PatternTuple[] =>
    p.filter(([s]) => s % 2 === 0).map(([s, l, len]) => [s, l, len]);

  const pick = (p: PatternTuple[]): PatternTuple[] =>
    diff === 'easy' ? easyTrim(p) : diff === 'normal' ? normalTrim(p) : p;

  const oppNotes: CodenameNote[] = [
    ...buildNotes(bpm, 2, pick(oppA_hard)),
    ...buildNotes(bpm, 6, pick(oppB_hard)),
    ...buildNotes(bpm, 10, pick(oppDrop_hard)),
    ...buildNotes(bpm, 14, pick(oppA_hard)),
  ];

  const playerNotes: CodenameNote[] = [
    ...buildNotes(bpm, 4, pick(oppA_hard)),
    ...buildNotes(bpm, 8, pick(oppB_hard)),
    ...buildNotes(bpm, 12, pick(oppDrop_hard)),
    ...buildNotes(bpm, 16, pick(oppB_hard)),
  ];

  // Final duet climax bar 18-19
  const climaxOpp: PatternTuple[] = [
    [0, 0], [2, 2], [4, 1], [6, 3], [8, 0, 2], [12, 3, 2],
    [16, 1], [18, 2], [20, 3], [22, 2], [24, 0, 4],
  ];
  const climaxPlayer: PatternTuple[] = [
    [0, 3], [2, 1], [4, 2], [6, 0], [8, 3, 2], [12, 0, 2],
    [16, 2], [18, 1], [20, 0], [22, 1], [24, 3, 4],
  ];

  oppNotes.push(...buildNotes(bpm, 18, pick(climaxOpp)));
  playerNotes.push(...buildNotes(bpm, 18, pick(climaxPlayer)));

  return {
    codenameChart: true,
    stage: 'neon_alley',
    scrollSpeed: diff === 'easy' ? 2.1 : diff === 'normal' ? 2.55 : 2.95,
    noteTypes: [],
    events: [
      { name: 'Camera Movement', time: 0, params: [0] },
      { name: 'Camera Movement', time: Math.round((60 / bpm) * 4 * 4 * 1000), params: [1] },
    ],
    strumLines: [
      {
        characters: ['rival'],
        type: 0,
        position: 'dad',
        visible: true,
        notes: oppNotes.sort((a, b) => a.time - b.time),
      },
      {
        characters: ['bf'],
        type: 1,
        position: 'boyfriend',
        visible: true,
        notes: playerNotes.sort((a, b) => a.time - b.time),
      },
    ],
  };
}

function buildMidnightCheckChart(diff: 'easy' | 'normal' | 'hard'): CodenameChart {
  const bpm = 105;

  const phrase1: PatternTuple[] = [
    [0, 0, 2], [4, 2], [6, 1], [8, 3, 2], [12, 2], [14, 0],
    [16, 1], [18, 3], [20, 2, 2], [24, 0], [26, 1], [28, 3, 2],
  ];
  const phrase2: PatternTuple[] = [
    [0, 2], [2, 1], [4, 0], [6, 2], [8, 3, 2], [11, 2], [12, 1], [14, 0],
    [16, 0], [18, 2], [20, 3], [22, 1], [24, 2, 3], [28, 0, 2],
  ];

  const trim = (p: PatternTuple[]): PatternTuple[] => {
    if (diff === 'easy') return p.filter(([s]) => s % 4 === 0);
    if (diff === 'normal') return p.filter(([s]) => s % 2 === 0);
    return p;
  };

  const oppNotes: CodenameNote[] = [
    ...buildNotes(bpm, 1, trim(phrase1)),
    ...buildNotes(bpm, 5, trim(phrase2)),
    ...buildNotes(bpm, 9, trim(phrase1)),
  ];

  const playerNotes: CodenameNote[] = [
    ...buildNotes(bpm, 3, trim(phrase1)),
    ...buildNotes(bpm, 7, trim(phrase2)),
    ...buildNotes(bpm, 11, trim(phrase2)),
  ];

  return {
    codenameChart: true,
    stage: 'midnight_studio',
    scrollSpeed: diff === 'easy' ? 1.85 : diff === 'normal' ? 2.25 : 2.6,
    noteTypes: [],
    events: [],
    strumLines: [
      {
        characters: ['producer'],
        type: 0,
        position: 'dad',
        visible: true,
        notes: oppNotes.sort((a, b) => a.time - b.time),
      },
      {
        characters: ['bf'],
        type: 1,
        position: 'boyfriend',
        visible: true,
        notes: playerNotes.sort((a, b) => a.time - b.time),
      },
    ],
  };
}

export const BUILTIN_SONGS: SongEntry[] = [
  {
    id: 'builtin-neon-alley',
    source: 'builtin',
    meta: {
      name: 'neon-alley',
      displayName: 'Neon Alley',
      bpm: 128,
      beatsPerMeasure: 4,
      stepsPerBeat: 4,
      needsVoices: true,
      color: '#F5A623',
      difficulties: ['easy', 'normal', 'hard'],
      coopAllowed: false,
      opponentModeAllowed: true,
      artist: 'Codename Demo Session',
      week: 'Week 1: Rooftop Rehearsal',
      stage: 'neon_alley',
    },
    charts: {
      easy: buildNeonAlleyChart('easy'),
      normal: buildNeonAlleyChart('normal'),
      hard: buildNeonAlleyChart('hard'),
    },
    stageBackgroundUrl: STAGE_NEON_ALLEY_BG,
    coverArtUrl: COVER_DEMO_TRACK,
    accentColor: '#F5A623',
    description: 'High-energy call-and-response rooftop groove with crisp sustain tails and beat sync.',
    synthPreset: 'neon_alley',
  },
  {
    id: 'builtin-midnight-check',
    source: 'builtin',
    meta: {
      name: 'midnight-check',
      displayName: 'Midnight Check',
      bpm: 105,
      beatsPerMeasure: 4,
      stepsPerBeat: 4,
      needsVoices: true,
      color: '#00C8E6',
      difficulties: ['easy', 'normal', 'hard'],
      coopAllowed: false,
      opponentModeAllowed: true,
      artist: 'Codename Demo Session',
      week: 'Week 1: Rooftop Rehearsal',
      stage: 'midnight_studio',
    },
    charts: {
      easy: buildMidnightCheckChart('easy'),
      normal: buildMidnightCheckChart('normal'),
      hard: buildMidnightCheckChart('hard'),
    },
    stageBackgroundUrl: STAGE_MIDNIGHT_STUDIO_BG,
    coverArtUrl: COVER_DEMO_TRACK,
    accentColor: '#00C8E6',
    description: 'Laid-back studio pocket groove built for timing calibration and warm-up runs.',
    synthPreset: 'midnight_check',
  },
];

export function countChartNotes(chart: CodenameChart): {
  total: number;
  player: number;
  opponent: number;
  sustains: number;
} {
  let player = 0;
  let opponent = 0;
  let sustains = 0;

  for (const sl of chart.strumLines) {
    for (const n of sl.notes) {
      if (sl.type === 1) player += 1;
      else if (sl.type === 0) opponent += 1;
      if (n.sLen > 0) sustains += 1;
    }
  }

  return {
    total: player + opponent,
    player,
    opponent,
    sustains,
  };
}
