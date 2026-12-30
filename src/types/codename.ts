export type ScreenId =
  | 'TITLE'
  | 'MAIN_MENU'
  | 'STORY_MODE'
  | 'FREEPLAY'
  | 'CREDITS'
  | 'MODS'
  | 'OPTIONS'
  | 'EDITORS'
  | 'PLAYING';

export type LaneDirection = 0 | 1 | 2 | 3; // 0: Left, 1: Down, 2: Up, 3: Right

export type JudgementType = 'sick' | 'good' | 'bad' | 'shit' | 'miss';

export type DifficultyName = string; // 'easy' | 'normal' | 'hard' | custom

export type EditorTabId =
  | 'chart'
  | 'character'
  | 'stage'
  | 'alphabet'
  | 'modchart';

export interface CodenameMeta {
  /** Internal song folder/id */
  name: string;
  /** Human-readable display title */
  displayName?: string;
  bpm: number;
  beatsPerMeasure?: number;
  stepsPerBeat?: number;
  needsVoices?: boolean;
  icon?: string;
  color?: string;
  difficulties?: string[];
  coopAllowed?: boolean;
  opponentModeAllowed?: boolean;
  /** Optional custom metadata for web launcher */
  artist?: string;
  week?: string;
  stage?: string;
  coverUrl?: string;
}

export interface CodenameNote {
  /** Time in milliseconds */
  time: number;
  /** Lane index 0..3 (Left, Down, Up, Right) */
  id: number;
  /** Sustain/hold length in milliseconds */
  sLen: number;
  /** Optional note type index */
  type?: number;
}

export interface CodenameStrumLine {
  characters?: string[];
  /** 0 = Opponent, 1 = Player, 2 = Extra/GF */
  type: 0 | 1 | 2;
  position?: string;
  notes: CodenameNote[];
  visible?: boolean;
  strumPos?: [number, number];
  strumScale?: number;
  strumSpacing?: number;
  vocalsSuffix?: string;
}

export interface CodenameEvent {
  name: string;
  time: number;
  params: unknown[];
}

export interface CodenameChart {
  strumLines: CodenameStrumLine[];
  scrollSpeed: number;
  stage?: string;
  noteTypes?: string[];
  events?: CodenameEvent[];
  codenameChart?: boolean;
  /** Optional BPM metadata carried from legacy chart imports */
  bpm?: number;
}

export interface RuntimeNote {
  uid: number;
  time: number;
  lane: LaneDirection;
  sLen: number;
  isPlayer: boolean;
  strumIndex: number;
  hit: boolean;
  missed: boolean;
  holding: boolean;
  holdFinished: boolean;
  holdProgress: number; // ms held so far
  type: number;
}

export interface SongAudioBlobs {
  instBlob?: Blob;
  voicesBlob?: Blob;
  opponentVoicesBlob?: Blob;
  playerVoicesBlob?: Blob;
  coverBlob?: Blob;
}

export interface ModImportReport {
  charts: string[];
  audioStems: string[];
  hasCoverArt: boolean;
  stageName?: string;
  stageMatched: boolean;
  matchedCharacters: {
    slot: 'opponent' | 'player' | 'gf';
    requested: string;
    matched?: string;
  }[];
  eventCount: number;
  jsScriptName?: string;
  skippedHxScripts: string[];
  warnings: string[];
}

export interface SongEntry {
  id: string;
  source: 'builtin' | 'mod';
  meta: CodenameMeta;
  /** Map of lowercase difficulty name -> parsed CodenameChart */
  charts: Record<string, CodenameChart>;
  /** Optional merged standalone events.json events for this song */
  events?: CodenameEvent[];
  stageBackgroundUrl: string;
  coverArtUrl: string;
  accentColor: string;
  description?: string;
  /** Present only for built-in synth tracks */
  synthPreset?: 'neon_alley' | 'midnight_check';
  /** ISO date when imported */
  importedAt?: string;
  /** Auto-bound XML character & stage asset IDs matched during import */
  boundStageId?: string;
  boundOpponentCharId?: string;
  boundPlayerCharId?: string;
  boundGfCharId?: string;
  /** Optional JS modchart source exposing createModScript(game) */
  scriptSource?: string;
  scriptName?: string;
  /** HScript (.hx) files detected during import that were skipped and need manual JS porting */
  skippedHxScripts?: string[];
  /** Detailed import report generated when this mod was imported */
  importReport?: ModImportReport;
  /** Stored audio stem info for mods */
  audioInfo?: {
    hasInst: boolean;
    hasVoices: boolean;
    hasOpponentVoices: boolean;
    hasPlayerVoices: boolean;
    instName?: string;
    voicesName?: string;
  };
}

