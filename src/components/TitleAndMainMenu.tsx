import { useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen, Play, Wrench } from 'lucide-react';
import type { ScreenId } from '../types/codename';
import {
  MENU_BG_CYCLE_URLS,
  MENU_BG_YELLOW_URL,
  MENU_BUTTON_ASSETS,
  loadSparrowBundle,
} from '../data/gameAssets';
import { sharedAudioEngine } from '../engine/audioEngine';
import { SparrowSpriteCanvas } from './SparrowSpriteCanvas';

interface MainMenuProps {
  mode: 'TITLE' | 'MAIN_MENU';
  modCount: number;
  onEnterMenu: () => void;
  onNavigate: (screen: ScreenId) => void;
  onQuickPlay: () => void;
}

type SpriteMenuId = keyof typeof MENU_BUTTON_ASSETS;

const PRIMARY_MENU_ITEMS: { id: SpriteMenuId; label: string; desc: string }[] = [
  { id: 'STORY_MODE', label: 'Story Mode', desc: 'Play built-in demo week and custom song sets' },
  { id: 'FREEPLAY', label: 'Freeplay', desc: 'Pick any demo track or imported mod chart' },
  { id: 'CREDITS', label: 'Credits', desc: 'Acknowledgements for engines, artwork, and formats' },
  { id: 'OPTIONS', label: 'Options', desc: 'Scroll, audio stems, offsets, and keybinds' },
];

