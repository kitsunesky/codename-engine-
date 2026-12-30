import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, RotateCcw, ArrowRight, Volume2 } from 'lucide-react';
import {
  LANE_COLORS,
  formatKeyCode,
  type CodenameEvent,
  type EngineOptions,
  type GameplayStats,
  type JudgementType,
  type LaneDirection,
  type PlaySessionConfig,
  type RuntimeNote,
} from '../types/codename';
import { sharedAudioEngine } from '../engine/audioEngine';
import {
  compileModScript,
  matchCharacterAsset,
  mergeSongEvents,
  type ModScriptGameApi,
  type ModScriptHooks,
} from '../engine/modBinding';
import {
  JUDGEMENT_CONFIG,
  JUDGEMENT_WINDOWS,
  applyGhostMiss,
  applyHoldScore,
  applyJudgement,
  createInitialStats,
  evaluateTiming,
  formatScore,
} from '../engine/rhythmCore';
import { saveScoreIfBest } from '../engine/storage';
import {
  createCharacterAnimator,
  type CharacterAnimatorLike,
} from '../engine/animateAtlasAnimator';
import {
  BF_DEAD_ASSETS,
  COUNTDOWN_IMAGES,
  HEALTH_BAR_IMG_URL,
  LOADING_FUNKAY_URL,
  loadDefaultNoteskin,
  loadNoteSplashes,
  loadRatingSprites,
  loadSparrowBundle,
  type LoadedNoteskin,
  type LoadedRatingSprites,
} from '../data/gameAssets';
import { CodenameCornerHud } from './CodenameCornerHud';
import { SparrowSpriteCanvas } from './SparrowSpriteCanvas';
import type {
  RuntimeCharacterAsset,
  RuntimeStageAsset,
  SparrowFrame,
} from '../types/codenameXml';

interface GameplayCanvasProps {
  session: PlaySessionConfig;
  options: EngineOptions;
  opponentChar?: RuntimeCharacterAsset | null;
  playerChar?: RuntimeCharacterAsset | null;
  gfChar?: RuntimeCharacterAsset | null;
  customStage?: RuntimeStageAsset | null;
  allCharacters?: RuntimeCharacterAsset[];
  onExit: (target: PlaySessionConfig['returnTo']) => void;
  onOpenOptions: (category?: 'controls' | null) => void;
  onNextWeekSong?: () => void;
  onScoreSaved: () => void;
}

type PlayPhase = 'LOADING' | 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'GAME_OVER' | 'RESULTS';

interface ActiveNoteSplash {
  x: number;
  y: number;
  prefix: string;
  spawnAt: number;
}

interface JudgementPopup {
  kind: JudgementType;
  combo: number;
  spawnAt: number;
  seedX: number;
  seedVy: number;
  comboVy: number;
}

const LANE_SPLASH_COLORS: Record<LaneDirection, 'purple' | 'blue' | 'green' | 'red'> = {
  0: 'purple',
  1: 'blue',
  2: 'green',
  3: 'red',
};

interface CharacterAnimState {
  pose: 'idle' | 'miss' | LaneDirection;
  poseUntil: number;
}

const NOTE_RECEPTOR_NAMES: Record<LaneDirection, string> = {
  0: 'arrowLEFT0000',
  1: 'arrowDOWN0000',
  2: 'arrowUP0000',
  3: 'arrowRIGHT0000',
};
const NOTE_PRESS_PREFIX: Record<LaneDirection, string> = {
  0: 'left press',
  1: 'down press',
  2: 'up press',
  3: 'right press',
};
const NOTE_CONFIRM_PREFIX: Record<LaneDirection, string> = {
  0: 'left confirm',
  1: 'down confirm',
  2: 'up confirm',
  3: 'right confirm',
};
const NOTE_HEAD_NAMES: Record<LaneDirection, string> = {
  0: 'purple0000',
  1: 'blue0000',
  2: 'green0000',
  3: 'red0000',
};
const NOTE_HOLD_PIECE_NAMES: Record<LaneDirection, string> = {
  0: 'purple hold piece0000',
  1: 'blue hold piece0000',
  2: 'green hold piece0000',
  3: 'red hold piece0000',
};
// Preserves the classic FNF typo "pruple end hold0000" inside default.xml
const NOTE_HOLD_END_NAMES: Record<LaneDirection, string> = {
  0: 'pruple end hold0000',
  1: 'blue hold end0000',
  2: 'green hold end0000',
  3: 'red hold end0000',
};

function findNoteFrame(skin: LoadedNoteskin, exactName: string): SparrowFrame | null {
  const exact = skin.atlas.frames.find((f) => f.name === exactName);
  if (exact) return exact;
  const lower = exactName.toLowerCase();
  return skin.atlas.frames.find((f) => f.name.toLowerCase().startsWith(lower)) || null;
}

function drawSparrowFrameCentered(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  frame: SparrowFrame,
  cx: number,
  cy: number,
  scale: number,
  alpha = 1,
): void {
  const fw = frame.frameWidth || frame.width;
  const fh = frame.frameHeight || frame.height;
  const dx = cx + (-fw / 2 - frame.frameX) * scale;
  const dy = cy + (-fh / 2 - frame.frameY) * scale;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(
    image,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    dx,
    dy,
    frame.width * scale,
    frame.height * scale,
  );
  ctx.restore();
}

const ARROW_ROTATIONS: Record<LaneDirection, number> = {
  0: Math.PI, // Left
  1: Math.PI / 2, // Down
  2: -Math.PI / 2, // Up
  3: 0, // Right
};

function traceArrowPath(ctx: CanvasRenderingContext2D, r: number): void {
  // Iconic bold chunked rhythm arrow pointing RIGHT (rotated per lane)
  ctx.beginPath();
  ctx.moveTo(r * 0.96, 0);
  ctx.lineTo(r * 0.08, -r * 0.88);
  ctx.lineTo(-r * 0.22, -r * 0.56);
  ctx.lineTo(r * 0.14, -r * 0.25);
  ctx.lineTo(-r * 0.86, -r * 0.25);
  ctx.lineTo(-r * 0.86, r * 0.25);
  ctx.lineTo(r * 0.14, r * 0.25);
  ctx.lineTo(-r * 0.22, r * 0.56);
  ctx.lineTo(r * 0.08, r * 0.88);
  ctx.closePath();
}

function drawArrowReceptor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  lane: LaneDirection,
  pressed: boolean,
  hitFlash: number,
): void {
  const color = LANE_COLORS[lane];
  const scale = pressed ? 0.91 : hitFlash > 0 ? 1.09 : 1;
  const r = (size / 2) * scale;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ARROW_ROTATIONS[lane]);

  traceArrowPath(ctx, r);

  if (hitFlash > 0) {
    ctx.fillStyle = color.glow;
    ctx.globalAlpha = Math.min(1, 0.35 + hitFlash * 0.65);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.2;
    ctx.stroke();
  } else if (pressed) {
    ctx.fillStyle = color.dark;
    ctx.fill();
    ctx.strokeStyle = color.main;
    ctx.lineWidth = 3;
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(18, 22, 32, 0.68)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(205, 214, 232, 0.58)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  ctx.restore();
}

function drawArrowNote(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  lane: LaneDirection,
  alpha = 1,
): void {
  const color = LANE_COLORS[lane];
  const r = size / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(ARROW_ROTATIONS[lane]);

  // Subtle dark outer shadow for crisp contrast over stage artwork
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  traceArrowPath(ctx, r * 0.98);
  ctx.fillStyle = color.main;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = '#0B0D12';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Inner bright highlight core
  traceArrowPath(ctx, r * 0.6);
  ctx.fillStyle = color.glow;
  ctx.globalAlpha = alpha * 0.82;
  ctx.fill();

  ctx.restore();
}

