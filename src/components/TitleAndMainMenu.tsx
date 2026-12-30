import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScreenId } from '../types/codename';
import type { RuntimeCharacterAsset } from '../types/codenameXml';
import {
  MENU_BG_CYCLE_URLS,
  MENU_BG_YELLOW_URL,
  MENU_BUTTON_ASSETS,
  loadSparrowBundle,
} from '../data/gameAssets';
import { createCharacterAnimator } from '../engine/animateAtlasAnimator';
import { sharedAudioEngine } from '../engine/audioEngine';
import { CodenameCornerHud } from './CodenameCornerHud';
import { SparrowSpriteCanvas } from './SparrowSpriteCanvas';

interface MainMenuProps {
  mode: 'TITLE' | 'MAIN_MENU';
  modCount: number;
  gfChar?: RuntimeCharacterAsset | null;
  onEnterMenu: () => void;
  onNavigate: (screen: ScreenId) => void;
  onQuickPlay: () => void;
}

type SpriteMenuId = keyof typeof MENU_BUTTON_ASSETS;

// Exact vertical order from Codename Engine v1.0.1 screenshot:
// Story Mode -> Freeplay -> Options -> Credits
const PRIMARY_MENU_ITEMS: { id: SpriteMenuId; label: string; heightSelected: number; heightBasic: number }[] = [
  { id: 'STORY_MODE', label: 'Story Mode', heightSelected: 108, heightBasic: 86 },
  { id: 'FREEPLAY', label: 'Freeplay', heightSelected: 104, heightBasic: 82 },
  { id: 'OPTIONS', label: 'Options', heightSelected: 104, heightBasic: 82 },
  { id: 'CREDITS', label: 'Credits', heightSelected: 104, heightBasic: 82 },
];