export function TitleAndMainMenu({
  mode,
  modCount,
  onEnterMenu,
  onNavigate,
  onQuickPlay,
}: MainMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeBgUrl, setActiveBgUrl] = useState<string>(MENU_BG_YELLOW_URL);
  const [isConfirming, setIsConfirming] = useState(false);

  const flickerIntervalRef = useRef<number | null>(null);
  const flickerTimeoutRef = useRef<number | null>(null);

  const clearFlickerTimers = useCallback(() => {
    if (flickerIntervalRef.current !== null) {
      window.clearInterval(flickerIntervalRef.current);
      flickerIntervalRef.current = null;
    }
    if (flickerTimeoutRef.current !== null) {
      window.clearTimeout(flickerTimeoutRef.current);
      flickerTimeoutRef.current = null;
    }
  }, []);

  // Preload all 3 menu backgrounds and the 4 Sparrow menu button atlases for zero-jitter cycling
  useEffect(() => {
    for (const url of MENU_BG_CYCLE_URLS) {
      const img = new Image();
      img.src = url;
    }
    for (const cfg of Object.values(MENU_BUTTON_ASSETS)) {
      loadSparrowBundle(cfg.imageUrl, cfg.xmlUrl);
    }
    return () => clearFlickerTimers();
  }, [clearFlickerTimers]);

  // Classic FNF menu confirm flash: switch randomly among yellow, blue, and magenta every 0.10s (100ms)
  const triggerMenuConfirm = useCallback(
    (action: () => void) => {
      if (isConfirming) return;
      sharedAudioEngine.unlock();
      sharedAudioEngine.playMenuSfx('confirm');
      setIsConfirming(true);
      clearFlickerTimers();

      const pickRandomOther = (current: string) => {
        const candidates = MENU_BG_CYCLE_URLS.filter((u) => u !== current);
        return candidates[Math.floor(Math.random() * candidates.length)] || MENU_BG_YELLOW_URL;
      };

      setActiveBgUrl((prev) => pickRandomOther(prev));

      flickerIntervalRef.current = window.setInterval(() => {
        setActiveBgUrl((prev) => pickRandomOther(prev));
      }, 100);

      flickerTimeoutRef.current = window.setTimeout(() => {
        clearFlickerTimers();
        setIsConfirming(false);
        action();
      }, 650);
    },
    [clearFlickerTimers, isConfirming],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isConfirming) return;
      if (mode === 'TITLE') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          triggerMenuConfirm(onEnterMenu);
        }
        return;
      }

      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('scroll');
        setSelectedIndex((prev) => (prev + 1) % PRIMARY_MENU_ITEMS.length);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('scroll');
        setSelectedIndex((prev) => (prev - 1 + PRIMARY_MENU_ITEMS.length) % PRIMARY_MENU_ITEMS.length);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        const target = PRIMARY_MENU_ITEMS[selectedIndex].id;
        triggerMenuConfirm(() => onNavigate(target));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isConfirming, mode, onEnterMenu, onNavigate, selectedIndex, triggerMenuConfirm]);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0E1015]">
      {/* Authentic FNF Menu Background (cycles yellow/blue/magenta randomly at 0.10s on click) */}
      <img
        src={activeBgUrl}
        alt="Menu background"
        className="absolute inset-0 h-full w-full object-cover object-center select-none"
      />
      {/* Light contrast scrim so the bright yellow/blue/magenta artwork AND black basic button text stay ultra-legible */}
      <div
        className={
          mode === 'TITLE'
            ? 'absolute inset-0 bg-gradient-to-r from-[#0B0D12]/80 via-[#0B0D12]/48 to-[#0B0D12]/28'
            : 'absolute inset-0 bg-gradient-to-r from-white/10 via-transparent to-[#0B0D12]/55'
        }
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12]/62 via-transparent to-[#0B0D12]/28" />

      {mode === 'TITLE' ? (
        <div className="relative z-10 flex min-h-screen flex-col items-center justify-center px-6 text-center">
          <p className="text-sm font-semibold tracking-wide text-[#F5A623] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
            Friday Night Funkin&apos; Web Runtime
          </p>
          <h1 className="mt-2 font-display italic text-[clamp(3.6rem,9vw,7.5rem)] font-extrabold uppercase leading-[0.88] tracking-tight text-white drop-shadow-[0_10px_0_rgba(0,0,0,0.72)] text-balance">
            Codename Engine
          </h1>
          <p className="mt-5 max-w-xl text-base text-slate-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
            Play built-in demo charts right in the browser, tune timing and controls, and import native Codename Engine mod packages.
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => triggerMenuConfirm(onEnterMenu)}
              className="rounded-lg bg-[#F5A623] px-9 py-4 font-display italic text-2xl font-extrabold uppercase tracking-wider text-[#0E1015] shadow-[0_6px_0_#A6690B] hover:bg-[#FFB740] active:translate-y-0.5 active:shadow-[0_4px_0_#A6690B] transition-all whitespace-nowrap shrink-0"
            >
              Press Enter to Start
            </button>
            <button
              onClick={() => triggerMenuConfirm(onQuickPlay)}
              className="flex items-center gap-2 rounded-lg border border-white/30 bg-black/55 px-6 py-4 text-sm font-semibold text-white backdrop-blur-sm hover:bg-black/75 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4 text-[#F5A623]" />
              Quick Play Demo
            </button>
          </div>
          <p className="mt-8 text-xs text-slate-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
            Arrow keys or WASD to navigate · Enter to confirm
          </p>
        </div>
      ) : (
        <div className="relative z-10 flex min-h-screen flex-col justify-between px-6 py-8 md:px-14 md:py-10">
          <div className="flex items-center justify-between gap-4">
            <div className="font-display italic text-3xl font-extrabold uppercase tracking-wide text-white drop-shadow-[0_3px_0_rgba(0,0,0,0.85)]">
              Codename Web
            </div>
            <div className="flex items-center gap-2 text-xs font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              <span>2 Demo Tracks</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{modCount} Imported {modCount === 1 ? 'Mod' : 'Mods'}</span>
            </div>
          </div>

          {/* Authentic FNF Sparrow Sprite Menu Buttons + slim Mods/Editors actions */}
          <div className="my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center py-6">
            <div className="lg:col-span-7 flex flex-col items-center lg:items-start gap-2">
              {PRIMARY_MENU_ITEMS.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                const sprite = MENU_BUTTON_ASSETS[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    onMouseEnter={() => {
                      if (!isConfirming && idx !== selectedIndex) {
                        setSelectedIndex(idx);
                        sharedAudioEngine.playMenuSfx('scroll');
                      }
                    }}
                    onFocus={() => {
                      if (!isConfirming && idx !== selectedIndex) {
                        setSelectedIndex(idx);
                        sharedAudioEngine.playMenuSfx('scroll');
                      }
                    }}
                    onClick={() => triggerMenuConfirm(() => onNavigate(item.id))}
                    className="group relative flex items-center justify-center lg:justify-start cursor-pointer focus:outline-none transition-transform duration-150"
                    style={{
                      transform: isSelected ? 'translateX(14px) scale(1.04)' : 'translateX(0) scale(1)',
                    }}
                  >
                    <SparrowSpriteCanvas
                      imageUrl={sprite.imageUrl}
                      xmlUrl={sprite.xmlUrl}
                      prefix={isSelected ? sprite.whitePrefix : sprite.basicPrefix}
                      fps={24}
                      loop
                      height={isSelected ? 82 : 66}
                      align="left"
                      padRatio={0.08}
                      ariaLabel={item.label}
                      className="max-w-full h-auto drop-shadow-[0_4px_10px_rgba(0,0,0,0.28)]"
                    />
                  </button>
                );
              })}

              {/* Keep Mods & Editors directly reachable from Main Menu */}
              <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-3">
                <button
                  type="button"
                  onClick={() => triggerMenuConfirm(() => onNavigate('MODS'))}
                  className="inline-flex items-center gap-2 rounded-lg border-2 border-black bg-white/90 px-5 py-2.5 font-display italic text-lg font-extrabold uppercase tracking-wide text-black shadow-[0_4px_0_rgba(0,0,0,0.85)] hover:bg-[#FDE68A] active:translate-y-0.5 transition-all whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="h-4 w-4" />
                  Mods
                </button>
                <button
                  type="button"
                  onClick={() => triggerMenuConfirm(() => onNavigate('EDITORS'))}
                  className="inline-flex items-center gap-2 rounded-lg border-2 border-black bg-white/90 px-5 py-2.5 font-display italic text-lg font-extrabold uppercase tracking-wide text-black shadow-[0_4px_0_rgba(0,0,0,0.85)] hover:bg-[#FDE68A] active:translate-y-0.5 transition-all whitespace-nowrap shrink-0"
                >
                  <Wrench className="h-4 w-4" />
                  Editors
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col items-center lg:items-end text-center lg:text-right">
              <div className="max-w-sm rounded-xl border border-white/15 bg-black/48 p-6 backdrop-blur-sm">
                <p className="font-display italic text-3xl font-extrabold uppercase text-[#F5A623] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                  {PRIMARY_MENU_ITEMS[selectedIndex].label}
                </p>
                <p className="mt-2 text-sm text-white leading-relaxed drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                  {PRIMARY_MENU_ITEMS[selectedIndex].desc}
                </p>
                <button
                  onClick={() => triggerMenuConfirm(onQuickPlay)}
                  className="mt-5 inline-flex items-center gap-2 rounded-md border border-white/30 bg-[#F5A623] px-5 py-2.5 text-sm font-bold text-[#0E1015] hover:bg-[#FFB740] transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4" />
                  Launch Neon Alley Demo
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            <span>↑ ↓ or W S to move · Enter to select</span>
            <span>Default keys: Arrow Keys / WASD · Esc to pause · R to restart</span>
          </div>
        </div>
      )}
    </div>
  );
}