export interface StoredModRecord extends Omit<SongEntry, 'stageBackgroundUrl' | 'coverArtUrl'> {
  stageBackgroundUrl: string;
  coverArtUrl: string;
  audio: SongAudioBlobs;
}

export interface KeyBinds {
  left: string;
  down: string;
  up: string;
  right: string;
  pause: string;
  restart: string;
}

export interface EngineOptions {
  // Gameplay
  downscroll: boolean;
  middlescroll: boolean;
  ghostTapping: boolean;
  overrideScrollSpeed: boolean;
  scrollSpeed: number;
  audioOffsetMs: number;
  botplay: boolean;
  noFail: boolean;
  opponentMode: boolean;
  // Audio
  masterVolume: number;
  instVolume: number;
  voicesVolume: number;
  hitsoundEnabled: boolean;
  hitsoundVolume: number;
  menuSfxEnabled: boolean;
  // Visuals
  laneUnderlayOpacity: number;
  beatZoomIntensity: number;
  showJudgements: boolean;
  showFps: boolean;
  flashingLights: boolean;
  // Controls
  keyBinds: KeyBinds;
}

export interface ScoreRecord {
  score: number;
  accuracy: number;
  rank: string;
  misses: number;
  maxCombo: number;
  playedAt: string;
}

export interface GameplayStats {
  score: number;
  combo: number;
  maxCombo: number;
  misses: number;
  sick: number;
  good: number;
  bad: number;
  shit: number;
  health: number; // 0..2 (1 = center)
  accuracy: number; // 0..100
  rank: string;
  totalNotesHitOrMissed: number;
  totalScoreWeight: number;
  isFC: boolean;
}

export interface PlaySessionConfig {
  song: SongEntry;
  difficulty: string;
  chart: CodenameChart;
  /** Optional queue for Story Mode weeks */
  weekQueue?: { song: SongEntry; difficulty: string }[];
  weekIndex?: number;
  returnTo: 'STORY_MODE' | 'FREEPLAY' | 'MODS' | 'MAIN_MENU' | 'EDITORS';
}

export const LANE_COLORS: Record<LaneDirection, { main: string; glow: string; dark: string; name: string }> = {
  0: { main: '#C24B99', glow: '#F07ACA', dark: '#5B1F47', name: 'Left' },
  1: { main: '#00C8E6', glow: '#6BEBFF', dark: '#005666', name: 'Down' },
  2: { main: '#12E25A', glow: '#75FF9E', dark: '#0A5E28', name: 'Up' },
  3: { main: '#F9393F', glow: '#FF8A8D', dark: '#6E171A', name: 'Right' },
};

export const DEFAULT_KEYBINDS: KeyBinds = {
  left: 'ArrowLeft',
  down: 'ArrowDown',
  up: 'ArrowUp',
  right: 'ArrowRight',
  pause: 'Escape',
  restart: 'KeyR',
};

export const KEYBIND_PRESETS: Record<'arrows' | 'wasd' | 'dfjk', Partial<KeyBinds>> = {
  arrows: {
    left: 'ArrowLeft',
    down: 'ArrowDown',
    up: 'ArrowUp',
    right: 'ArrowRight',
  },
  wasd: {
    left: 'KeyA',
    down: 'KeyS',
    up: 'KeyW',
    right: 'KeyD',
  },
  dfjk: {
    left: 'KeyD',
    down: 'KeyF',
    up: 'KeyJ',
    right: 'KeyK',
  },
};

export const DEFAULT_OPTIONS: EngineOptions = {
  downscroll: false,
  middlescroll: false,
  ghostTapping: true,
  overrideScrollSpeed: false,
  scrollSpeed: 2.6,
  audioOffsetMs: 0,
  botplay: false,
  noFail: false,
  opponentMode: false,
  masterVolume: 0.8,
  instVolume: 0.85,
  voicesVolume: 0.9,
  hitsoundEnabled: false,
  hitsoundVolume: 0.35,
  menuSfxEnabled: true,
  laneUnderlayOpacity: 0.55,
  beatZoomIntensity: 1.0,
  showJudgements: true,
  showFps: false,
  flashingLights: true,
  keyBinds: { ...DEFAULT_KEYBINDS },
};

export function formatKeyCode(code: string): string {
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowRight') return '→';
  if (code === 'Space') return 'SPACE';
  if (code === 'Escape') return 'ESC';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code.toUpperCase();
}
