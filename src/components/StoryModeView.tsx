import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import type { SongEntry } from '../types/codename';
import type { RuntimeWeekAsset } from '../types/codenameXml';
import { STORY_CHAR_ASSETS, loadSparrowBundle } from '../data/gameAssets';
import { sharedAudioEngine } from '../engine/audioEngine';
import { SparrowSpriteCanvas } from './SparrowSpriteCanvas';

interface StoryModeViewProps {
  songs: SongEntry[];
  xmlWeeks: RuntimeWeekAsset[];
  onPlayWeek: (weekSongs: SongEntry[], difficulty: string) => void;
}

interface WeekGroup {
  id: string;
  title: string;
  subtitle: string;
  bannerUrl: string;
  songs: SongEntry[];
  difficulties: string[];
  missingSongs?: string[];
}

export function StoryModeView({ songs, xmlWeeks, onPlayWeek }: StoryModeViewProps) {
  const builtinSongs = songs.filter((s) => s.source === 'builtin');
  const modSongs = songs.filter((s) => s.source === 'mod');

  const weeks: WeekGroup[] = [
    {
      id: 'week-1',
      title: 'Week 1: Rooftop Rehearsal',
      subtitle: 'Built-in Codename Demo Session',
      bannerUrl: builtinSongs[0]?.stageBackgroundUrl || '',
      songs: builtinSongs,
      difficulties: ['easy', 'normal', 'hard'],
    },
  ];

  // Append imported weeks/*.xml weeks, matching song names against library
  for (const wk of xmlWeeks) {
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
    weeks.push({
      id: wk.id,
      title: wk.data.name,
      subtitle: `Imported week.xml · Chars: ${wk.data.chars.join(', ')}`,
      bannerUrl: wk.bannerUrl || matched[0]?.stageBackgroundUrl || builtinSongs[0]?.stageBackgroundUrl || '',
      songs: matched,
      difficulties: wk.data.difficulties.length > 0 ? wk.data.difficulties : ['easy', 'normal', 'hard'],
      missingSongs,
    });
  }

  if (modSongs.length > 0) {
    const allDiffs = Array.from(
      new Set(modSongs.flatMap((s) => Object.keys(s.charts))),
    );
    weeks.push({
      id: 'custom-mods',
      title: 'Custom Mod Showcase',
      subtitle: 'Locally Imported Codename Engine Charts',
      bannerUrl: modSongs[0]?.stageBackgroundUrl || builtinSongs[0]?.stageBackgroundUrl || '',
      songs: modSongs,
      difficulties: allDiffs.length > 0 ? allDiffs : ['hard'],
    });
  }

  const [weekIdx, setWeekIdx] = useState(0);
  const activeWeek = weeks[weekIdx] || weeks[0];
  const [selectedDiff, setSelectedDiff] = useState('normal');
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

  const cycleWeek = (dir: number) => {
    if (bfHeyActive) return;
    sharedAudioEngine.playMenuSfx('scroll');
    setWeekIdx((prev) => (prev + dir + weeks.length) % weeks.length);
  };

  const handleEnterWeek = () => {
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
  };

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display italic text-5xl font-extrabold uppercase tracking-tight text-white">
            Story Mode
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Select a week setlist and difficulty to play songs back-to-back.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => cycleWeek(-1)}
            disabled={weeks.length <= 1 || bfHeyActive}
            aria-label="Previous week"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-white/10 bg-[#1A1E29] text-slate-200 hover:bg-[#232938] disabled:opacity-35"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="font-mono-tabular text-xs text-slate-300 px-2">
            {weekIdx + 1} / {weeks.length}
          </span>
          <button
            onClick={() => cycleWeek(1)}
            disabled={weeks.length <= 1 || bfHeyActive}
            aria-label="Next week"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-white/10 bg-[#1A1E29] text-slate-200 hover:bg-[#232938] disabled:opacity-35"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Classic FNF Yellow Story Mode Stage Banner with Black-Outline Dad, BF, and GF */}
      <section className="relative mt-6 overflow-hidden rounded-xl border-2 border-black bg-[#F9CF51] px-4 pt-6 pb-2 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between px-3 pb-2">
          <span className="font-display italic text-2xl md:text-3xl font-extrabold uppercase tracking-tight text-black">
            {activeWeek.title}
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-black/75">
            {activeWeek.subtitle}
          </span>
        </div>

        <div className="grid grid-cols-3 items-end justify-items-center gap-2 min-h-[250px] md:min-h-[290px] overflow-hidden">
          <div className="flex items-end justify-center">
            <SparrowSpriteCanvas
              imageUrl={STORY_CHAR_ASSETS.dad.imageUrl}
              xmlUrl={STORY_CHAR_ASSETS.dad.xmlUrl}
              prefix={STORY_CHAR_ASSETS.dad.idlePrefix}
              fps={24}
              loop
              height={265}
              align="bottom-center"
              padRatio={0.04}
              ariaLabel="Daddy Dearest"
              className="max-w-full h-auto"
            />
          </div>

          <div className="flex items-end justify-center">
            <SparrowSpriteCanvas
              imageUrl={STORY_CHAR_ASSETS.bf.imageUrl}
              xmlUrl={STORY_CHAR_ASSETS.bf.xmlUrl}
              prefix={bfHeyActive ? STORY_CHAR_ASSETS.bf.heyPrefix : STORY_CHAR_ASSETS.bf.idlePrefix}
              fps={24}
              loop={!bfHeyActive}
              restartKey={bfHeyActive ? `hey-${bfHeyKey}` : 'idle'}
              height={175}
              align="bottom-center"
              padRatio={0.04}
              ariaLabel={bfHeyActive ? 'Boyfriend Hey!' : 'Boyfriend'}
              className="max-w-full h-auto"
            />
          </div>

          <div className="flex items-end justify-center">
            <SparrowSpriteCanvas
              imageUrl={STORY_CHAR_ASSETS.gf.imageUrl}
              xmlUrl={STORY_CHAR_ASSETS.gf.xmlUrl}
              prefix={STORY_CHAR_ASSETS.gf.idlePrefix}
              fps={24}
              loop
              height={235}
              align="bottom-center"
              padRatio={0.04}
              ariaLabel="Girlfriend"
              className="max-w-full h-auto"
            />
          </div>
        </div>
      </section>

      <div className="mt-7 grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
        {/* Week Tracks */}
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#161A24] p-6">
          <h3 className="text-sm font-semibold text-white">Tracklist</h3>
          <ul className="mt-4 divide-y divide-white/8">
            {activeWeek.songs.map((song, idx) => (
              <li key={song.id} className="flex items-center justify-between py-3 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular text-xs text-slate-500">
                    0{idx + 1}.
                  </span>
                  <span className="font-medium text-white truncate">
                    {song.meta.displayName || song.meta.name}
                  </span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400 shrink-0">
                  {song.meta.bpm} BPM
                </span>
              </li>
            ))}
          </ul>

          {activeWeek.missingSongs && activeWeek.missingSongs.length > 0 && (
            <p className="mt-3 text-xs text-amber-300">
              Songs not yet in library: {activeWeek.missingSongs.join(', ')}
            </p>
          )}
        </div>

        {/* Difficulty & Play Action */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-white/10 bg-[#161A24] p-6">
          <div>
            <p className="text-xs font-medium text-slate-400 mb-2.5">Difficulty</p>
            <div className="flex flex-wrap gap-1.5 rounded-lg bg-[#0E1015] p-1">
              {activeWeek.difficulties.map((diff) => {
                const active = diff === effectiveDiff;
                return (
                  <button
                    key={diff}
                    disabled={bfHeyActive}
                    onClick={() => {
                      sharedAudioEngine.playMenuSfx('scroll');
                      setSelectedDiff(diff);
                    }}
                    className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#F5A623] text-[#0E1015]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {diff}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            disabled={activeWeek.songs.length === 0 || bfHeyActive}
            onClick={handleEnterWeek}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A623] px-6 py-3.5 text-sm font-bold uppercase tracking-wide text-[#0E1015] hover:bg-[#FFB740] disabled:opacity-70 transition-colors"
          >
            <Play className="h-4 w-4" />
            {bfHeyActive ? 'Starting...' : 'Play Week'}
          </button>
        </div>
      </div>

      {/* Week quick switcher */}
      {weeks.length > 1 && (
        <div className="mt-7 flex flex-wrap gap-3">
          {weeks.map((wk, idx) => (
            <button
              key={wk.id}
              disabled={bfHeyActive}
              onClick={() => {
                sharedAudioEngine.playMenuSfx('scroll');
                setWeekIdx(idx);
              }}
              className={`rounded-lg border px-4 py-2.5 text-left transition-colors ${
                idx === weekIdx
                  ? 'border-[#F5A623] bg-[#F5A623]/12 text-white'
                  : 'border-white/10 bg-[#161A24] text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="text-sm font-semibold">{wk.title}</div>
              <div className="text-xs text-slate-400">
                {wk.songs.length} {wk.songs.length === 1 ? 'track' : 'tracks'}
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
