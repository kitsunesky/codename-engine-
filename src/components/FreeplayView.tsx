import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Search, Trash2 } from 'lucide-react';
import type { EngineOptions, SongEntry } from '../types/codename';
import { MENU_BG_BLUE_URL } from '../data/gameAssets';
import { makeScoreKey, type ScoreMap } from '../engine/storage';
import { sharedAudioEngine } from '../engine/audioEngine';
import { CodenameCornerHud } from './CodenameCornerHud';

interface FreeplayViewProps {
  songs: SongEntry[];
  scores: ScoreMap;
  options: EngineOptions;
  onToggleOpponentMode: () => void;
  onPlaySong: (song: SongEntry, difficulty: string) => void;
  onDeleteMod: (songId: string) => void;
  onBack: () => void;
}

export function FreeplayView({
  songs,
  scores,
  options,
  onToggleOpponentMode,
  onPlaySong,
  onDeleteMod,
  onBack,
}: FreeplayViewProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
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

  const safeIdx = filtered.length === 0 ? 0 : Math.min(selectedIndex, filtered.length - 1);
  const activeSong = filtered[safeIdx];
  const availableDiffs = useMemo(
    () => (activeSong ? Object.keys(activeSong.charts) : []),
    [activeSong],
  );
  const effectiveDiff = availableDiffs.includes(selectedDiff)
    ? selectedDiff
    : availableDiffs.includes('normal')
      ? 'normal'
      : availableDiffs.includes('hard')
        ? 'hard'
        : availableDiffs[0] || 'hard';

  const bestScore = activeSong ? scores[makeScoreKey(activeSong.id, effectiveDiff)] : undefined;

  const cycleSong = useCallback(
    (dir: number) => {
      if (filtered.length <= 1) return;
      sharedAudioEngine.playMenuSfx('scroll');
      setSelectedIndex((prev) => (prev + dir + filtered.length) % filtered.length);
    },
    [filtered.length],
  );

  const cycleDiff = useCallback(
    (dir: number) => {
      if (availableDiffs.length <= 1) return;
      sharedAudioEngine.playMenuSfx('scroll');
      const idx = Math.max(0, availableDiffs.indexOf(effectiveDiff));
      setSelectedDiff(availableDiffs[(idx + dir + availableDiffs.length) % availableDiffs.length]);
    },
    [availableDiffs, effectiveDiff],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showSearch && document.activeElement?.tagName === 'INPUT') {
        if (e.code === 'Escape') {
          e.preventDefault();
          setShowSearch(false);
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('cancel');
        onBack();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        cycleSong(-1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        cycleSong(1);
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        cycleDiff(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        cycleDiff(1);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('scroll');
        onToggleOpponentMode();
      } else if (e.code === 'Enter' || e.code === 'Space') {
        if (activeSong) {
          e.preventDefault();
          sharedAudioEngine.playMenuSfx('confirm');
          onPlaySong(activeSong, effectiveDiff);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSong, cycleDiff, cycleSong, effectiveDiff, onBack, onPlaySong, onToggleOpponentMode, showSearch]);

  const bgTint = activeSong?.accentColor || '#8A63D2';

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#1D1533] select-none">
      {/* Full-bleed blue/tinted sketchy menu background */}
      <img
        src={MENU_BG_BLUE_URL}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-center select-none"
      />
      <div
        className="pointer-events-none absolute inset-0 transition-colors duration-300"
        style={{
          backgroundColor: bgTint,
          mixBlendMode: 'multiply',
          opacity: 0.55,
        }}
      />
      <div className="pointer-events-none absolute inset-0 bg-[#1B1230]/22" />

      <CodenameCornerHud />

      {/* Top-right Translucent Dark Codename Score Box */}
      <aside className="fixed right-0 top-0 z-20 min-w-[270px] sm:min-w-[330px] bg-black/58 px-5 py-3 text-center backdrop-blur-[1px]">
        <div className="font-mono text-[clamp(1.05rem,1.9vw,1.45rem)] font-bold tracking-wide text-white leading-tight">
          PERSONAL BEST: {bestScore?.score || 0}
        </div>

        <div className="mt-1.5 flex items-center justify-center gap-3 font-mono text-sm sm:text-base font-bold text-white uppercase tracking-wider">
          <button
            type="button"
            onClick={() => cycleDiff(-1)}
            disabled={availableDiffs.length <= 1}
            className="cursor-pointer bg-transparent border-0 px-1 text-white/90 hover:text-[#FFE066] disabled:opacity-30"
          >
            &lt;
          </button>
          <span className="min-w-[92px] text-center">{effectiveDiff.toUpperCase()}</span>
          <button
            type="button"
            onClick={() => cycleDiff(1)}
            disabled={availableDiffs.length <= 1}
            className="cursor-pointer bg-transparent border-0 px-1 text-white/90 hover:text-[#FFE066] disabled:opacity-30"
          >
            &gt;
          </button>
        </div>

        <div className="mt-1.5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              sharedAudioEngine.playMenuSfx('scroll');
              onToggleOpponentMode();
            }}
            className="cursor-pointer bg-transparent border-0 font-mono text-xs font-bold tracking-wider text-white/90 hover:text-[#FFE066] transition-colors"
          >
            [TAB] {options.opponentMode ? 'Opponent' : 'Solo'}
          </button>
          {activeSong?.source === 'mod' && (
            <button
              type="button"
              onClick={() => onDeleteMod(activeSong.id)}
              aria-label="Delete imported mod"
              className="ml-2 inline-flex items-center rounded p-1 text-red-400 hover:bg-red-500/20 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </aside>

      {/* Left-aligned Diagonal Vertical Bold Outlined Song List */}
      <div className="relative z-10 flex h-full w-full flex-col justify-center overflow-hidden px-6 sm:px-14">
        {filtered.length === 0 ? (
          <div className="fnf-alphabet text-4xl">No matching tracks</div>
        ) : (
          <div className="flex flex-col items-start gap-2 sm:gap-3">
            {filtered.map((song, idx) => {
              const distance = idx - safeIdx;
              if (Math.abs(distance) > 5) return null;
              const isSelected = idx === safeIdx;
              const offsetX = distance * 26 + (isSelected ? 48 : 16);
              return (
                <button
                  key={song.id}
                  type="button"
                  onMouseEnter={() => {
                    if (idx !== safeIdx) {
                      sharedAudioEngine.playMenuSfx('scroll');
                      setSelectedIndex(idx);
                    }
                  }}
                  onClick={() => {
                    if (isSelected) {
                      sharedAudioEngine.playMenuSfx('confirm');
                      onPlaySong(song, effectiveDiff);
                    } else {
                      sharedAudioEngine.playMenuSfx('scroll');
                      setSelectedIndex(idx);
                    }
                  }}
                  style={{
                    transform: `translateX(${offsetX}px)`,
                  }}
                  className={`cursor-pointer bg-transparent border-0 text-left uppercase leading-none transition-transform duration-150 ${
                    isSelected
                      ? 'fnf-alphabet text-[clamp(2.4rem,5.2vw,4.35rem)]'
                      : 'fnf-alphabet-dim hover:opacity-80 text-[clamp(2rem,4.4vw,3.7rem)]'
                  }`}
                >
                  {song.meta.displayName || song.meta.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Discreet Bottom-left Back & Search Controls */}
      <div className="fixed bottom-3 left-3 z-20 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            sharedAudioEngine.playMenuSfx('cancel');
            onBack();
          }}
          className="inline-flex items-center gap-1.5 fnf-mono-hud text-xs font-bold hover:text-[#FFE066] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          [ESC] Back
        </button>

        {showSearch ? (
          <div className="flex items-center gap-1.5 rounded bg-black/75 px-2.5 py-1 border border-white/25">
            <Search className="h-3.5 w-3.5 text-white/70" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              placeholder="Filter tracks..."
              className="w-36 bg-transparent font-mono text-xs text-white placeholder:text-white/40"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            className="inline-flex items-center gap-1 fnf-mono-hud text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            Search
          </button>
        )}
      </div>

      {/* Bottom-right Tiny Track Metadata */}
      {activeSong && (
        <div className="fixed bottom-3 right-4 z-20 text-right fnf-mono-hud text-xs opacity-85">
          {activeSong.meta.artist || 'Codename Session'} · {activeSong.meta.bpm} BPM
        </div>
      )}
    </div>
  );
}