/** Stylized cel-shaded performer drawn directly on stage with beat bob & sing poses */
function drawPerformer(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  scale: number,
  isPlayer: boolean,
  beatPhase: number,
  anim: CharacterAnimState,
  nowMs: number,
  accentColor: string,
): void {
  const isSinging = anim.pose !== 'idle' && nowMs < anim.poseUntil;
  const pose = isSinging ? anim.pose : 'idle';
  const beatBounce = Math.abs(Math.sin(beatPhase * Math.PI)) * 9 * scale;

  let offsetX = 0;
  let offsetY = 0;
  let tilt = 0;

  if (pose === 0) {
    offsetX = -14 * scale;
    tilt = -0.07;
  } else if (pose === 3) {
    offsetX = 14 * scale;
    tilt = 0.07;
  } else if (pose === 1) {
    offsetY = 12 * scale;
    tilt = isPlayer ? 0.03 : -0.03;
  } else if (pose === 2) {
    offsetY = -16 * scale;
  } else if (pose === 'miss') {
    offsetX = Math.sin(nowMs * 0.05) * 6 * scale;
    tilt = -0.09;
  }

  ctx.save();
  ctx.translate(baseX + offsetX, baseY);

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 44 * scale, 11 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Character body pivots around feet
  ctx.translate(0, offsetY);
  ctx.rotate(tilt);

  const torsoBounce = isSinging ? 2 * scale : beatBounce * 0.65;
  const primaryFill = isPlayer ? '#00C8E6' : accentColor;
  const coatFill = isPlayer ? '#F3F4F6' : '#252B3B';
  const ink = '#0B0D12';
  const lineW = Math.max(2, 3.2 * scale);

  // Legs
  ctx.strokeStyle = ink;
  ctx.lineWidth = lineW;
  ctx.fillStyle = isPlayer ? '#1E3A8A' : '#181B24';
  ctx.beginPath();
  ctx.roundRect(-24 * scale, -56 * scale + torsoBounce * 0.2, 20 * scale, 50 * scale - torsoBounce * 0.2, 7 * scale);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(4 * scale, -56 * scale + torsoBounce * 0.2, 20 * scale, 50 * scale - torsoBounce * 0.2, 7 * scale);
  ctx.fill();
  ctx.stroke();

  // Sneakers
  ctx.fillStyle = isPlayer ? '#F9393F' : '#F5A623';
  ctx.beginPath();
  ctx.roundRect(-30 * scale, -12 * scale, 28 * scale, 13 * scale, 6 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(2 * scale, -12 * scale, 28 * scale, 13 * scale, 6 * scale);
  ctx.fill();
  ctx.stroke();

  // Torso jacket
  const torsoY = -126 * scale + torsoBounce;
  ctx.fillStyle = coatFill;
  ctx.beginPath();
  ctx.roundRect(-34 * scale, torsoY, 68 * scale, 76 * scale, 18 * scale);
  ctx.fill();
  ctx.stroke();

  // Shirt emblem / stripe
  ctx.fillStyle = primaryFill;
  ctx.beginPath();
  ctx.roundRect(-14 * scale, torsoY + 18 * scale, 28 * scale, 34 * scale, 8 * scale);
  ctx.fill();
  ctx.stroke();

  // Microphone arm
  const armDir = isPlayer ? -1 : 1;
  ctx.save();
  ctx.translate(armDir * 30 * scale, torsoY + 28 * scale);
  const micAngle =
    pose === 2 ? armDir * -0.55 : pose === 1 ? armDir * 0.35 : pose === 0 || pose === 3 ? armDir * -0.15 : armDir * 0.1;
  ctx.rotate(micAngle);
  ctx.fillStyle = isPlayer ? '#E5E7EB' : '#31394D';
  ctx.beginPath();
  ctx.roundRect(armDir > 0 ? -4 * scale : -32 * scale, -8 * scale, 36 * scale, 16 * scale, 8 * scale);
  ctx.fill();
  ctx.stroke();
  // Mic handle & grille
  const handX = armDir * 34 * scale;
  ctx.fillStyle = '#1E2430';
  ctx.beginPath();
  ctx.roundRect(handX - 5 * scale, -22 * scale, 10 * scale, 24 * scale, 4 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pose === 'miss' ? '#F9393F' : '#CBD5E1';
  ctx.beginPath();
  ctx.arc(handX, -27 * scale, 11 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Head
  const headY = -162 * scale + torsoBounce * 1.25;
  ctx.fillStyle = pose === 'miss' ? '#C4B5FD' : '#F3D2B3';
  ctx.beginPath();
  ctx.arc(0, headY, 34 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair / Cap / Visor
  if (isPlayer) {
    // Bold arcade spiky hair + backward cap
    ctx.fillStyle = '#00A8CC';
    ctx.beginPath();
    ctx.arc(-4 * scale, headY - 8 * scale, 34 * scale, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cap dome & brim
    ctx.fillStyle = '#F9393F';
    ctx.beginPath();
    ctx.arc(0, headY - 12 * scale, 31 * scale, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(14 * scale, headY - 16 * scale, 26 * scale, 10 * scale, 5 * scale);
    ctx.fill();
    ctx.stroke();
  } else {
    // Rival sleek jacket hood / shades
    ctx.fillStyle = '#1F2433';
    ctx.beginPath();
    ctx.arc(0, headY - 6 * scale, 36 * scale, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();
    ctx.stroke();
    // Stylish amber visor
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(-24 * scale, headY - 8 * scale, 48 * scale, 15 * scale, 7 * scale);
    ctx.fill();
    ctx.stroke();
  }

  // Eyes / Mouth expression
  if (isPlayer) {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(-10 * scale, headY + 2 * scale, 4 * scale, pose === 'miss' ? 2 * scale : 6 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(10 * scale, headY + 2 * scale, 4 * scale, pose === 'miss' ? 2 * scale : 6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth reacts to singing pose
  ctx.fillStyle = pose === 'miss' ? '#1E2430' : isSinging ? '#7F1D1D' : ink;
  if (isSinging && pose !== 'miss') {
    ctx.beginPath();
    ctx.ellipse(0, headY + 18 * scale, 9 * scale, pose === 2 ? 9 * scale : 6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (pose === 'miss') {
    ctx.beginPath();
    ctx.moveTo(-10 * scale, headY + 20 * scale);
    ctx.lineTo(10 * scale, headY + 16 * scale);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, headY + 15 * scale, 8 * scale, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBoombox(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  baseY: number,
  scale: number,
  beatPhase: number,
): void {
  const thump = Math.pow(Math.max(0, 1 - (beatPhase % 1) * 2.4), 2);
  const w = (220 + thump * 12) * scale;
  const h = (118 + thump * 8) * scale;
  const x = centerX - w / 2;
  const y = baseY - h;

  ctx.save();
  ctx.strokeStyle = '#0B0D12';
  ctx.lineWidth = Math.max(2, 3.2 * scale);

  // Speaker cabinet body
  ctx.fillStyle = '#1E2330';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14 * scale);
  ctx.fill();
  ctx.stroke();

  // Inner metallic trim
  ctx.fillStyle = '#2B3242';
  ctx.beginPath();
  ctx.roundRect(x + 12 * scale, y + 12 * scale, w - 24 * scale, h - 24 * scale, 8 * scale);
  ctx.fill();

  // Left & Right woofers pulsing on beat
  const drawWoofer = (wx: number, wy: number) => {
    const outerR = (38 + thump * 4.5) * scale;
    ctx.fillStyle = '#10131A';
    ctx.beginPath();
    ctx.arc(wx, wy, outerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#333C50';
    ctx.beginPath();
    ctx.arc(wx, wy, outerR * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F5A623';
    ctx.beginPath();
    ctx.arc(wx, wy, outerR * 0.25, 0, Math.PI * 2);
    ctx.fill();
  };

  drawWoofer(centerX - w * 0.28, y + h * 0.52);
  drawWoofer(centerX + w * 0.28, y + h * 0.52);

  // Center deck tape bar
  ctx.fillStyle = '#0E1015';
  ctx.beginPath();
  ctx.roundRect(centerX - 24 * scale, y + h * 0.34, 48 * scale, 30 * scale, 5 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#00C8E6';
  ctx.beginPath();
  ctx.roundRect(centerX - 16 * scale, y + h * 0.44, 32 * scale, 8 * scale, 2 * scale);
  ctx.fill();

  ctx.restore();
}

export function GameplayCanvas({
  session,
  options,
  opponentChar,
  playerChar,
  gfChar,
  customStage,
  allCharacters = [],
  onExit,
  onOpenOptions,
  onNextWeekSong,
  onScoreSaved,
}: GameplayCanvasProps) {
  const { song, difficulty, chart } = session;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const oppSparrowRef = useRef<CharacterAnimatorLike | null>(null);
  const playerSparrowRef = useRef<CharacterAnimatorLike | null>(null);
  const gfAnimRef = useRef<CharacterAnimatorLike | null>(null);
  const noteskinRef = useRef<LoadedNoteskin | null>(null);
  const noteSplashesRef = useRef<LoadedNoteskin | null>(null);
  const countdownImgsRef = useRef<Partial<Record<keyof typeof COUNTDOWN_IMAGES, HTMLImageElement>>>({});
  const ratingSpritesRef = useRef<LoadedRatingSprites | null>(null);
  const lastBeatIndexRef = useRef<number>(-1);

  const [phase, setPhase] = useState<PlayPhase>('LOADING');
  const [gameOverStage, setGameOverStage] = useState<'dies' | 'loop' | 'confirm'>('dies');
  const [pauseIndex, setPauseIndex] = useState(0);
  const [blueBalledCount, setBlueBalledCount] = useState(0);
  const [countdownStep, setCountdownStep] = useState<number>(-1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hudStats, setHudStats] = useState<GameplayStats>(createInitialStats());
  const [, setHudTimeMs] = useState(0);
  const [, setHudDurationMs] = useState(30000);
  const [fps, setFps] = useState(60);
  const [isNewBest, setIsNewBest] = useState(false);
  const [hudAlpha, setHudAlpha] = useState(1);
  const [activeOppCharState, setActiveOppCharState] = useState<RuntimeCharacterAsset | null>(opponentChar || null);
  const [activePlayerCharState, setActivePlayerCharState] = useState<RuntimeCharacterAsset | null>(playerChar || null);
  const [skippedToast, setSkippedToast] = useState<string | null>(() => {
    const skipped = song.skippedHxScripts;
    return skipped && skipped.length > 0
      ? `Skipped ${skipped.length} .hx script(s): ${skipped.slice(0, 2).join(', ')}${skipped.length > 2 ? '…' : ''} (port to JS createModScript(game)).`
      : null;
  });

  // Mutable high-frequency refs for 60fps loop
  const phaseRef = useRef<PlayPhase>('LOADING');
  const pauseIndexRef = useRef<number>(0);
  const gameOverStageRef = useRef<'dies' | 'loop' | 'confirm'>('dies');
  const gameOverTimerRef = useRef<number | null>(null);
  const optionsRef = useRef<EngineOptions>(options);
  const notesRef = useRef<RuntimeNote[]>([]);
  const statsRef = useRef<GameplayStats>(createInitialStats());
  const pressedRef = useRef<boolean[]>([false, false, false, false]);
  const playerHitFlashRef = useRef<number[]>([0, 0, 0, 0]);
  const oppHitFlashRef = useRef<number[]>([0, 0, 0, 0]);
  const activeSplashesRef = useRef<ActiveNoteSplash[]>([]);
  const popupsRef = useRef<JudgementPopup[]>([]);
  const playerAnimRef = useRef<CharacterAnimState>({ pose: 'idle', poseUntil: 0 });
  const oppAnimRef = useRef<CharacterAnimState>({ pose: 'idle', poseUntil: 0 });
  const countdownStartRef = useRef<number>(0);
  const lastCountdownStepRef = useRef<number>(-1);
  const countdownStepStartRef = useRef<number>(0);
  const songDurationRef = useRef<number>(30000);
  const lastFrameRef = useRef<number>(0);
  const fpsFramesRef = useRef<number>(0);
  const fpsLastUpdateRef = useRef<number>(0);
  const lastHudSyncRef = useRef<number>(0);

  // Event & camera timeline state
  const eventQueueRef = useRef<CodenameEvent[]>([]);
  const nextEventIdxRef = useRef<number>(0);
  const activeBpmRef = useRef<number>(song.meta.bpm || 120);
  const beatAccumRef = useRef<number>(0);
  const lastSongTimeForBeatRef = useRef<number>(0);
  const camTargetRef = useRef<{ x: number; y: number }>({
    x: customStage ? customStage.data.startCamPosX : 640,
    y: customStage ? customStage.data.startCamPosY : 360,
  });
  const camPosRef = useRef<{ x: number; y: number }>({
    x: customStage ? customStage.data.startCamPosX : 640,
    y: customStage ? customStage.data.startCamPosY : 360,
  });
  const baseZoomRef = useRef<number>(customStage ? Math.max(0.45, Math.min(1.6, customStage.data.zoom)) : 1.0);
  const camZoomRef = useRef<number>(baseZoomRef.current);
  const hudZoomRef = useRef<number>(1.0);
  const shakeRef = useRef<{ intensity: number; endAt: number }>({ intensity: 0, endAt: 0 });
  const noteOffsetsRef = useRef<[number, number][]>([
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ]);
  const modScriptHooksRef = useRef<ModScriptHooks | null>(null);
  const activeOppCharRef = useRef<RuntimeCharacterAsset | null>(opponentChar || null);
  const activePlayerCharRef = useRef<RuntimeCharacterAsset | null>(playerChar || null);
  const activeGfCharRef = useRef<RuntimeCharacterAsset | null>(gfChar || null);
  const allCharactersRef = useRef<RuntimeCharacterAsset[]>(allCharacters);
  allCharactersRef.current = allCharacters;

  optionsRef.current = options;
  phaseRef.current = phase;
  pauseIndexRef.current = pauseIndex;
  gameOverStageRef.current = gameOverStage;

  useEffect(() => {
    sharedAudioEngine.applyOptions(options);
  }, [options]);

  // Auto-hide skipped .hx toast after 7 seconds
  useEffect(() => {
    if (!skippedToast) return;
    const id = window.setTimeout(() => setSkippedToast(null), 7000);
    return () => window.clearTimeout(id);
  }, [skippedToast]);

  // Load stage artwork
  useEffect(() => {
    const img = new Image();
    img.src = song.stageBackgroundUrl;
    img.onload = () => {
      bgImgRef.current = img;
    };
  }, [song.stageBackgroundUrl]);

  // Initialize Sparrow / Animate Texture Atlas character animators
  useEffect(() => {
    activeOppCharRef.current = opponentChar || null;
    setActiveOppCharState(opponentChar || null);
    oppSparrowRef.current = createCharacterAnimator(opponentChar);
  }, [opponentChar]);

  useEffect(() => {
    activePlayerCharRef.current = playerChar || null;
    setActivePlayerCharState(playerChar || null);
    playerSparrowRef.current = createCharacterAnimator(playerChar);
  }, [playerChar]);

  useEffect(() => {
    activeGfCharRef.current = gfChar || null;
    gfAnimRef.current = createCharacterAnimator(gfChar);
  }, [gfChar]);

  // Sync stage camera defaults whenever customStage changes
  useEffect(() => {
    const defaultZoom = customStage ? Math.max(0.45, Math.min(1.6, customStage.data.zoom)) : 1.0;
    const cx = customStage ? customStage.data.startCamPosX : 640;
    const cy = customStage ? customStage.data.startCamPosY : 360;
    baseZoomRef.current = defaultZoom;
    camZoomRef.current = defaultZoom;
    camTargetRef.current = { x: cx, y: cy };
    camPosRef.current = { x: cx, y: cy };
  }, [customStage]);

  // Preload default Sparrow noteskin, note splashes, countdown graphics & rating/combo/number sprites
  useEffect(() => {
    let active = true;
    loadDefaultNoteskin().then((skin) => {
      if (active) noteskinRef.current = skin;
    });
    loadNoteSplashes().then((splashes) => {
      if (active) noteSplashesRef.current = splashes;
    });
    loadRatingSprites().then((sprites) => {
      if (active) ratingSpritesRef.current = sprites;
    });
    // Preload Boyfriend Dead Sparrow atlas so Game Over plays instantaneously
    loadSparrowBundle(BF_DEAD_ASSETS.imageUrl, BF_DEAD_ASSETS.xmlUrl);
    (Object.keys(COUNTDOWN_IMAGES) as (keyof typeof COUNTDOWN_IMAGES)[]).forEach((key) => {
      const img = new Image();
      img.onload = () => {
        if (active) countdownImgsRef.current[key] = img;
      };
      img.src = COUNTDOWN_IMAGES[key];
    });
    return () => {
      active = false;
      if (gameOverTimerRef.current !== null) {
        window.clearTimeout(gameOverTimerRef.current);
        gameOverTimerRef.current = null;
      }
    };
  }, []);

  const buildRuntimeNotes = useCallback((): RuntimeNote[] => {
    const runtime: RuntimeNote[] = [];
    let uid = 1;
    const playAsOpponent = optionsRef.current.opponentMode && song.meta.opponentModeAllowed !== false;

    chart.strumLines.forEach((sl, strumIndex) => {
      const isPlayerLane = playAsOpponent ? sl.type === 0 : sl.type === 1;
      for (const n of sl.notes) {
        runtime.push({
          uid: uid++,
          time: n.time,
          lane: ((n.id % 4) as LaneDirection),
          sLen: n.sLen || 0,
          isPlayer: isPlayerLane,
          strumIndex,
          hit: false,
          missed: false,
          holding: false,
          holdFinished: false,
          holdProgress: 0,
          type: n.type || 0,
        });
      }
    });

    runtime.sort((a, b) => a.time - b.time);
    return runtime;
  }, [chart, song.meta.opponentModeAllowed]);

  const startSongFlow = useCallback(async () => {
    if (gameOverTimerRef.current !== null) {
      window.clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }
    setLoadError(null);
    setPhase('LOADING');
    phaseRef.current = 'LOADING';
    setGameOverStage('dies');
    gameOverStageRef.current = 'dies';
    setIsNewBest(false);

    notesRef.current = buildRuntimeNotes();
    statsRef.current = createInitialStats();
    setHudStats(createInitialStats());
    activeSplashesRef.current = [];
    popupsRef.current = [];
    pressedRef.current = [false, false, false, false];
    playerHitFlashRef.current = [0, 0, 0, 0];
    oppHitFlashRef.current = [0, 0, 0, 0];
    playerAnimRef.current = { pose: 'idle', poseUntil: 0 };
    oppAnimRef.current = { pose: 'idle', poseUntil: 0 };
    lastCountdownStepRef.current = -1;
    setCountdownStep(-1);

    // Reset merged event queue, BPM, camera & modchart state
    eventQueueRef.current = mergeSongEvents(chart.events, song.events);
    nextEventIdxRef.current = 0;
    activeBpmRef.current = song.meta.bpm || 120;
    beatAccumRef.current = 0;
    lastSongTimeForBeatRef.current = 0;
    const defaultZoom = customStage ? Math.max(0.45, Math.min(1.6, customStage.data.zoom)) : 1.0;
    const startX = customStage ? customStage.data.startCamPosX : 640;
    const startY = customStage ? customStage.data.startCamPosY : 360;
    baseZoomRef.current = defaultZoom;
    camZoomRef.current = defaultZoom;
    hudZoomRef.current = 1.0;
    camTargetRef.current = { x: startX, y: startY };
    camPosRef.current = { x: startX, y: startY };
    shakeRef.current = { intensity: 0, endAt: 0 };
    noteOffsetsRef.current = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ];
    setHudAlpha(1);
    activeOppCharRef.current = opponentChar || null;
    activePlayerCharRef.current = playerChar || null;
    activeGfCharRef.current = gfChar || null;
    setActiveOppCharState(opponentChar || null);
    setActivePlayerCharState(playerChar || null);
    oppSparrowRef.current = createCharacterAnimator(opponentChar);
    playerSparrowRef.current = createCharacterAnimator(playerChar);
    gfAnimRef.current = createCharacterAnimator(gfChar);

    // Clean up previous modscript hooks & initialize optional JS createModScript(game)
    modScriptHooksRef.current?.onDestroy?.();
    modScriptHooksRef.current = null;
    if (song.scriptSource) {
      const compiled = compileModScript(song.scriptSource);
      if (compiled.factory) {
        const api: ModScriptGameApi = {
          songName: song.meta.displayName || song.meta.name,
          difficulty,
          getBpm: () => activeBpmRef.current,
          setBpm: (b) => {
            if (Number.isFinite(b) && b > 20 && b < 600) activeBpmRef.current = b;
          },
          getSongTime: () => sharedAudioEngine.getSongTimeMs(),
          getBaseZoom: () => baseZoomRef.current,
          setZoom: (z) => {
            if (Number.isFinite(z) && z > 0.2 && z < 3) {
              baseZoomRef.current = z;
              camZoomRef.current = z;
            }
          },
          addZoom: (gameBump = 0.04, hudBump = 0.025) => {
            camZoomRef.current += gameBump;
            hudZoomRef.current += hudBump;
          },
          shake: (intensity = 8, durationMs = 240) => {
            shakeRef.current = {
              intensity: Math.max(0, Math.min(40, intensity)),
              endAt: performance.now() + Math.max(50, Math.min(5000, durationMs)),
            };
          },
          setCameraTarget: (x, y) => {
            camTargetRef.current = { x, y };
          },
          focusCharacter: (slot) => {
            const s = String(slot).toLowerCase();
            if (s === '0' || s === 'dad' || s === 'opponent') {
              camTargetRef.current = {
                x: customStage ? customStage.data.startCamPosX - 150 : 480,
                y: customStage ? customStage.data.startCamPosY - 10 : 340,
              };
            } else if (s === '1' || s === 'bf' || s === 'boyfriend' || s === 'player') {
              camTargetRef.current = {
                x: customStage ? customStage.data.startCamPosX + 150 : 800,
                y: customStage ? customStage.data.startCamPosY + 10 : 380,
              };
            } else {
              camTargetRef.current = {
                x: customStage ? customStage.data.startCamPosX : 640,
                y: customStage ? customStage.data.startCamPosY : 360,
              };
            }
          },
          playAnim: (slot, animName, force = true) => {
            const s = String(slot).toLowerCase();
            if (s === '0' || s === 'dad' || s === 'opponent') {
              oppAnimRef.current = { pose: 'idle', poseUntil: performance.now() + 650 };
              oppSparrowRef.current?.playAnim(animName, force);
            } else if (s === '2' || s === 'gf' || s === 'girlfriend') {
              gfAnimRef.current?.playAnim(animName, force);
            } else {
              playerAnimRef.current = { pose: 'idle', poseUntil: performance.now() + 650 };
              playerSparrowRef.current?.playAnim(animName, force);
            }
          },
          setHudAlpha: (alpha) => setHudAlpha(Math.max(0, Math.min(1, alpha))),
          setNoteOffset: (lane, x, y) => {
            if (lane >= 0 && lane <= 3) noteOffsetsRef.current[lane] = [x, y];
          },
          log: (...args) => {
            console.info(`[ModScript:${song.meta.name}]`, ...args);
          },
        };
        try {
          const hooks = compiled.factory(api);
          if (hooks && typeof hooks === 'object') {
            modScriptHooksRef.current = hooks;
            hooks.onCreate?.();
          }
        } catch (err) {
          console.warn('[ModScript] Runtime error during createModScript:', err);
        }
      } else if (compiled.error) {
        setSkippedToast(`JS Modchart error: ${compiled.error}`);
      }
    }

    try {
      const loadStart = performance.now();
      const [loaded] = await Promise.all([
        sharedAudioEngine.loadSong(song, chart),
        loadDefaultNoteskin().then((skin) => {
          noteskinRef.current = skin;
        }),
        loadNoteSplashes().then((splashes) => {
          noteSplashesRef.current = splashes;
        }),
        loadRatingSprites().then((sprites) => {
          ratingSpritesRef.current = sprites;
        }),
      ]);
      // Brief minimum display so players see the funkay.png loading screen cleanly
      const elapsed = performance.now() - loadStart;
      if (elapsed < 550) {
        await new Promise((r) => window.setTimeout(r, 550 - elapsed));
      }
      songDurationRef.current = loaded.durationMs;
      setHudDurationMs(loaded.durationMs);
      countdownStartRef.current = performance.now();
      countdownStepStartRef.current = countdownStartRef.current;
      setCountdownStep(0);
      setPhase('COUNTDOWN');
      phaseRef.current = 'COUNTDOWN';
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to decode audio stems for this track.');
    }
  }, [buildRuntimeNotes, chart, customStage, difficulty, gfChar, opponentChar, playerChar, song]);

  useEffect(() => {
    startSongFlow();
    return () => {
      modScriptHooksRef.current?.onDestroy?.();
      modScriptHooksRef.current = null;
      sharedAudioEngine.stop();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [startSongFlow]);

  const spawnHitSplash = useCallback((x: number, y: number, lane: LaneDirection, type: JudgementType) => {
    if (type !== 'sick') return;
    const variant = Math.random() < 0.5 ? 1 : 2;
    const prefix = `note impact ${variant} ${LANE_SPLASH_COLORS[lane]}`;
    activeSplashesRef.current.push({
      x,
      y,
      prefix,
      spawnAt: performance.now(),
    });
    if (activeSplashesRef.current.length > 16) {
      activeSplashesRef.current.shift();
    }
  }, []);

  const getReceptorCoords = useCallback(
    (width: number, height: number, isPlayer: boolean, lane: LaneDirection) => {
      const opts = optionsRef.current;
      const arrowSize = Math.max(46, Math.min(72, width * 0.052));
      const spacing = arrowSize * 1.12;
      const totalLaneWidth = spacing * 4;

      let groupCenterX: number;
      if (opts.middlescroll) {
        groupCenterX = width / 2;
      } else {
        const oppCenter = width * 0.24;
        const playerCenter = width * 0.76;
        groupCenterX = isPlayer ? playerCenter : oppCenter;
      }

      const [offX, offY] = isPlayer ? noteOffsetsRef.current[lane] : [0, 0];
      const startX = groupCenterX - totalLaneWidth / 2 + spacing / 2;
      const x = startX + lane * spacing + offX;
      const y = (opts.downscroll ? height - Math.max(122, height * 0.19) : Math.max(96, height * 0.155)) + offY;

      return { x, y, arrowSize, spacing, groupCenterX, totalLaneWidth };
    },
    [],
  );

  const handleLanePress = useCallback(
    (lane: LaneDirection) => {
      if (phaseRef.current !== 'PLAYING') return;
      if (optionsRef.current.botplay) return;

      const songTime = sharedAudioEngine.getSongTimeMs() - optionsRef.current.audioOffsetMs;
      let bestNote: RuntimeNote | null = null;
      let bestDelta = Infinity;

      for (const n of notesRef.current) {
        if (!n.isPlayer || n.hit || n.missed || n.lane !== lane) continue;
        const absDelta = Math.abs(n.time - songTime);
        if (absDelta <= JUDGEMENT_WINDOWS.shit && absDelta < bestDelta) {
          bestDelta = absDelta;
          bestNote = n;
        }
      }

      const canvas = canvasRef.current;
      const w = canvas ? canvas.clientWidth : window.innerWidth;
      const h = canvas ? canvas.clientHeight : window.innerHeight;
      const { x, y } = getReceptorCoords(w, h, true, lane);

      if (bestNote) {
        const judgement = evaluateTiming(bestDelta) ?? 'shit';
        bestNote.hit = true;
        if (bestNote.sLen > 0) bestNote.holding = true;

        statsRef.current = applyJudgement(statsRef.current, judgement);
        sharedAudioEngine.setVocalMute(false);
        sharedAudioEngine.playHitsound();
        playerHitFlashRef.current[lane] = 1.0;
        playerAnimRef.current = { pose: lane, poseUntil: performance.now() + 420 };
        const dirAnim = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'][lane];
        playerSparrowRef.current?.playAnim(dirAnim, true);

        if (optionsRef.current.showJudgements) {
          popupsRef.current.push({
            kind: judgement,
            combo: statsRef.current.combo,
            spawnAt: performance.now(),
            seedX: (Math.random() - 0.5) * 18,
            seedVy: -155 - Math.random() * 35,
            comboVy: -135 - Math.random() * 30,
          });
          if (popupsRef.current.length > 8) {
            popupsRef.current.shift();
          }
        }

        if (judgement === 'sick') {
          spawnHitSplash(x, y, lane, judgement);
        }
        modScriptHooksRef.current?.onNoteHit?.(lane, judgement);
      } else if (!optionsRef.current.ghostTapping) {
        statsRef.current = applyGhostMiss(statsRef.current);
        sharedAudioEngine.setVocalMute(true);
        playerAnimRef.current = { pose: 'miss', poseUntil: performance.now() + 300 };
        const missAnim = ['singLEFTmiss', 'singDOWNmiss', 'singUPmiss', 'singRIGHTmiss'][lane];
        playerSparrowRef.current?.playAnim(missAnim, true);
        modScriptHooksRef.current?.onNoteMiss?.(lane);
      }
    },
    [getReceptorCoords, spawnHitSplash],
  );

  const togglePause = useCallback(() => {
    if (phaseRef.current === 'PLAYING') {
      sharedAudioEngine.pause();
      setPauseIndex(0);
      pauseIndexRef.current = 0;
      setPhase('PAUSED');
      phaseRef.current = 'PAUSED';
    } else if (phaseRef.current === 'PAUSED') {
      sharedAudioEngine.resume();
      setPhase('PLAYING');
      phaseRef.current = 'PLAYING';
      lastFrameRef.current = performance.now();
    }
  }, []);

  const triggerGameOverRetry = useCallback(() => {
    if (phaseRef.current !== 'GAME_OVER' || gameOverStageRef.current === 'confirm') return;
    if (gameOverTimerRef.current !== null) {
      window.clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }
    sharedAudioEngine.unlock();
    sharedAudioEngine.playMenuSfx('confirm');
    setGameOverStage('confirm');
    gameOverStageRef.current = 'confirm';
    gameOverTimerRef.current = window.setTimeout(() => {
      gameOverTimerRef.current = null;
      startSongFlow();
    }, 1150);
  }, [startSongFlow]);

  // Keyboard bindings
  useEffect(() => {
    const getLaneFromCode = (code: string): LaneDirection | null => {
      const kb = optionsRef.current.keyBinds;
      if (code === kb.left || code === 'KeyA') return 0;
      if (code === kb.down || code === 'KeyS') return 1;
      if (code === kb.up || code === 'KeyW') return 2;
      if (code === kb.right || code === 'KeyD') return 3;
      // Allow Arrow keys as secondary fallback unless remapped
      if (code === 'ArrowLeft') return 0;
      if (code === 'ArrowDown') return 1;
      if (code === 'ArrowUp') return 2;
      if (code === 'ArrowRight') return 3;
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current === 'GAME_OVER') {
        if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
          e.preventDefault();
          triggerGameOverRetry();
        } else if (e.code === 'Escape' || e.code === 'Backspace') {
          e.preventDefault();
          if (gameOverTimerRef.current !== null) {
            window.clearTimeout(gameOverTimerRef.current);
            gameOverTimerRef.current = null;
          }
          sharedAudioEngine.playMenuSfx('cancel');
          onExit(session.returnTo);
        } else if (e.code === optionsRef.current.keyBinds.restart && !e.repeat) {
          e.preventDefault();
          triggerGameOverRetry();
        }
        return;
      }

      if (phaseRef.current === 'PAUSED') {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          sharedAudioEngine.playMenuSfx('scroll');
          setPauseIndex((prev) => (prev - 1 + 5) % 5);
          return;
        }
        if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault();
          sharedAudioEngine.playMenuSfx('scroll');
          setPauseIndex((prev) => (prev + 1) % 5);
          return;
        }
        if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
          e.preventDefault();
          const idx = pauseIndexRef.current;
          sharedAudioEngine.playMenuSfx('confirm');
          if (idx === 0) togglePause();
          else if (idx === 1) startSongFlow();
          else if (idx === 2) onOpenOptions('controls');
          else if (idx === 3) onOpenOptions(null);
          else onExit(session.returnTo);
          return;
        }
      }

      if (e.code === optionsRef.current.keyBinds.pause || e.code === 'KeyP' || e.code === 'Escape') {
        if (phaseRef.current === 'PLAYING' || phaseRef.current === 'PAUSED') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (e.code === optionsRef.current.keyBinds.restart) {
        if (phaseRef.current === 'PLAYING' || phaseRef.current === 'PAUSED') {
          e.preventDefault();
          startSongFlow();
        }
        return;
      }

      const lane = getLaneFromCode(e.code);
      if (lane !== null && !e.repeat) {
        if (phaseRef.current === 'PLAYING') {
          e.preventDefault();
          if (!pressedRef.current[lane]) {
            pressedRef.current[lane] = true;
            handleLanePress(lane);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const lane = getLaneFromCode(e.code);
      if (lane !== null) {
        pressedRef.current[lane] = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleLanePress, onExit, onOpenOptions, session.returnTo, startSongFlow, togglePause, triggerGameOverRetry]);

  // Main 60fps Game Loop & Canvas Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bpm = song.meta.bpm || 120;
    const beatMs = (60 / bpm) * 1000;
    const scrollBasePxPerMs = 0.45; // classic FNF calibrated pixels/ms per 1.0 scrollSpeed

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - (lastFrameRef.current || now)) / 1000));
      const dtMs = dtSec * 1000;
      lastFrameRef.current = now;

      // FPS counter
      fpsFramesRef.current += 1;
      if (now - fpsLastUpdateRef.current >= 500) {
        setFps(Math.round((fpsFramesRef.current * 1000) / (now - fpsLastUpdateRef.current)));
        fpsFramesRef.current = 0;
        fpsLastUpdateRef.current = now;
      }

      // Sync crisp canvas DPI size
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const opts = optionsRef.current;
      const currentPhase = phaseRef.current;

      // Countdown sequencing (classic FNF: step 0 blank, step 1 READY, step 2 SET, step 3 GO)
      if (currentPhase === 'COUNTDOWN') {
        const elapsed = now - countdownStartRef.current;
        const stepDur = Math.max(420, Math.min(680, beatMs));
        const step = Math.floor(elapsed / stepDur);

        if (step !== lastCountdownStepRef.current) {
          lastCountdownStepRef.current = step;
          countdownStepStartRef.current = now;
          if (step === 0) {
            setCountdownStep(0);
            sharedAudioEngine.playMenuSfx('countdown');
          } else if (step === 1) {
            setCountdownStep(1);
            sharedAudioEngine.playMenuSfx('countdown');
          } else if (step === 2) {
            setCountdownStep(2);
            sharedAudioEngine.playMenuSfx('countdown');
          } else if (step === 3) {
            setCountdownStep(3);
            sharedAudioEngine.playMenuSfx('go');
          } else if (step >= 4) {
            setCountdownStep(-1);
            setPhase('PLAYING');
            phaseRef.current = 'PLAYING';
            sharedAudioEngine.startFrom(0);
          }
        }
      }

      const songTime =
        currentPhase === 'PLAYING' || currentPhase === 'PAUSED'
          ? sharedAudioEngine.getSongTimeMs() - opts.audioOffsetMs
          : 0;
      if (currentPhase === 'PLAYING') {
        const dtSongMs = Math.max(0, songTime - lastSongTimeForBeatRef.current);
        lastSongTimeForBeatRef.current = songTime;
        const currentBeatMs = (60 / Math.max(20, activeBpmRef.current)) * 1000;
        beatAccumRef.current += dtSongMs / currentBeatMs;
      }
      const beatPhase = currentPhase === 'PLAYING' ? beatAccumRef.current : now / beatMs;
      const beatPulse = Math.pow(Math.max(0, 1 - (beatPhase % 1) * 2.2), 2);
      const scrollSpeed = opts.overrideScrollSpeed ? opts.scrollSpeed : chart.scrollSpeed || 2.6;
      const pxPerMs = scrollSpeed * scrollBasePxPerMs;

      // Gameplay logic updates
      if (currentPhase === 'PLAYING') {
        // Execute sorted Codename Engine event queue synced to songTime
        const q = eventQueueRef.current;
        while (nextEventIdxRef.current < q.length && songTime >= q[nextEventIdxRef.current].time) {
          const ev = q[nextEventIdxRef.current++];
          const evName = ev.name.toLowerCase();
          const p = ev.params || [];

          if (evName === 'camera movement' || evName === 'cam move' || evName === 'camera target') {
            const rawTarget = String(p[0] ?? '0').toLowerCase();
            if (rawTarget === '0' || rawTarget === 'dad' || rawTarget === 'opponent') {
              camTargetRef.current = {
                x: customStage ? customStage.data.startCamPosX - 150 : 480,
                y: customStage ? customStage.data.startCamPosY - 10 : 340,
              };
            } else if (rawTarget === '1' || rawTarget === 'bf' || rawTarget === 'boyfriend' || rawTarget === 'player') {
              camTargetRef.current = {
                x: customStage ? customStage.data.startCamPosX + 150 : 800,
                y: customStage ? customStage.data.startCamPosY + 10 : 380,
              };
            } else {
              camTargetRef.current = {
                x: customStage ? customStage.data.startCamPosX : 640,
                y: customStage ? customStage.data.startCamPosY : 360,
              };
            }
          } else if (evName === 'add camera zoom' || evName === 'camera zoom' || evName === 'add zoom') {
            const bump = Number(p[0]);
            const amount = Number.isFinite(bump) ? bump : 0.045;
            const target = String(p[1] ?? '').toLowerCase();
            if (target === 'hud' || target === 'camhud') {
              hudZoomRef.current += amount;
            } else if (target === 'game' || target === 'camgame') {
              camZoomRef.current += amount;
            } else {
              camZoomRef.current += amount;
              hudZoomRef.current += amount * 0.55;
            }
          } else if (evName === 'bpm change' || evName === 'bpm change start') {
            const nextBpm = Number(p[0]);
            if (Number.isFinite(nextBpm) && nextBpm > 20 && nextBpm < 600) {
              activeBpmRef.current = nextBpm;
            }
          } else if (evName === 'screen shake' || evName === 'camera shake' || evName === 'shake') {
            const intensity = Number(p[0]);
            const durRaw = Number(p[1]);
            const durMs = Number.isFinite(durRaw) ? (durRaw <= 10 ? durRaw * 1000 : durRaw) : 260;
            shakeRef.current = {
              intensity: Number.isFinite(intensity) ? Math.max(0, Math.min(42, intensity)) : 10,
              endAt: now + Math.max(50, Math.min(5000, durMs)),
            };
          } else if (evName === 'play animation' || evName === 'play anim') {
            const target = String(p[0] ?? 'bf').toLowerCase();
            const animName = String(p[1] ?? 'hey');
            const force = p[2] !== false;
            if (target === '0' || target === 'dad' || target === 'opponent') {
              oppAnimRef.current = { pose: 'idle', poseUntil: now + 700 };
              oppSparrowRef.current?.playAnim(animName, force);
            } else if (target === '2' || target === 'gf' || target === 'girlfriend') {
              gfAnimRef.current?.playAnim(animName, force);
            } else {
              playerAnimRef.current = { pose: 'idle', poseUntil: now + 700 };
              playerSparrowRef.current?.playAnim(animName, force);
            }
          } else if (evName === 'change character' || evName === 'swap character') {
            const slot = String(p[0] ?? '0').toLowerCase();
            const nextName = String(p[1] ?? '');
            const found = matchCharacterAsset(nextName, allCharactersRef.current) as RuntimeCharacterAsset | undefined;
            if (found) {
              if (slot === '0' || slot === 'dad' || slot === 'opponent') {
                activeOppCharRef.current = found;
                setActiveOppCharState(found);
                oppSparrowRef.current = createCharacterAnimator(found);
              } else if (slot === '2' || slot === 'gf' || slot === 'girlfriend') {
                activeGfCharRef.current = found;
                gfAnimRef.current = createCharacterAnimator(found);
              } else {
                activePlayerCharRef.current = found;
                setActivePlayerCharState(found);
                playerSparrowRef.current = createCharacterAnimator(found);
              }
            }
          }

          try {
            modScriptHooksRef.current?.onEvent?.(ev);
          } catch (err) {
            console.warn('[ModScript] onEvent error:', err);
          }
        }

        try {
          modScriptHooksRef.current?.onUpdate?.(dtSec, songTime);
        } catch (err) {
          console.warn('[ModScript] onUpdate error:', err);
        }
        for (const n of notesRef.current) {
          // Opponent / Auto notes
          if (!n.isPlayer) {
            if (!n.hit && songTime >= n.time) {
              n.hit = true;
              oppHitFlashRef.current[n.lane] = 0.9;
              oppAnimRef.current = { pose: n.lane, poseUntil: now + Math.max(320, n.sLen) };
              const dirAnim = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'][n.lane];
              oppSparrowRef.current?.playAnim(dirAnim, true);
            }
          } else {
            // Botplay auto-hits player notes
            if (opts.botplay && !n.hit && songTime >= n.time) {
              n.hit = true;
              if (n.sLen > 0) n.holding = true;
              statsRef.current = applyJudgement(statsRef.current, 'sick');
              playerHitFlashRef.current[n.lane] = 1.0;
              playerAnimRef.current = { pose: n.lane, poseUntil: now + 380 };
              const dirAnim = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'][n.lane];
              playerSparrowRef.current?.playAnim(dirAnim, true);
              const pos = getReceptorCoords(cw, ch, true, n.lane);
              spawnHitSplash(pos.x, pos.y, n.lane, 'sick');
              if (opts.showJudgements) {
                popupsRef.current.push({
                  kind: 'sick',
                  combo: statsRef.current.combo,
                  spawnAt: now,
                  seedX: (Math.random() - 0.5) * 16,
                  seedVy: -155 - Math.random() * 30,
                  comboVy: -135 - Math.random() * 25,
                });
                if (popupsRef.current.length > 8) popupsRef.current.shift();
              }
            }

            // Hold-note progress
            if (n.holding && !n.holdFinished) {
              const isHeld = opts.botplay || pressedRef.current[n.lane];
              if (isHeld && songTime <= n.time + n.sLen) {
                n.holdProgress = Math.max(0, songTime - n.time);
                statsRef.current = applyHoldScore(statsRef.current, dtMs);
                playerHitFlashRef.current[n.lane] = Math.max(playerHitFlashRef.current[n.lane], 0.55);
                playerAnimRef.current = { pose: n.lane, poseUntil: now + 180 };
              } else if (songTime > n.time + n.sLen) {
                n.holding = false;
                n.holdFinished = true;
                n.holdProgress = n.sLen;
              } else {
                n.holding = false;
                n.holdFinished = true;
              }
            }

            // Miss detection
            if (!n.hit && !n.missed && songTime - n.time > JUDGEMENT_WINDOWS.shit) {
              n.missed = true;
              statsRef.current = applyJudgement(statsRef.current, 'miss');
              sharedAudioEngine.setVocalMute(true);
              playerAnimRef.current = { pose: 'miss', poseUntil: now + 340 };
              const missAnim = ['singLEFTmiss', 'singDOWNmiss', 'singUPmiss', 'singRIGHTmiss'][n.lane];
              playerSparrowRef.current?.playAnim(missAnim, true);
              if (opts.showJudgements) {
                popupsRef.current.push({
                  kind: 'miss',
                  combo: 0,
                  spawnAt: now,
                  seedX: 0,
                  seedVy: -110,
                  comboVy: 0,
                });
                if (popupsRef.current.length > 8) popupsRef.current.shift();
              }
            }
          }
        }

        // Check Game Over
        if (!opts.noFail && !opts.botplay && statsRef.current.health <= 0.001) {
          sharedAudioEngine.stop();
          setBlueBalledCount((c) => c + 1);
          setHudStats({ ...statsRef.current });
          setGameOverStage('dies');
          gameOverStageRef.current = 'dies';
          setPhase('GAME_OVER');
          phaseRef.current = 'GAME_OVER';
          if (gameOverTimerRef.current !== null) {
            window.clearTimeout(gameOverTimerRef.current);
          }
          // Transition from "BF dies" (58 frames @ 24fps ≈ 2417ms) into "BF Dead Loop"
          gameOverTimerRef.current = window.setTimeout(() => {
            if (phaseRef.current === 'GAME_OVER' && gameOverStageRef.current === 'dies') {
              setGameOverStage('loop');
              gameOverStageRef.current = 'loop';
            }
          }, 2420);
        }

        // Check Song Complete
        if (songTime >= songDurationRef.current) {
          sharedAudioEngine.stop();
          const final = { ...statsRef.current };
          setHudStats(final);
          if (!opts.botplay) {
            const saved = saveScoreIfBest(song.id, difficulty, {
              score: final.score,
              accuracy: final.accuracy,
              rank: final.rank,
              misses: final.misses,
              maxCombo: final.maxCombo,
            });
            setIsNewBest(saved.isNewBest);
            if (saved.isNewBest) onScoreSaved();
          }
          setPhase('RESULTS');
          phaseRef.current = 'RESULTS';
        }

        if (now - lastHudSyncRef.current > 65) {
          setHudStats({ ...statsRef.current });
          setHudTimeMs(Math.max(0, songTime));
          lastHudSyncRef.current = now;
        }
      }

      // Decay flashes
      for (let i = 0; i < 4; i++) {
        playerHitFlashRef.current[i] = Math.max(0, playerHitFlashRef.current[i] - dtSec * 4.8);
        oppHitFlashRef.current[i] = Math.max(0, oppHitFlashRef.current[i] - dtSec * 4.8);
      }

      // Smooth camera position, zoom recovery & screen shake
      const lerpAlpha = Math.min(1, dtSec * 4.5);
      camPosRef.current.x += (camTargetRef.current.x - camPosRef.current.x) * lerpAlpha;
      camPosRef.current.y += (camTargetRef.current.y - camPosRef.current.y) * lerpAlpha;
      camZoomRef.current += (baseZoomRef.current - camZoomRef.current) * Math.min(1, dtSec * 5.2);
      hudZoomRef.current += (1.0 - hudZoomRef.current) * Math.min(1, dtSec * 5.6);

      let shakeX = 0;
      let shakeY = 0;
      if (now < shakeRef.current.endAt && shakeRef.current.intensity > 0) {
        const remain = Math.min(1, (shakeRef.current.endAt - now) / 240);
        const amp = shakeRef.current.intensity * remain;
        shakeX = (Math.random() * 2 - 1) * amp;
        shakeY = (Math.random() * 2 - 1) * amp;
      }

      // ---------- DRAW STAGE ----------
      ctx.fillStyle = '#0E1015';
      ctx.fillRect(0, 0, cw, ch);

      // Subtle beat-synced camera zoom + smooth event camera pan + shake
      const zoomBoost = beatPulse * 0.024 * opts.beatZoomIntensity;
      const camZoomScale = camZoomRef.current / Math.max(0.45, baseZoomRef.current);
      const panBaseX = customStage ? customStage.data.startCamPosX : 640;
      const panBaseY = customStage ? customStage.data.startCamPosY : 360;
      const panOffsetX = (panBaseX - camPosRef.current.x) * 0.35;
      const panOffsetY = (panBaseY - camPosRef.current.y) * 0.25;

      ctx.save();
      ctx.translate(cw / 2 + shakeX, ch / 2 + shakeY);
      ctx.scale(camZoomScale + zoomBoost, camZoomScale + zoomBoost);
      ctx.translate(-cw / 2 + panOffsetX, -ch / 2 + panOffsetY);

      // Beat-triggered idle dance & frame advance
      const beatIndex = Math.floor(beatPhase);
      if (beatIndex !== lastBeatIndexRef.current) {
        lastBeatIndexRef.current = beatIndex;
        if (now >= oppAnimRef.current.poseUntil) oppSparrowRef.current?.dance();
        if (now >= playerAnimRef.current.poseUntil) playerSparrowRef.current?.dance();
        gfAnimRef.current?.dance();
        if (currentPhase === 'PLAYING') {
          try {
            modScriptHooksRef.current?.onBeat?.(beatIndex);
          } catch (err) {
            console.warn('[ModScript] onBeat error:', err);
          }
        }
      }
      oppSparrowRef.current?.update(dtSec);
      playerSparrowRef.current?.update(dtSec);
      gfAnimRef.current?.update(dtSec);

      // Background illustration OR custom parsed stage.xml layers
      if (customStage) {
        const stScale = (cw / 1280) * Math.min(1.35, baseZoomRef.current);
        ctx.save();
        ctx.translate(cw / 2, ch / 2);
        ctx.scale(stScale, stScale);
        ctx.translate(-camPosRef.current.x, -camPosRef.current.y);
        for (const el of customStage.data.elements) {
          ctx.save();
          ctx.globalAlpha = el.alpha;
          if (el.kind === 'solid' || el.kind === 'box') {
            ctx.fillStyle = el.color || '#1A1E29';
            ctx.fillRect(el.x, el.y, el.width ?? 240, el.height ?? 160);
          } else if (el.kind === 'sprite') {
            const key = (el.sprite || el.name || '').toLowerCase().replace(/\.(png|jpg|jpeg|webp)$/i, '');
            const img = customStage.spriteImages[key];
            if (img && img.complete && img.naturalWidth > 0) {
              ctx.imageSmoothingEnabled = el.antialiasing;
              ctx.translate(el.x, el.y);
              if (el.angle) ctx.rotate((el.angle * Math.PI) / 180);
              ctx.scale(el.flipX ? -el.scaleX : el.scaleX, el.flipY ? -el.scaleY : el.scaleY);
              ctx.drawImage(img, 0, 0);
            }
          }
          ctx.restore();
        }
        ctx.restore();
      } else {
        const bg = bgImgRef.current;
        if (bg) {
          const imgAspect = bg.width / bg.height;
          const viewAspect = cw / ch;
          let dw = cw;
          let dh = ch;
          let dx = 0;
          let dy = 0;
          if (imgAspect > viewAspect) {
            dw = ch * imgAspect;
            dx = (cw - dw) / 2;
          } else {
            dh = cw / imgAspect;
            dy = (ch - dh) / 2;
          }
          ctx.drawImage(bg, dx, dy, dw, dh);
        } else {
          const grad = ctx.createLinearGradient(0, 0, 0, ch);
          grad.addColorStop(0, '#161A26');
          grad.addColorStop(1, '#0E1015');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, cw, ch);
        }
      }

      // Measured contrast scrim so arrows & performers pop cleanly
      const scrim = ctx.createLinearGradient(0, 0, 0, ch);
      scrim.addColorStop(0, 'rgba(10, 12, 18, 0.52)');
      scrim.addColorStop(0.55, 'rgba(10, 12, 18, 0.22)');
      scrim.addColorStop(1, 'rgba(10, 12, 18, 0.68)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, cw, ch);

      // Stage floor characters (use real Sparrow / Animate Atlas animators when assigned!)
      const stageFloorY = ch * 0.84;
      const charScale = Math.max(0.62, Math.min(1.08, Math.min(cw / 1280, ch / 760)));
      const maxCharRefH = Math.max(
        oppSparrowRef.current?.getReferenceHeight() ?? 0,
        playerSparrowRef.current?.getReferenceHeight() ?? 0,
        gfAnimRef.current?.getReferenceHeight() ?? 0,
      );
      // Preserve canonical FNF height ratios between Dad (~767px), GF (~668px), and BF (~412px)
      const fnfUnitScale = maxCharRefH > 320 ? Math.min(0.62, 430 / maxCharRefH) : 0.92;

      const curGfChar = activeGfCharRef.current;
      const curOppChar = activeOppCharRef.current;
      const curPlayerChar = activePlayerCharRef.current;

      if (gfAnimRef.current && curGfChar) {
        const gfScale = curGfChar.data.scale * charScale * fnfUnitScale * 0.94;
        gfAnimRef.current.draw(ctx, cw * 0.5, stageFloorY - 24 * charScale, {
          flipX: curGfChar.data.flipX,
          scale: gfScale,
          antialiasing: curGfChar.data.antialiasing,
        });
      } else {
        drawBoombox(ctx, cw * 0.5, stageFloorY - 12 * charScale, charScale * 0.9, beatPhase);
      }

      if (oppSparrowRef.current && curOppChar) {
        const oppRef = oppSparrowRef.current.getReferenceHeight();
        const oppFit = oppRef > 320 ? fnfUnitScale : 0.92;
        oppSparrowRef.current.draw(ctx, cw * 0.25, stageFloorY, {
          flipX: curOppChar.data.flipX,
          scale: curOppChar.data.scale * charScale * oppFit,
          antialiasing: curOppChar.data.antialiasing,
        });
      } else {
        drawPerformer(
          ctx,
          cw * 0.25,
          stageFloorY,
          charScale,
          false,
          beatPhase,
          oppAnimRef.current,
          now,
          song.accentColor || '#F5A623',
        );
      }

      if (playerSparrowRef.current && curPlayerChar) {
        const plyRef = playerSparrowRef.current.getReferenceHeight();
        const plyFit = plyRef > 320 ? fnfUnitScale : 0.92;
        playerSparrowRef.current.draw(ctx, cw * 0.75, stageFloorY, {
          flipX: !curPlayerChar.data.flipX,
          scale: curPlayerChar.data.scale * charScale * plyFit,
          antialiasing: curPlayerChar.data.antialiasing,
        });
      } else {
        drawPerformer(ctx, cw * 0.75, stageFloorY, charScale, true, beatPhase, playerAnimRef.current, now, '#00C8E6');
      }

      ctx.restore();

      // Apply subtle HUD zoom bump from Add Camera Zoom events
      ctx.save();
      if (Math.abs(hudZoomRef.current - 1) > 0.001) {
        ctx.translate(cw / 2, ch / 2);
        ctx.scale(hudZoomRef.current, hudZoomRef.current);
        ctx.translate(-cw / 2, -ch / 2);
      }

      // ---------- DRAW LANE UNDERLAYS ----------
      if (opts.laneUnderlayOpacity > 0) {
        const drawUnderlay = (isPlayer: boolean) => {
          if (opts.middlescroll && !isPlayer) return;
          const info = getReceptorCoords(cw, ch, isPlayer, 0);
          const pad = 16;
          ctx.fillStyle = `rgba(10, 12, 18, ${opts.laneUnderlayOpacity})`;
          ctx.fillRect(info.groupCenterX - info.totalLaneWidth / 2 - pad, 0, info.totalLaneWidth + pad * 2, ch);
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1;
          ctx.strokeRect(info.groupCenterX - info.totalLaneWidth / 2 - pad, 0, info.totalLaneWidth + pad * 2, ch);
        };
        drawUnderlay(false);
        drawUnderlay(true);
      }

      // ---------- DRAW RECEPTORS (Sparrow default.png + default.xml) ----------
      const noteskin = noteskinRef.current;
      const drawStrumSet = (isPlayer: boolean) => {
        if (opts.middlescroll && !isPlayer) return;
        for (let lane = 0; lane < 4; lane++) {
          const l = lane as LaneDirection;
          const { x, y, arrowSize } = getReceptorCoords(cw, ch, isPlayer, l);
          const pressed = isPlayer && !opts.botplay && pressedRef.current[l];
          const flash = isPlayer ? playerHitFlashRef.current[l] : oppHitFlashRef.current[l];
          if (noteskin && noteskin.image.complete && noteskin.image.naturalWidth > 0) {
            const noteScale = arrowSize / 154;
            if (flash > 0.05) {
              const confirmFrames = noteskin.atlas.animationsByPrefix[NOTE_CONFIRM_PREFIX[l]];
              const idx =
                confirmFrames && confirmFrames.length > 0
                  ? Math.min(confirmFrames.length - 1, Math.floor((1 - flash) * confirmFrames.length))
                  : 0;
              const cf = confirmFrames?.[idx] || findNoteFrame(noteskin, NOTE_RECEPTOR_NAMES[l]);
              if (cf) {
                drawSparrowFrameCentered(ctx, noteskin.image, cf, x, y, noteScale, 1);
                continue;
              }
            } else if (pressed) {
              const pressFrames = noteskin.atlas.animationsByPrefix[NOTE_PRESS_PREFIX[l]];
              const pf = pressFrames?.[0] || findNoteFrame(noteskin, NOTE_RECEPTOR_NAMES[l]);
              if (pf) {
                drawSparrowFrameCentered(ctx, noteskin.image, pf, x, y, noteScale, 1);
                continue;
              }
            } else {
              const rf = findNoteFrame(noteskin, NOTE_RECEPTOR_NAMES[l]);
              if (rf) {
                drawSparrowFrameCentered(ctx, noteskin.image, rf, x, y, noteScale, 0.96);
                continue;
              }
            }
          }
          drawArrowReceptor(ctx, x, y, arrowSize, l, pressed, flash);
        }
      };
      drawStrumSet(false);
      drawStrumSet(true);

      // ---------- DRAW NOTES & SUSTAIN TAILS ----------
      const dirSign = opts.downscroll ? -1 : 1;
      for (const n of notesRef.current) {
        if (opts.middlescroll && !n.isPlayer) continue;
        if (n.hit && (n.sLen <= 0 || n.holdFinished)) continue;

        const { x, y: receptorY, arrowSize } = getReceptorCoords(cw, ch, n.isPlayer, n.lane);
        const diffMs = n.time - songTime;
        const headY = receptorY + diffMs * pxPerMs * dirSign;
        const tailEndY = receptorY + (diffMs + n.sLen) * pxPerMs * dirSign;

        // Cull offscreen notes
        const minY = Math.min(headY, tailEndY);
        const maxY = Math.max(headY, tailEndY);
        if (maxY < -100 || minY > ch + 100) continue;

        const alpha = n.missed ? 0.35 : n.isPlayer ? 1 : 0.88;
        const noteScale = arrowSize / 154;

        // Draw sustain hold tail using Sparrow hold pieces + end cap
        if (n.sLen > 0) {
          const sustainStartY = n.holding ? receptorY : headY;
          const totalDist = Math.abs(tailEndY - sustainStartY);
          if (totalDist > 2) {
            const piece = noteskin ? findNoteFrame(noteskin, NOTE_HOLD_PIECE_NAMES[n.lane]) : null;
            const endCap = noteskin ? findNoteFrame(noteskin, NOTE_HOLD_END_NAMES[n.lane]) : null;
            if (noteskin && piece && endCap && noteskin.image.complete && noteskin.image.naturalWidth > 0) {
              const tailW = piece.width * noteScale;
              const capH = endCap.height * noteScale;
              const bodyH = Math.max(0, totalDist - capH * 0.85);
              ctx.save();
              ctx.globalAlpha = alpha * (n.holding ? 0.92 : 0.72);
              const bodyTopY = opts.downscroll ? tailEndY + capH * 0.85 : sustainStartY;
              if (bodyH > 1) {
                ctx.drawImage(
                  noteskin.image,
                  piece.x,
                  piece.y,
                  piece.width,
                  piece.height,
                  x - tailW / 2,
                  bodyTopY,
                  tailW,
                  bodyH,
                );
              }
              const capDrawY = opts.downscroll ? tailEndY : tailEndY - capH * 0.85;
              ctx.save();
              if (opts.downscroll) {
                ctx.translate(x, capDrawY + capH / 2);
                ctx.scale(1, -1);
                ctx.drawImage(
                  noteskin.image,
                  endCap.x,
                  endCap.y,
                  endCap.width,
                  endCap.height,
                  -tailW / 2,
                  -capH / 2,
                  tailW,
                  capH,
                );
              } else {
                ctx.drawImage(
                  noteskin.image,
                  endCap.x,
                  endCap.y,
                  endCap.width,
                  endCap.height,
                  x - tailW / 2,
                  capDrawY,
                  tailW,
                  capH,
                );
              }
              ctx.restore();
              ctx.restore();
            } else {
              const tailW = arrowSize * 0.36;
              const topY = Math.min(sustainStartY, tailEndY);
              ctx.save();
              ctx.globalAlpha = alpha * (n.holding ? 0.92 : 0.72);
              ctx.fillStyle = LANE_COLORS[n.lane].main;
              ctx.strokeStyle = '#0B0D12';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.roundRect(x - tailW / 2, topY, tailW, totalDist, tailW / 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        // Draw note head using Sparrow arrow texture
        if (!n.hit) {
          const headFrame = noteskin ? findNoteFrame(noteskin, NOTE_HEAD_NAMES[n.lane]) : null;
          if (noteskin && headFrame && noteskin.image.complete && noteskin.image.naturalWidth > 0) {
            drawSparrowFrameCentered(ctx, noteskin.image, headFrame, x, headY, noteScale, alpha);
          } else {
            drawArrowNote(ctx, x, headY, arrowSize, n.lane, alpha);
          }
        }
      }

      // ---------- DRAW SPARROW NOTE SPLASHES (on SICK hits) ----------
      const splashAtlas = noteSplashesRef.current;
      if (activeSplashesRef.current.length > 0 && splashAtlas && splashAtlas.image.complete && splashAtlas.image.naturalWidth > 0) {
        const splashFps = 24;
        const arrowSize = Math.max(46, Math.min(72, cw * 0.052));
        const splashScale = (arrowSize / 115) * 1.15;
        activeSplashesRef.current = activeSplashesRef.current.filter((s) => {
          const frames = splashAtlas.atlas.animationsByPrefix[s.prefix];
          if (!frames || frames.length === 0) return false;
          const idx = Math.floor(((now - s.spawnAt) / 1000) * splashFps);
          if (idx >= frames.length) return false;
          const frame = frames[Math.max(0, idx)];
          const fade = idx >= frames.length - 1 ? 0.65 : 0.92;
          drawSparrowFrameCentered(ctx, splashAtlas.image, frame, s.x, s.y, splashScale, fade);
          return true;
        });
      }

      // ---------- DRAW READY / SET / GO COUNTDOWN IMAGES ----------
      if (currentPhase === 'COUNTDOWN') {
        const step = lastCountdownStepRef.current;
        const imgKey: keyof typeof COUNTDOWN_IMAGES | null =
          step === 1 ? 'ready' : step === 2 ? 'set' : step === 3 ? 'go' : null;
        if (imgKey) {
          const img = countdownImgsRef.current[imgKey];
          if (img && img.complete && img.naturalWidth > 0) {
            const stepDur = Math.max(420, Math.min(680, beatMs));
            const stepProgress = Math.min(1, Math.max(0, (now - countdownStepStartRef.current) / stepDur));
            // Classic FNF pop-in & smooth fade-out across the beat
            const alpha = Math.pow(1 - stepProgress, 1.3);
            const popScale = 1 + (1 - Math.min(1, stepProgress * 3.5)) * 0.14;
            const fitScale = Math.min(1, (cw * 0.56) / img.naturalWidth, (ch * 0.34) / img.naturalHeight);
            const dw = img.naturalWidth * fitScale * popScale;
            const dh = img.naturalHeight * fitScale * popScale;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.drawImage(img, cw / 2 - dw / 2, ch / 2 - dh / 2, dw, dh);
            ctx.restore();
          }
        }
      }

      // ---------- DRAW JUDGEMENT & COMBO SPRITES ----------
      if (opts.showJudgements && popupsRef.current.length > 0) {
        const ratingSprites = ratingSpritesRef.current;
        const maxAgeSec = 0.85;
        popupsRef.current = popupsRef.current.filter((p) => (now - p.spawnAt) / 1000 < maxAgeSec);

        for (const p of popupsRef.current) {
          const t = (now - p.spawnAt) / 1000;
          const fade = t > 0.45 ? Math.max(0, 1 - (t - 0.45) / (maxAgeSec - 0.45)) : 1;
          const baseX = cw * 0.48 + p.seedX;
          const baseY = ch * 0.41;
          const ratingY = baseY + p.seedVy * t + 0.5 * 550 * t * t;
          const scalePop = t < 0.06 ? 1 + (0.06 - t) * 2.2 : 1;

          ctx.save();
          ctx.globalAlpha = fade;

          if (p.kind !== 'miss' && ratingSprites) {
            const ratingImg = ratingSprites.ratings[p.kind];
            if (ratingImg && ratingImg.complete && ratingImg.naturalWidth > 0) {
              const rScale = 0.58 * Math.min(1.15, Math.max(0.75, cw / 1280)) * scalePop;
              const rw = ratingImg.naturalWidth * rScale;
              const rh = ratingImg.naturalHeight * rScale;
              ctx.drawImage(ratingImg, baseX - rw / 2, ratingY - rh / 2, rw, rh);

              // Classic FNF COMBO word + 3-digit zero-padded number sprites (sized from actual PNG dimensions)
              if (p.combo >= 1) {
                const uiScale = Math.min(1.15, Math.max(0.75, cw / 1280));
                const numY = baseY + 66 * uiScale + p.comboVy * t + 0.5 * 430 * t * t;
                const nScale = 0.38 * uiScale;
                const digitSpacing = 39 * uiScale;
                const digits = String(p.combo).padStart(3, '0');
                const comboRightShift = (digits.length - 3) * (digitSpacing * 0.5);
                const comboLeftEdge = baseX - 130 * uiScale - comboRightShift;

                for (let i = 0; i < digits.length; i++) {
                  const d = parseInt(digits[i], 10);
                  const dImg = ratingSprites.numbers[d];
                  if (dImg && dImg.complete && dImg.naturalWidth > 0) {
                    const dw = dImg.naturalWidth * nScale;
                    const dh = dImg.naturalHeight * nScale;
                    const cx = comboLeftEdge + i * digitSpacing + digitSpacing / 2;
                    ctx.drawImage(dImg, cx - dw / 2, numY - dh / 2, dw, dh);
                  }
                }

                const cScale = 0.38 * uiScale;
                const comboImg = ratingSprites.ratings.combo;
                if (comboImg && comboImg.complete && comboImg.naturalWidth > 0) {
                  const cwImg = comboImg.naturalWidth * cScale;
                  const chImg = comboImg.naturalHeight * cScale;
                  const comboCx = baseX + 68 * uiScale + comboRightShift;
                  ctx.drawImage(comboImg, comboCx - cwImg / 2, numY - chImg / 2 - 2 * uiScale, cwImg, chImg);
                }
              }
              ctx.restore();
              continue;
            }
          }

          // Fallback text (always used for MISS)
          ctx.translate(baseX, ratingY);
          ctx.scale(scalePop, scalePop);
          ctx.textAlign = 'center';
          ctx.font = 'italic 800 44px "Barlow Condensed", sans-serif';
          ctx.lineWidth = 6;
          ctx.strokeStyle = '#0B0D12';
          const label = JUDGEMENT_CONFIG[p.kind].label;
          ctx.strokeText(label, 0, 0);
          ctx.fillStyle = JUDGEMENT_CONFIG[p.kind].color;
          ctx.fillText(label, 0, 0);
          ctx.restore();
        }
      }

      ctx.restore();
      rafRef.current = requestAnimationFrame(tick);
    };

    lastFrameRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [chart.scrollSpeed, customStage, difficulty, getReceptorCoords, gfChar, onScoreSaved, opponentChar, playerChar, song, spawnHitSplash]);

  const healthPct = Math.max(0, Math.min(100, (hudStats.health / 2) * 100));

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#0E1015] select-none">
      {/* Main 60fps Rhythm Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Authentic Top-Left Codename Engine Debug Readout */}
      {options.showFps && <CodenameCornerHud fps={fps} />}

      {/* Discreet Top-Right Pause / Restart Controls */}
      <div className="pointer-events-auto fixed right-3 top-2.5 z-20 flex items-center gap-1.5 opacity-60 hover:opacity-100 transition-opacity">
        <button
          onClick={togglePause}
          aria-label="Pause"
          className="flex h-8 w-8 items-center justify-center rounded bg-black/45 text-white border border-white/15 hover:bg-black/75 transition-colors cursor-pointer"
        >
          <Pause className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={startSongFlow}
          aria-label="Restart Track"
          className="flex h-8 w-8 items-center justify-center rounded bg-black/45 text-white border border-white/15 hover:bg-black/75 transition-colors cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Discreet skipped .hx HScript toast notice */}
      {skippedToast && (
        <div className="fixed bottom-4 right-4 z-30 max-w-sm rounded-lg border border-amber-500/40 bg-black/82 px-3.5 py-2.5 text-xs text-amber-200 backdrop-blur-sm shadow-lg">
          {skippedToast}
        </div>
      )}

      {/* Codename Engine Health Bar & Accuracy/Misses/Score Telemetry
          (Top when Downscroll is enabled; Bottom in Upscroll) */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-20 flex flex-col items-center px-6 transition-opacity duration-150 ${
          options.downscroll ? 'top-6' : 'bottom-4'
        }`}
        style={{ opacity: hudAlpha }}
      >
        <div className="flex w-full max-w-[601px] flex-col items-center">
          {/* Telemetry row sits directly ABOVE the health bar in downscroll, BELOW in upscroll */}
          {options.downscroll && (
            <div className="mb-1.5 flex flex-wrap items-center justify-center gap-x-6 gap-y-0.5 fnf-mono-hud text-[13px] font-bold">
              <span>
                Accuracy:{' '}
                {hudStats.totalNotesHitOrMissed === 0
                  ? '-% - [N/A]'
                  : `${Math.round(hudStats.accuracy)}% - [${hudStats.rank}${hudStats.isFC ? ' FC' : ''}]`}
              </span>
              <span>Misses: {hudStats.misses}</span>
              <span>Score: {hudStats.score}</span>
            </div>
          )}

          <div className="relative isolate w-full aspect-[601/19]">
            {/* Character-colored fill layer (dynamically reflects active Opponent & Player colors) */}
            <div className="absolute inset-x-[4px] inset-y-[3px] flex overflow-hidden rounded-[2px] bg-[#1A1E29]">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${100 - healthPct}%`,
                  backgroundColor: activeOppCharState?.data.color || opponentChar?.data.color || song.accentColor || '#AF66CE',
                }}
              />
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${healthPct}%`,
                  backgroundColor: activePlayerCharState?.data.color || playerChar?.data.color || '#31B0D1',
                }}
              />
            </div>
            {/* Authentic FNF healthBar.png border multiplied cleanly over the dynamic character colors */}
            <img
              src={HEALTH_BAR_IMG_URL}
              alt="Health bar"
              className="pointer-events-none absolute inset-0 h-full w-full mix-blend-multiply select-none"
            />
          </div>

          {!options.downscroll && (
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-6 gap-y-0.5 fnf-mono-hud text-[13px] font-bold">
              <span>
                Accuracy:{' '}
                {hudStats.totalNotesHitOrMissed === 0
                  ? '-% - [N/A]'
                  : `${Math.round(hudStats.accuracy)}% - [${hudStats.rank}${hudStats.isFC ? ' FC' : ''}]`}
              </span>
              <span>Misses: {hudStats.misses}</span>
              <span>Score: {hudStats.score}</span>
            </div>
          )}
        </div>
      </div>

      {/* Touch Lane Buttons for mobile / pointer play */}
      <div className="pointer-events-auto fixed inset-x-0 bottom-3 z-20 flex md:hidden items-center justify-center gap-3">
        {([0, 1, 2, 3] as LaneDirection[]).map((lane) => (
          <button
            key={lane}
            onPointerDown={() => {
              pressedRef.current[lane] = true;
              handleLanePress(lane);
            }}
            onPointerUp={() => {
              pressedRef.current[lane] = false;
            }}
            onPointerLeave={() => {
              pressedRef.current[lane] = false;
            }}
            className="flex h-14 w-16 items-center justify-center rounded-lg border-2 font-mono text-sm font-bold text-white active:scale-95 transition-transform"
            style={{
              borderColor: LANE_COLORS[lane].main,
              backgroundColor: `${LANE_COLORS[lane].dark}CC`,
            }}
          >
            {formatKeyCode(
              lane === 0
                ? options.keyBinds.left
                : lane === 1
                  ? options.keyBinds.down
                  : lane === 2
                    ? options.keyBinds.up
                    : options.keyBinds.right,
            )}
          </button>
        ))}
      </div>

      {/* Screen-reader / accessible countdown announcement (visual rendered on canvas) */}
      {phase === 'COUNTDOWN' && countdownStep > 0 && countdownStep <= 3 && (
        <span className="sr-only" aria-live="polite">
          {countdownStep === 1 ? 'Ready' : countdownStep === 2 ? 'Set' : 'Go'}
        </span>
      )}

      {/* Loading / Audio Error Overlay (funkay.png) */}
      {phase === 'LOADING' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#CAFF4D]">
          <img
            src={LOADING_FUNKAY_URL}
            alt="Loading..."
            className="h-full w-full object-contain select-none"
          />
          {loadError ? (
            <div className="fixed bottom-8 left-1/2 -translate-x-1/2 w-[90%] max-w-md rounded-xl border border-red-500/40 bg-[#1A1E29]/95 p-5 text-center shadow-2xl">
              <h2 className="font-display text-2xl font-bold text-red-400 uppercase">Audio Load Failed</h2>
              <p className="mt-1.5 text-sm text-slate-200">{loadError}</p>
              <button
                onClick={() => onExit(session.returnTo)}
                className="mt-4 rounded-lg bg-[#F5A623] px-5 py-2 text-sm font-bold text-[#0E1015] hover:bg-[#FFB740]"
              >
                Back
              </button>
            </div>
          ) : (
            <div className="fixed bottom-5 right-6 flex items-center gap-2 rounded-md bg-black/75 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-sm">
              <Volume2 className="h-3.5 w-3.5 text-[#CAFF4D]" />
              <span>
                {song.source === 'builtin'
                  ? 'Synthesizing track audio...'
                  : 'Decoding mod audio stems...'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Authentic Codename Engine Translucent Pause Overlay — NO box card! */}
      {phase === 'PAUSED' && (
        <div className="fixed inset-0 z-40 overflow-hidden bg-black/62 select-none">
          {/* Top-right Song Info */}
          <div className="fixed right-6 top-5 z-50 text-right font-mono text-[clamp(1.1rem,2vw,1.65rem)] font-bold leading-snug text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]">
            <div>{song.meta.displayName || song.meta.name}</div>
            <div className="uppercase">{difficulty}</div>
            <div>Blue balled: {blueBalledCount}</div>
          </div>

          {/* Left-aligned Bold Outlined Pause Options */}
          <div className="flex h-full flex-col items-start justify-center gap-5 sm:gap-7 px-8 sm:px-14">
            {[
              { label: 'RESUME', action: togglePause },
              { label: 'RESTART SONG', action: startSongFlow },
              { label: 'CHANGE CONTROLS', action: () => onOpenOptions('controls') },
              { label: 'CHANGE OPTIONS', action: () => onOpenOptions(null) },
              {
                label: session.returnTo === 'EDITORS' ? 'BACK TO EDITOR' : 'EXIT TO MENU',
                action: () => onExit(session.returnTo),
              },
            ].map((item, idx) => {
              const isSelected = idx === pauseIndex;
              return (
                <button
                  key={item.label}
                  type="button"
                  onMouseEnter={() => {
                    if (idx !== pauseIndex) {
                      sharedAudioEngine.playMenuSfx('scroll');
                      setPauseIndex(idx);
                    }
                  }}
                  onClick={() => {
                    sharedAudioEngine.playMenuSfx('confirm');
                    item.action();
                  }}
                  style={{
                    transform: isSelected ? 'translateX(28px)' : 'translateX(0)',
                  }}
                  className={`cursor-pointer bg-transparent border-0 uppercase leading-none text-left transition-transform duration-100 ${
                    isSelected
                      ? 'fnf-alphabet text-[clamp(2.35rem,4.9vw,3.9rem)]'
                      : 'fnf-alphabet-dim hover:opacity-80 text-[clamp(2.1rem,4.3vw,3.45rem)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Game Over Overlay — Animated Boyfriend Dead (BF dies -> BF Dead Loop -> BF Dead confirm) */}
      {phase === 'GAME_OVER' && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black px-6">
          <div className="flex flex-col items-center justify-center">
            <SparrowSpriteCanvas
              imageUrl={BF_DEAD_ASSETS.imageUrl}
              xmlUrl={BF_DEAD_ASSETS.xmlUrl}
              prefix={
                gameOverStage === 'confirm'
                  ? BF_DEAD_ASSETS.confirmPrefix
                  : gameOverStage === 'loop'
                    ? BF_DEAD_ASSETS.loopPrefix
                    : BF_DEAD_ASSETS.diesPrefix
              }
              fps={24}
              loop={gameOverStage === 'loop'}
              restartKey={gameOverStage}
              height={320}
              align="bottom-center"
              padRatio={0.05}
              ariaLabel="Boyfriend Game Over"
              className="max-w-[85vw] h-auto"
            />
          </div>

          <div className="mt-4 flex flex-col items-center gap-3 text-center">
            <p className="text-sm font-medium tracking-wide text-slate-300">
              {gameOverStage === 'confirm'
                ? 'Retrying...'
                : 'Press Enter or Space to Retry · Esc to Exit'}
            </p>
            <div className="flex justify-center gap-5 font-mono-tabular text-xs text-slate-400">
              <span>Score: {formatScore(hudStats.score)}</span>
              <span aria-hidden="true">·</span>
              <span>Max Combo: {hudStats.maxCombo}</span>
              <span aria-hidden="true">·</span>
              <span>Misses: {hudStats.misses}</span>
            </div>
            <div className="mt-2 flex items-center justify-center gap-3">
              <button
                disabled={gameOverStage === 'confirm'}
                onClick={triggerGameOverRetry}
                className="flex items-center gap-2 rounded-lg bg-[#F5A623] px-6 py-2.5 text-sm font-bold uppercase tracking-wide text-[#0E1015] hover:bg-[#FFB740] disabled:opacity-60 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                {gameOverStage === 'confirm' ? 'Retrying...' : 'Retry'}
              </button>
              <button
                onClick={() => {
                  if (gameOverTimerRef.current !== null) {
                    window.clearTimeout(gameOverTimerRef.current);
                    gameOverTimerRef.current = null;
                  }
                  onExit(session.returnTo);
                }}
                className="rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/15 transition-colors"
              >
                Back to Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Results Summary Modal */}
      {phase === 'RESULTS' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/82 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-xl border border-white/10 bg-[#161A24] p-8">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs text-slate-400">
                  Track Complete · <span className="capitalize">{difficulty}</span>
                  {isNewBest && !options.botplay ? ' · New Personal Best' : ''}
                </p>
                <h2 className="mt-1 font-display italic text-5xl font-extrabold uppercase tracking-tight text-white">
                  {song.meta.displayName || song.meta.name}
                </h2>
              </div>
              <div className="text-right">
                <div className="font-display italic text-6xl font-extrabold leading-none text-[#F5A623]">
                  {hudStats.rank}
                </div>
                <div className="mt-1 font-mono-tabular text-xs text-slate-400">
                  {hudStats.accuracy.toFixed(2)}%
                </div>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6 font-mono-tabular">
              <div>
                <div className="text-xs text-slate-400">Final Score</div>
                <div className="text-xl font-bold text-white">{formatScore(hudStats.score)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Max Combo</div>
                <div className="text-xl font-bold text-white">{hudStats.maxCombo}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Sick</div>
                <div className="text-xl font-bold text-[#00E5FF]">{hudStats.sick}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Good</div>
                <div className="text-xl font-bold text-[#12E25A]">{hudStats.good}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Bad / Shit</div>
                <div className="text-xl font-bold text-[#F5A623]">{hudStats.bad} / {hudStats.shit}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Misses</div>
                <div className="text-xl font-bold text-[#F9393F]">{hudStats.misses}</div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-end gap-3">
              <button
                onClick={startSongFlow}
                className="flex items-center gap-2 rounded-lg bg-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/15"
              >
                <RotateCcw className="h-4 w-4" />
                Play Again
              </button>
              {onNextWeekSong ? (
                <button
                  onClick={onNextWeekSong}
                  className="flex items-center gap-2 rounded-lg bg-[#F5A623] px-6 py-2.5 text-sm font-semibold text-[#0E1015] hover:bg-[#FFB740]"
                >
                  Next Track
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  onClick={() => onExit(session.returnTo)}
                  className="rounded-lg bg-[#F5A623] px-6 py-2.5 text-sm font-semibold text-[#0E1015] hover:bg-[#FFB740]"
                >
                  {session.returnTo === 'EDITORS' ? 'Back to Editor' : 'Back to Menu'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
