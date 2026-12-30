import { useMemo, useState } from 'react';
import { Play, Search, Trash2 } from 'lucide-react';
import type { EngineOptions, SongEntry } from '../types/codename';
import { countChartNotes } from '../data/demoTrack';
import { formatScore } from '../engine/rhythmCore';
import { makeScoreKey, type ScoreMap } from '../engine/storage';
import { sharedAudioEngine } from '../engine/audioEngine';

interface FreeplayViewProps {
  songs: SongEntry[];
  scores: ScoreMap;
  options: EngineOptions;
  onToggleOpponentMode: () => void;
  onPlaySong: (song: SongEntry, difficulty: string) => void;
  onDeleteMod: (songId: string) => void;
}

export function FreeplayView({
  songs,
  scores,
  options,
  onToggleOpponentMode,
  onPlaySong,
  onDeleteMod,
}: FreeplayViewProps) {
  const [query, setQuery] = useState('');
  const [selectedSongId, setSelectedSongId] = useState<string>(songs[0]?.id || '');
  const [selectedDiff, setSelectedDiff] = useState<string>('normal');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return songs;
    return songs.filter((s) => {
      const title = (s.meta.displayName || s.meta.name).toLowerCase();
      const artist = (s.meta.artist || '').toLowerCase();
      return title.includes(q) || artist.includes(q) || s.source.includes(q);
    });
  }, [query, songs]);

  const activeSong = filtered.find((s) => s.id === selectedSongId) || filtered[0] || songs[0];
  const availableDiffs = activeSong ? Object.keys(activeSong.charts) : [];
  const effectiveDiff = availableDiffs.includes(selectedDiff)
    ? selectedDiff
    : availableDiffs.includes('hard')
      ? 'hard'
      : availableDiffs[0] || 'hard';

  const activeChart = activeSong?.charts[effectiveDiff];
  const noteCounts = activeChart ? countChartNotes(activeChart) : { total: 0, player: 0, opponent: 0, sustains: 0 };
  const bestScore = activeSong ? scores[makeScoreKey(activeSong.id, effectiveDiff)] : undefined;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display italic text-5xl font-extrabold uppercase tracking-tight text-white">
            Freeplay
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Browse built-in demo tracks and imported Codename Engine charts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tracks..."
              className="w-56 rounded-lg border border-white/10 bg-[#161A24] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-[#F5A623]"
            />
          </div>

          <button
            onClick={() => {
              sharedAudioEngine.playMenuSfx('scroll');
              onToggleOpponentMode();
            }}
            className={`rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
              options.opponentMode
                ? 'border-[#F5A623] bg-[#F5A623]/15 text-[#F5A623]'
                : 'border-white/10 bg-[#161A24] text-slate-300 hover:text-white'
            }`}
          >
            Opponent Mode: {options.opponentMode ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Song List */}
        <div className="lg:col-span-7 flex flex-col gap-2">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#161A24] p-8 text-center text-sm text-slate-400">
              No tracks match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((song) => {
              const isSelected = activeSong?.id === song.id;
              const bestForSong = scores[makeScoreKey(song.id, effectiveDiff)];
              return (
                <button
                  key={song.id}
                  onClick={() => {
                    sharedAudioEngine.playMenuSfx('scroll');
                    setSelectedSongId(song.id);
                  }}
                  className={`flex w-full items-center justify-between gap-4 rounded-xl border p-4 text-left transition-all ${
                    isSelected
                      ? 'border-[#F5A623] bg-[#1D2230]'
                      : 'border-white/8 bg-[#151822] hover:border-white/20 hover:bg-[#1A1E2A]'
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[#0E1015]">
                      <img
                        src={song.coverArtUrl}
                        alt={song.meta.displayName || song.meta.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display italic text-2xl font-bold uppercase tracking-tight text-white truncate">
                        {song.meta.displayName || song.meta.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400 truncate">
                        <span>{song.source === 'builtin' ? 'Built-in Demo' : 'Imported Mod'}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className="font-mono-tabular">{song.meta.bpm} BPM</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>{Object.keys(song.charts).join(', ')}</span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono-tabular">
                    {bestForSong ? (
                      <>
                        <div className="text-sm font-bold text-[#F5A623]">{bestForSong.rank}</div>
                        <div className="text-xs text-slate-400">{formatScore(bestForSong.score)}</div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-500">Unplayed</div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Selected Song Detail Panel */}
        {activeSong && (
          <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#161A24] overflow-hidden">
            <div className="relative h-44 w-full bg-[#0E1015]">
              <img
                src={activeSong.stageBackgroundUrl}
                alt={activeSong.meta.displayName || activeSong.meta.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#161A24] via-[#161A24]/30 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 px-6 pb-3">
                <h2 className="font-display italic text-4xl font-extrabold uppercase leading-none text-white">
                  {activeSong.meta.displayName || activeSong.meta.name}
                </h2>
                <p className="mt-1 text-xs text-slate-300">
                  {activeSong.meta.artist || 'Codename Session'} · {activeSong.meta.bpm} BPM
                </p>
              </div>
            </div>

            <div className="p-6">
              {activeSong.description && (
                <p className="text-sm text-slate-300 leading-relaxed mb-5">
                  {activeSong.description}
                </p>
              )}

              {/* Difficulty Switcher */}
              <div className="mb-5">
                <p className="text-xs text-slate-400 mb-2">Chart Difficulty</p>
                <div className="flex flex-wrap gap-1.5 rounded-lg bg-[#0E1015] p-1">
                  {availableDiffs.map((diff) => {
                    const active = diff === effectiveDiff;
                    return (
                      <button
                        key={diff}
                        onClick={() => {
                          sharedAudioEngine.playMenuSfx('scroll');
                          setSelectedDiff(diff);
                        }}
                        className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
                          active ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {diff}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Chart Stats */}
              <div className="grid grid-cols-3 gap-4 border-y border-white/8 py-4 font-mono-tabular">
                <div>
                  <div className="text-xs text-slate-400">Player Notes</div>
                  <div className="text-lg font-bold text-white">{noteCounts.player}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Sustains</div>
                  <div className="text-lg font-bold text-white">{noteCounts.sustains}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Scroll Speed</div>
                  <div className="text-lg font-bold text-white">
                    {(options.overrideScrollSpeed ? options.scrollSpeed : activeChart?.scrollSpeed || 2.6).toFixed(2)}x
                  </div>
                </div>
              </div>

              {/* Personal Best */}
              <div className="mt-4 flex items-center justify-between text-xs">
                <span className="text-slate-400">Personal Best ({effectiveDiff})</span>
                {bestScore ? (
                  <span className="font-mono-tabular font-semibold text-white">
                    {formatScore(bestScore.score)} · {bestScore.accuracy.toFixed(1)}% · {bestScore.rank}
                  </span>
                ) : (
                  <span className="text-slate-500">No score saved yet</span>
                )}
              </div>

              <div className="mt-6 flex items-center gap-3">
                <button
                  onClick={() => {
                    sharedAudioEngine.playMenuSfx('confirm');
                    onPlaySong(activeSong, effectiveDiff);
                  }}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#F5A623] px-5 py-3 text-sm font-bold uppercase tracking-wide text-[#0E1015] hover:bg-[#FFB740] transition-colors"
                >
                  <Play className="h-4 w-4" />
                  Play Track
                </button>
                {activeSong.source === 'mod' && (
                  <button
                    onClick={() => onDeleteMod(activeSong.id)}
                    aria-label="Delete imported mod"
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
