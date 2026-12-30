import type { CodenameEvent, JudgementType, LaneDirection } from '../types/codename';

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * Parses either Codename Engine `{ events: [...] }` JSON or a raw array `[...]`
 * into normalized `{ time, name, params }` event records sorted by time.
 */
export function parseEventsJson(raw: unknown): CodenameEvent[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.events)) {
      list = obj.events;
    }
  }
  return normalizeAndSortEvents(list);
}

export function normalizeAndSortEvents(rawEvents: unknown[] | undefined): CodenameEvent[] {
  if (!Array.isArray(rawEvents)) return [];
  const normalized: CodenameEvent[] = [];
  for (const item of rawEvents) {
    if (!item || typeof item !== 'object') continue;
    const ev = item as Record<string, unknown>;
    const time = Number(ev.time);
    const name = typeof ev.name === 'string' ? ev.name.trim() : '';
    if (!Number.isFinite(time) || !name) continue;
    const params = Array.isArray(ev.params) ? ev.params : ev.params !== undefined ? [ev.params] : [];
    normalized.push({
      time: Math.max(0, time),
      name,
      params,
    });
  }
  normalized.sort((a, b) => a.time - b.time);
  return normalized;
}

/**
 * Merges chart-embedded events and standalone `events.json` events into one
 * de-duplicated, time-sorted queue.
 */
export function mergeSongEvents(
  chartEvents?: CodenameEvent[],
  extraEvents?: CodenameEvent[],
): CodenameEvent[] {
  const combined = [
    ...normalizeAndSortEvents(chartEvents),
    ...normalizeAndSortEvents(extraEvents),
  ];
  const seen = new Set<string>();
  const deduped: CodenameEvent[] = [];
  for (const ev of combined) {
    const sig = `${Math.round(ev.time)}|${ev.name.toLowerCase()}|${JSON.stringify(ev.params)}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    deduped.push(ev);
  }
  deduped.sort((a, b) => a.time - b.time);
  return deduped;
}

export interface MatchableCharacter {
  id: string;
  name: string;
  data: { name: string };
}

export interface MatchableStage {
  id: string;
  name: string;
  data: { name: string };
}

/** Common Codename/FNF shorthand aliases mapped onto built-in or imported names */
const CHAR_ALIASES: Record<string, string[]> = {
  bf: ['boyfriend', 'bf', 'testbf'],
  boyfriend: ['boyfriend', 'bf', 'testbf'],
  dad: ['daddydearest', 'dad', 'testdad'],
  daddydearest: ['daddydearest', 'dad', 'testdad'],
  gf: ['girlfriend', 'gf', 'testgf'],
  girlfriend: ['girlfriend', 'gf', 'testgf'],
};

export function matchCharacterAsset(
  requested: string | undefined,
  candidates: MatchableCharacter[],
): MatchableCharacter | undefined {
  if (!requested || candidates.length === 0) return undefined;
  const reqNorm = normalizeKey(requested);
  if (!reqNorm) return undefined;

  const exact = candidates.find(
    (c) => normalizeKey(c.name) === reqNorm || normalizeKey(c.data.name) === reqNorm || normalizeKey(c.id) === reqNorm,
  );
  if (exact) return exact;

  const aliases = CHAR_ALIASES[reqNorm];
  if (aliases) {
    for (const alias of aliases) {
      const aliased = candidates.find(
        (c) => normalizeKey(c.name) === alias || normalizeKey(c.data.name) === alias || normalizeKey(c.id) === alias,
      );
      if (aliased) return aliased;
    }
  }

  return candidates.find(
    (c) =>
      normalizeKey(c.name).includes(reqNorm) ||
      reqNorm.includes(normalizeKey(c.name)) ||
      normalizeKey(c.data.name).includes(reqNorm),
  );
}

export function matchStageAsset(
  requested: string | undefined,
  candidates: MatchableStage[],
): MatchableStage | undefined {
  if (!requested || candidates.length === 0) return undefined;
  const reqNorm = normalizeKey(requested);
  if (!reqNorm) return undefined;

  return (
    candidates.find(
      (s) =>
        normalizeKey(s.name) === reqNorm ||
        normalizeKey(s.data.name) === reqNorm ||
        normalizeKey(s.id) === reqNorm,
    ) ||
    candidates.find(
      (s) => normalizeKey(s.name).includes(reqNorm) || reqNorm.includes(normalizeKey(s.name)),
    )
  );
}

// ---------- Safe JS Modchart Script Hook Bridge ----------

export type ModScriptCharacterSlot = 'dad' | 'bf' | 'gf' | 'opponent' | 'player';

export interface ModScriptGameApi {
  songName: string;
  difficulty: string;
  getBpm: () => number;
  setBpm: (bpm: number) => void;
  getSongTime: () => number;
  getBaseZoom: () => number;
  setZoom: (zoom: number) => void;
  addZoom: (gameBump?: number, hudBump?: number) => void;
  shake: (intensity?: number, durationMs?: number) => void;
  setCameraTarget: (x: number, y: number) => void;
  focusCharacter: (slot: ModScriptCharacterSlot | 0 | 1 | 2) => void;
  playAnim: (slot: ModScriptCharacterSlot | 0 | 1 | 2, animName: string, force?: boolean) => void;
  setHudAlpha: (alpha: number) => void;
  setNoteOffset: (lane: LaneDirection, x: number, y: number) => void;
  log: (...args: unknown[]) => void;
}

export interface ModScriptHooks {
  onCreate?: () => void;
  onBeat?: (beat: number) => void;
  onEvent?: (event: CodenameEvent) => void;
  onUpdate?: (dtSec: number, songTimeMs: number) => void;
  onNoteHit?: (lane: LaneDirection, judgement: JudgementType) => void;
  onNoteMiss?: (lane: LaneDirection) => void;
  onDestroy?: () => void;
}

export type CreateModScriptFn = (game: ModScriptGameApi) => ModScriptHooks | void;

/**
 * Compiles an optional JS modchart script that defines or returns `createModScript(game)`.
 * Uses a scoped Function wrapper with global shadow parameters so scripts interact
 * strictly through the provided `game` API.
 */
export function compileModScript(source: string): {
  factory: CreateModScriptFn | null;
  error?: string;
} {
  if (!source || !source.trim()) {
    return { factory: null };
  }

  try {
    const runner = new Function(
      'game',
      'Math',
      'console',
      'window',
      'document',
      'fetch',
      'localStorage',
      'indexedDB',
      `"use strict";
       ${source}
       if (typeof createModScript === 'function') {
         return createModScript(game);
       }
       if (typeof exports === 'object' && exports && typeof exports.createModScript === 'function') {
         return exports.createModScript(game);
       }
       return null;`,
    );

    const factory: CreateModScriptFn = (game) => {
      const safeConsole = {
        log: (...args: unknown[]) => game.log(...args),
        warn: (...args: unknown[]) => game.log('[warn]', ...args),
        error: (...args: unknown[]) => game.log('[error]', ...args),
      };
      return runner(game, Math, safeConsole, undefined, undefined, undefined, undefined, undefined) as ModScriptHooks | void;
    };

    return { factory };
  } catch (err) {
    return {
      factory: null,
      error: err instanceof Error ? err.message : 'Failed to compile JS modchart script.',
    };
  }
}