/** Animated GF on speakers rendered via the loaded Adobe Animate Atlas on the black Title Screen. */
function TitleGfCanvas({ gfChar }: { gfChar?: RuntimeCharacterAsset | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !gfChar) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const animator = createCharacterAnimator(gfChar);
    if (!animator) return;

    animator.dance();
    let rafId = 0;
    let lastTime = 0;
    let lastBeat = -1;
    const beatMs = (60 / 102) * 1000;

    const tick = (now: number) => {
      const dt = lastTime === 0 ? 0.016 : Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const beat = Math.floor(now / beatMs);
      if (beat !== lastBeat) {
        lastBeat = beat;
        animator.dance();
      }
      animator.update(dt);

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth || 640;
      const ch = canvas.clientHeight || 600;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const refH = Math.max(120, animator.getReferenceHeight());
      const scale = Math.min((ch * 0.92) / refH, (cw * 0.92) / refH);
      animator.draw(ctx, cw * 0.52, ch * 0.99, {
        scale,
        flipX: false,
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [gfChar]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Girlfriend on speakers"
      className="fnf-title-gf-glow h-[56vh] w-[52vw] max-h-[640px] max-w-[700px] min-h-[280px] min-w-[280px] select-none"
    />
  );
}

/** Stylized bold graffiti Friday Night Funkin' logo wordmark matching the black Title Screen reference. */
function TitleLogoWordmark() {
  return (
    <div className="relative select-none" style={{ filter: 'drop-shadow(0 0 18px rgba(32,56,220,0.45))' }}>
      <svg
        viewBox="0 0 560 400"
        className="w-[min(46vw,540px)] min-w-[260px] h-auto"
        role="img"
        aria-label="Friday Night Funkin'"
      >
        <defs>
          <linearGradient id="fnfPinkTop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF79C6" />
            <stop offset="100%" stopColor="#FF2E97" />
          </linearGradient>
        </defs>
        {/* Outer electric blue graffiti splat halo */}
        <g transform="rotate(-7 280 200)">
          {/* Top line: FRIDAY NIGHT */}
          <text
            x="275"
            y="138"
            textAnchor="middle"
            fontFamily="Fredoka, Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="72"
            letterSpacing="-2"
            fill="url(#fnfPinkTop)"
            stroke="#1D27D9"
            strokeWidth="26"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          >
            FRIDAY NIGHT
          </text>
          <text
            x="275"
            y="138"
            textAnchor="middle"
            fontFamily="Fredoka, Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="72"
            letterSpacing="-2"
            fill="url(#fnfPinkTop)"
            stroke="#000000"
            strokeWidth="12"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          >
            FRIDAY NIGHT
          </text>

          {/* Bottom line: FUNKIN' */}
          <text
            x="280"
            y="292"
            textAnchor="middle"
            fontFamily="Fredoka, Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="144"
            letterSpacing="-4"
            fill="#FFFFFF"
            stroke="#1D27D9"
            strokeWidth="38"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          >
            FUNKIN&apos;
          </text>
          <text
            x="280"
            y="292"
            textAnchor="middle"
            fontFamily="Fredoka, Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="144"
            letterSpacing="-4"
            fill="#FFFFFF"
            stroke="#000000"
            strokeWidth="18"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          >
            FUNKIN&apos;
          </text>
          {/* Classic graffiti drips */}
          <circle cx="110" cy="316" r="8" fill="#FFFFFF" stroke="#000000" strokeWidth="5" />
          <path
            d="M110 286 L110 315"
            stroke="#FFFFFF"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <circle cx="242" cy="322" r="6" fill="#FFFFFF" stroke="#000000" strokeWidth="4" />
          <path
            d="M242 290 L242 321"
            stroke="#FFFFFF"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
}

export function TitleAndMainMenu({
  mode,
  modCount,
  gfChar,
  onEnterMenu,
  onNavigate,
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

      if (mode === 'TITLE') {
        flickerTimeoutRef.current = window.setTimeout(() => {
          clearFlickerTimers();
          setIsConfirming(false);
          action();
        }, 280);
        return;
      }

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
    [clearFlickerTimers, isConfirming, mode],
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
      } else if (e.code === 'Tab') {
        e.preventDefault();
        triggerMenuConfirm(() => onNavigate('MODS'));
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        triggerMenuConfirm(() => onNavigate('EDITORS'));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isConfirming, mode, onEnterMenu, onNavigate, selectedIndex, triggerMenuConfirm]);

  if (mode === 'TITLE') {
    return (
      <div
        onClick={() => triggerMenuConfirm(onEnterMenu)}
        className="relative h-screen w-full overflow-hidden bg-black cursor-pointer select-none"
      >
        <CodenameCornerHud />

        {/* Flash overlay on confirm */}
        {isConfirming && (
          <div className="pointer-events-none fixed inset-0 z-40 bg-white/70 transition-opacity duration-200" />
        )}

        <div className="relative z-10 flex h-full w-full flex-col justify-between px-4 sm:px-8 pt-6 pb-7">
          {/* Main Logo (left) + GF on speakers (right) */}
          <div className="flex flex-1 items-center justify-between gap-4">
            <div className="flex items-center justify-start pl-0 sm:pl-4">
              <TitleLogoWordmark />
            </div>
            <div className="hidden md:flex items-end justify-end self-end -mb-12 pr-2">
              <TitleGfCanvas gfChar={gfChar} />
            </div>
          </div>

          {/* Bottom-center pixel Press Enter to Begin */}
          <div className="relative z-20 flex justify-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerMenuConfirm(onEnterMenu);
              }}
              className="fnf-pixel fnf-enter-pulse fnf-mono-hud text-[clamp(1.25rem,3.4vw,2.6rem)] font-bold tracking-[0.06em] text-white bg-transparent border-0 cursor-pointer"
            >
              Press Enter to Begin
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#F9CF51] select-none">
      {/* Authentic full-bleed FNF bright yellow Menu Background (flickers yellow/blue/magenta randomly at 0.10s on click) */}
      <img
        src={activeBgUrl}
        alt="Menu background"
        className="absolute inset-0 h-full w-full object-cover object-center select-none"
      />

      <CodenameCornerHud />

      {/* Centered Vertical Stack of 4 Sparrow Sprite Buttons */}
      <div className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-1 sm:gap-2 px-4 py-8">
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
              className="group relative flex items-center justify-center cursor-pointer focus:outline-none transition-transform duration-100"
              style={{
                transform: isSelected ? 'scale(1.06)' : 'scale(0.96)',
              }}
            >
              <SparrowSpriteCanvas
                imageUrl={sprite.imageUrl}
                xmlUrl={sprite.xmlUrl}
                prefix={isSelected ? sprite.whitePrefix : sprite.basicPrefix}
                fps={24}
                loop
                height={isSelected ? item.heightSelected : item.heightBasic}
                align="center"
                padRatio={0.08}
                ariaLabel={item.label}
                className={`max-w-[88vw] h-auto ${isSelected ? '' : 'fnf-menu-basic-halo'}`}
              />
            </button>
          );
        })}
      </div>

      {/* Bottom-left Codename Engine version + [TAB] Open Mods menu */}
      <div className="fixed bottom-2.5 left-3 z-20 flex flex-col items-start gap-0.5 text-[12px] sm:text-[13px] font-bold leading-snug fnf-mono-hud">
        <div>Codename Engine v1.0.1</div>
        <div>
          Web Runtime{modCount > 0 ? ` (${modCount} ${modCount === 1 ? 'mod' : 'mods'})` : ''}
        </div>
        <button
          type="button"
          onClick={() => triggerMenuConfirm(() => onNavigate('MODS'))}
          className="text-left fnf-mono-hud hover:text-[#FFE066] cursor-pointer transition-colors"
        >
          [TAB] Open Mods menu
        </button>
      </div>

      {/* Subtle Bottom-right Editors shortcut */}
      <div className="fixed bottom-2.5 right-3 z-20 flex flex-col items-end gap-0.5 text-[12px] sm:text-[13px] font-bold leading-snug fnf-mono-hud">
        <button
          type="button"
          onClick={() => triggerMenuConfirm(() => onNavigate('EDITORS'))}
          className="text-right fnf-mono-hud hover:text-[#FFE066] cursor-pointer transition-colors"
        >
          [E] Editors
        </button>
      </div>
    </div>
  );
}
