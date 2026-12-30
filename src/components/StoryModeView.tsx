import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { SongEntry } from '../types/codename';
import type { RuntimeWeekAsset } from '../types/codenameXml';
import { STORY_CHAR_ASSETS, loadSparrowBundle } from '../data/gameAssets';
import { makeScoreKey, type ScoreMap } from '../engine/storage';
import { sharedAudioEngine } from '../engine/audioEngine';
import { CodenameCornerHud } from './CodenameCornerHud';
import { SparrowSpriteCanvas } from './SparrowSpriteCanvas';

interface StoryModeViewProps {
  songs: SongEntry[];
  xmlWeeks: RuntimeWeekAsset[];
  scores: ScoreMap;
  onPlayWeek: (weekSongs: SongEntry[], difficulty: string) => void;
  onBack: () => void;
}

interface WeekGroup {
  id: string;
  label: string;
  opponentHeader: string;
  songs: SongEntry[];
  difficulties: string[];
  missingSongs?: string[];
}

function getDifficultyColor(diff: string): string {
  const lower = diff.toLowerCase();
  if (lower === 'easy') return '#12E25A';
  if (lower === 'normal') return '#FACC15';
  if (lower === 'hard') return '#F9393F';
  return '#00E5FF';
}

export function StoryModeView({ songs, xmlWeeks, scores, onPlayWeek, onBack }: StoryModeViewProps) {
  const builtinSongs = useMemo(() => songs.filter((s) => s.source === 'builtin'), [songs]);
  const modSongs = useMemo(() => songs.filter((s) => s.source === 'mod'), [songs]);

  const weeks: WeekGroup[] = useMemo(() => {
    const list: WeekGroup[] = [
      {
        id: 'week-1',
        label: 'WEEK 1',
        opponentHeader: 'DADDY DEAREST',
        songs: builtinSongs,
        difficulties: ['easy', 'normal', 'hard'],
      },
    ];

    xmlWeeks.forEach((wk, idx) => {
      const matched: SongEntry[] = [];
      const missingSongs: string[] = [];
      for (const ref of wk.data.songs) {
        if (ref.hide) continue;
        const needle = ref.name.trim().toLowerCase();
        const found = songs.find(
          (s) =>
            s.meta.name.toLowerCase() === needle ||
            (s.meta.displayName || '').toLowerCase() === needle ||
            (ref.displayName && (s.meta.displayName || '').toLowerCase() === ref.displayName.toLowerCase()),
        );
        if (found) matched.push(found);
        else missingSongs.push(ref.displayName || ref.name);
      }
      list.push({
        id: wk.id,
        label: `WEEK ${idx + 2}`,
        opponentHeader: wk.data.name.toUpperCase(),
        songs: matched,
        difficulties: wk.data.difficulties.length > 0 ? wk.data.difficulties : ['easy', 'normal', 'hard'],
        missingSongs,
      });
    });

    if (modSongs.length > 0) {
      const allDiffs = Array.from(new Set(modSongs.flatMap((s) => Object.keys(s.charts))));
      list.push({
        id: 'custom-mods',
        label: `WEEK ${list.length + 1}`,
        opponentHeader: 'CUSTOM MODS',
        songs: modSongs,
        difficulties: allDiffs.length > 0 ? allDiffs : ['hard'],
      });
    }

    return list;
  }, [builtinSongs, modSongs, songs, xmlWeeks]);

  const [weekIdx, setWeekIdx] = useState(0);
  const activeWeek = weeks[weekIdx] || weeks[0];
  const [selectedDiff, setSelectedDiff] = useState('hard');
  const [bfHeyActive, setBfHeyActive] = useState(false);
  const [bfHeyKey, setBfHeyKey] = useState(0);
  const enterTimerRef = useRef<number | null>(null);

  useEffect(() => {
    loadSparrowBundle(STORY_CHAR_ASSETS.dad.imageUrl, STORY_CHAR_ASSETS.dad.xmlUrl);
    loadSparrowBundle(STORY_CHAR_ASSETS.bf.imageUrl, STORY_CHAR_ASSETS.bf.xmlUrl);
    loadSparrowBundle(STORY_CHAR_ASSETS.gf.imageUrl, STORY_CHAR_ASSETS.gf.xmlUrl);
    return () => {
      if (enterTimerRef.current !== null) {
        window.clearTimeout(enterTimerRef.current);
      }
    };
  }, []);

  const effectiveDiff = activeWeek.difficulties.includes(selectedDiff)
    ? selectedDiff
    : activeWeek.difficulties[activeWeek.difficulties.length - 1] || 'hard';

  const weekScore = useMemo(() => {
    return activeWeek.songs.reduce((sum, s) => {
      const rec = scores[makeScoreKey(s.id, effectiveDiff)];
      return sum + (rec?.score || 0);
    }, 0);
  }, [activeWeek.songs, effectiveDiff, scores]);

  const cycleWeek = useCallback(
    (dir: number) => {
      if (bfHeyActive || weeks.length <= 1) return;
      sharedAudioEngine.playMenuSfx('scroll');
      setWeekIdx((prev) => (prev + dir + weeks.length) % weeks.length);
    },
    [bfHeyActive, weeks.length],
  );

  const cycleDiff = useCallback(
    (dir: number) => {
      if (bfHeyActive || activeWeek.difficulties.length <= 1) return;
      sharedAudioEngine.playMenuSfx('scroll');
      const idx = Math.max(0, activeWeek.difficulties.indexOf(effectiveDiff));
      const next = activeWeek.difficulties[(idx + dir + activeWeek.difficulties.length) % activeWeek.difficulties.length];
      setSelectedDiff(next);
    },
    [activeWeek.difficulties, bfHeyActive, effectiveDiff],
  );

  const handleEnterWeek = useCallback(() => {
    if (bfHeyActive || activeWeek.songs.length === 0) return;
    sharedAudioEngine.unlock();
    sharedAudioEngine.playMenuSfx('confirm');
    setBfHeyActive(true);
    setBfHeyKey((k) => k + 1);
    const chosenSongs = activeWeek.songs;
    const chosenDiff = effectiveDiff;
    enterTimerRef.current = window.setTimeout(() => {
      setBfHeyActive(false);
      onPlayWeek(chosenSongs, chosenDiff);
    }, 780);
  }, [activeWeek.songs, bfHeyActive, effectiveDiff, onPlayWeek]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (bfHeyActive) return;
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('cancel');
        onBack();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        cycleWeek(-1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        cycleWeek(1);
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        cycleDiff(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        cycleDiff(1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleEnterWeek();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bfHeyActive, cycleDiff, cycleWeek, handleEnterWeek, onBack]);

  const diffColor = getDifficultyColor(effectiveDiff);

  return (
    <div className="relative flex h-screen w-full flex-col overflow-hidden bg-black select-none">
      <CodenameCornerHud />

      {/* Top Pure Black Header Bar */}
      <header className="relative z-10 flex h-14 shrink-0 items-center justify-between bg-black px-5 sm:px-7">
        <div className="flex items-center gap-3">
          <span className="fnf-pixel text-[clamp(1.1rem,2.4vw,1.8rem)] font-bold text-white leading-none">
            WEEK SCORE:{weekScore}
          </span>
          <button
            type="button"
            onClick={() => {
              sharedAudioEngine.playMenuSfx('cancel');
              onBack();
            }}
            aria-label="Back to Main Menu"
            className="ml-2 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-mono text-white/45 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">ESC</span>
          </button>
        </div>

        <div className="fnf-pixel text-[clamp(1rem,2.2vw,1.65rem)] text-white/75 uppercase tracking-wide truncate max-w-[46%]">
          {activeWeek.opponentHeader}
        </div>
      </header>

      {/* Middle Edge-to-Edge Solid #F9CF51 Yellow Band with Black-Outline Characters */}
      <section className="relative flex w-full flex-1 items-end justify-around overflow-hidden bg-[#F9CF51] px-4 sm:px-10 pt-4">
        <div className="mix-blend-multiply flex items-end justify-center h-full max-h-[420px]">
          <SparrowSpriteCanvas
            imageUrl={STORY_CHAR_ASSETS.dad.imageUrl}
            xmlUrl={STORY_CHAR_ASSETS.dad.xmlUrl}
            prefix={STORY_CHAR_ASSETS.dad.idlePrefix}
            fps={24}
            loop
            height={360}
            align="bottom-center"
            padRatio={0.03}
            ariaLabel="Daddy Dearest"
            className="max-h-[52vh] w-auto"
          />
        </div>

        <div className="mix-blend-multiply flex items-end justify-center h-full max-h-[420px]">
          <SparrowSpriteCanvas
            imageUrl={STORY_CHAR_ASSETS.bf.imageUrl}
            xmlUrl={STORY_CHAR_ASSETS.bf.xmlUrl}
            prefix={bfHeyActive ? STORY_CHAR_ASSETS.bf.heyPrefix : STORY_CHAR_ASSETS.bf.idlePrefix}
            fps={24}
            loop={!bfHeyActive}
            restartKey={bfHeyActive ? `hey-${bfHeyKey}` : 'idle'}
            height={255}
            align="bottom-center"
            padRatio={0.03}
            ariaLabel={bfHeyActive ? 'Boyfriend Hey!' : 'Boyfriend'}
            className="max-h-[40vh] w-auto"
          />
        </div>

        <div className="mix-blend-multiply flex items-end justify-center h-full max-h-[420px]">
          <SparrowSpriteCanvas
            imageUrl={STORY_CHAR_ASSETS.gf.imageUrl}
            xmlUrl={STORY_CHAR_ASSETS.gf.xmlUrl}
            prefix={STORY_CHAR_ASSETS.gf.idlePrefix}
            fps={24}
            loop
            height={315}
            align="bottom-center"
            padRatio={0.03}
            ariaLabel="Girlfriend"
            className="max-h-[46vh] w-auto"
          />
        </div>
      </section>

      {/* Bottom Pure Black 3-Column Selector Bar */}
      <footer className="relative z-10 grid h-[33vh] min-h-[210px] max-h-[290px] w-full shrink-0 grid-cols-1 md:grid-cols-3 items-start gap-4 bg-black px-6 sm:px-10 py-6">
        {/* Left: TRACKS in #E55777 pink-red */}
        <div className="flex flex-col items-center text-center">
          <div className="fnf-pixel text-[clamp(1.25rem,2.2vw,1.9rem)] font-bold text-[#E55777] tracking-wider">
            TRACKS
          </div>
          <div className="mt-4 flex flex-col gap-1">
            {activeWeek.songs.length === 0 ? (
              <span className="fnf-pixel text-sm text-[#E55777]/70 uppercase">NO TRACKS</span>
            ) : (
              activeWeek.songs.map((song) => (
                <div
                  key={song.id}
                  className="fnf-pixel text-[clamp(0.95rem,1.8vw,1.5rem)] font-bold text-[#E55777] uppercase leading-tight"
                >
                  {song.meta.displayName || song.meta.name}
                </div>
              ))
            )}
          </div>
          {activeWeek.missingSongs && activeWeek.missingSongs.length > 0 && (
            <div className="mt-2 font-mono text-[10px] text-amber-300/80">
              Missing: {activeWeek.missingSongs.join(', ')}
            </div>
          )}
        </div>

        {/* Center: Bold Outlined WEEK 1 / WEEK 2 Selector */}
        <div className="flex flex-col items-center gap-3 overflow-y-auto max-h-full py-1">
          {weeks.map((wk, idx) => {
            const isSelected = idx === weekIdx;
            return (
              <button
                key={wk.id}
                type="button"
                disabled={bfHeyActive}
                onClick={() => {
                  if (isSelected) {
                    handleEnterWeek();
                  } else {
                    sharedAudioEngine.playMenuSfx('scroll');
                    setWeekIdx(idx);
                  }
                }}
                className={`cursor-pointer bg-transparent border-0 leading-none transition-transform duration-100 ${
                  isSelected
                    ? 'scale-105 text-[clamp(2.4rem,4.8vw,3.9rem)]'
                    : 'opacity-45 hover:opacity-75 text-[clamp(2.1rem,4.2vw,3.4rem)]'
                }`}
                style={{
                  fontFamily: '"Fredoka", "Barlow Condensed", sans-serif',
                  fontWeight: 700,
                  color: '#FFFFFF',
                  WebkitTextStroke: '3px #FFFFFF',
                  textShadow: '0 0 0 #000',
                  filter: isSelected ? 'none' : 'brightness(0.72)',
                }}
              >
                <span
                  className="block"
                  style={{
                    color: '#000000',
                    WebkitTextStroke: isSelected ? '8px #FFFFFF' : '6px rgba(255,255,255,0.65)',
                    paintOrder: 'stroke fill',
                  }}
                >
                  <span
                    className="block"
                    style={{
                      color: isSelected ? '#FFFFFF' : '#777777',
                      WebkitTextStroke: '2.5px #000000',
                      paintOrder: 'stroke fill',
                    }}
                  >
                    {wk.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Cyan < > Arrows + Colored Outlined Difficulty */}
        <div className="flex items-center justify-center gap-4 pt-3">
          <button
            type="button"
            disabled={bfHeyActive || activeWeek.difficulties.length <= 1}
            onClick={() => cycleDiff(-1)}
            aria-label="Previous difficulty"
            className="cursor-pointer bg-transparent border-0 p-1 transition-transform active:scale-90 disabled:opacity-35"
          >
            <svg width="36" height="52" viewBox="0 0 36 52" fill="none">
              <path
                d="M31 5L6 26L31 47V5Z"
                fill="#000000"
                stroke="#00E5FF"
                strokeWidth="5"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <button
            type="button"
            disabled={bfHeyActive || activeWeek.songs.length === 0}
            onClick={handleEnterWeek}
            className="min-w-[165px] sm:min-w-[200px] text-center cursor-pointer bg-transparent border-0 uppercase leading-none"
            style={{
              fontFamily: '"Fredoka", "Barlow Condensed", sans-serif',
              fontWeight: 700,
              fontSize: 'clamp(2.3rem, 4.4vw, 3.6rem)',
              color: '#050505',
              WebkitTextStroke: `7px ${diffColor}`,
              paintOrder: 'stroke fill',
              filter: `drop-shadow(0 0 6px ${diffColor}55)`,
            }}
          >
            {bfHeyActive ? 'HEY!' : effectiveDiff.toUpperCase()}
          </button>

          <button
            type="button"
            disabled={bfHeyActive || activeWeek.difficulties.length <= 1}
            onClick={() => cycleDiff(1)}
            aria-label="Next difficulty"
            className="cursor-pointer bg-transparent border-0 p-1 transition-transform active:scale-90 disabled:opacity-35"
          >
            <svg width="36" height="52" viewBox="0 0 36 52" fill="none">
              <path
                d="M5 5L30 26L5 47V5Z"
                fill="#000000"
                stroke="#00E5FF"
                strokeWidth="5"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </footer>
    </div>
  );
}
