import type { GameplayStats, JudgementType } from '../types/codename';

/** Judgement timing windows in milliseconds (abs diff from target note time) */
export const JUDGEMENT_WINDOWS = {
  sick: 45,
  good: 90,
  bad: 135,
  shit: 165,
} as const;

export const JUDGEMENT_CONFIG: Record<
  JudgementType,
  { label: string; score: number; weight: number; healthDelta: number; color: string }
> = {
  sick: { label: 'SICK!', score: 350, weight: 1.0, healthDelta: 0.042, color: '#00E5FF' },
  good: { label: 'GOOD', score: 200, weight: 0.78, healthDelta: 0.024, color: '#12E25A' },
  bad: { label: 'BAD', score: 100, weight: 0.45, healthDelta: 0.004, color: '#F5A623' },
  shit: { label: 'SHIT', score: 50, weight: 0.15, healthDelta: -0.025, color: '#E879F9' },
  miss: { label: 'MISS', score: -10, weight: 0, healthDelta: -0.085, color: '#F9393F' },
};

export function evaluateTiming(absDeltaMs: number): JudgementType | null {
  if (absDeltaMs <= JUDGEMENT_WINDOWS.sick) return 'sick';
  if (absDeltaMs <= JUDGEMENT_WINDOWS.good) return 'good';
  if (absDeltaMs <= JUDGEMENT_WINDOWS.bad) return 'bad';
  if (absDeltaMs <= JUDGEMENT_WINDOWS.shit) return 'shit';
  return null;
}

export function createInitialStats(): GameplayStats {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    misses: 0,
    sick: 0,
    good: 0,
    bad: 0,
    shit: 0,
    health: 1.0,
    accuracy: 100,
    rank: 'S+',
    totalNotesHitOrMissed: 0,
    totalScoreWeight: 0,
    isFC: true,
  };
}

export function calculateRank(accuracy: number, misses: number, totalNotes: number): string {
  if (totalNotes === 0) return '-';
  if (misses === 0 && accuracy >= 99) return 'S+';
  if (accuracy >= 95) return 'S';
  if (accuracy >= 88) return 'A';
  if (accuracy >= 80) return 'B';
  if (accuracy >= 70) return 'C';
  if (accuracy >= 60) return 'D';
  return 'F';
}

export function applyJudgement(stats: GameplayStats, type: JudgementType): GameplayStats {
  const cfg = JUDGEMENT_CONFIG[type];
  const next: GameplayStats = { ...stats };

  next.score = Math.max(0, next.score + cfg.score);
  next.health = Math.max(0, Math.min(2, next.health + cfg.healthDelta));
  next.totalNotesHitOrMissed += 1;
  next.totalScoreWeight += cfg.weight;

  if (type === 'miss') {
    next.misses += 1;
    next.combo = 0;
    next.isFC = false;
  } else {
    next[type] += 1;
    if (type === 'shit') {
      next.combo = 0;
      next.isFC = false;
    } else {
      next.combo += 1;
      if (next.combo > next.maxCombo) next.maxCombo = next.combo;
    }
  }

  next.accuracy =
    next.totalNotesHitOrMissed > 0
      ? (next.totalScoreWeight / next.totalNotesHitOrMissed) * 100
      : 100;
  next.rank = calculateRank(next.accuracy, next.misses, next.totalNotesHitOrMissed);

  return next;
}

export function applyGhostMiss(stats: GameplayStats): GameplayStats {
  const next = { ...stats };
  next.score = Math.max(0, next.score - 10);
  next.health = Math.max(0, next.health - 0.04);
  return next;
}

export function applyHoldScore(stats: GameplayStats, dtMs: number): GameplayStats {
  const next = { ...stats };
  // Gentle score & health sustain reward during held notes
  const scoreGain = (dtMs / 1000) * 150;
  next.score += scoreGain;
  next.health = Math.min(2, next.health + (dtMs / 1000) * 0.06);
  return next;
}

export function formatScore(score: number): string {
  return Math.round(score).toLocaleString('en-US');
}

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
