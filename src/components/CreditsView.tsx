import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { MENU_BG_BLUE_URL } from '../data/gameAssets';
import { sharedAudioEngine } from '../engine/audioEngine';
import { CodenameCornerHud } from './CodenameCornerHud';

interface CreditsViewProps {
  onBack: () => void;
}

const CREDIT_GROUPS = [
  {
    heading: "Codename Engine",
    menuLabel: "CODENAME ENGINE >",
    subtitle: "The people who made Codename Engine!",
    role: "Original Desktop Engine & Mod Specification",
    description:
      "Character XML, Stage XML, Week XML, meta.json, and chart.json formats inspired by Codename Engine.",
    link: "https://codename-engine.com/",
    linkLabel: "codename-engine.com",
  },
  {
    heading: "Friday Night Funkin'",
    menuLabel: "FRIDAY NIGHT FUNKIN' >",
    subtitle: "The original Funkin' Crew!",
    role: "Original Game, Art Direction & Classic Assets",
    description:
      "Iconic characters, noteskins, judgement graphics, menu artwork, and countdown style from Funkin’ Crew.",
    link: "https://www.newgrounds.com/portal/view/770371",
    linkLabel: "Play Original on Newgrounds",
  },
  {
    heading: "Codename Web Runtime",
    menuLabel: "CODENAME WEB >",
    subtitle: "Browser runtime, editors & mod packager.",
    role: "Browser Engine, Editors & Mod Importer",
    description:
      "Built for instant HTML5 Canvas rhythm gameplay, Sparrow & Adobe Animate atlas animation, chart editing, and JSZip mod packaging.",
    link: null,
    linkLabel: null,
  },
];

export function CreditsView({ onBack }: CreditsViewProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('cancel');
        if (openIdx !== null) {
          setOpenIdx(null);
        } else {
          onBack();
        }
        return;
      }
      if (openIdx !== null) return;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('scroll');
        setSelectedIdx((prev) => (prev - 1 + CREDIT_GROUPS.length) % CREDIT_GROUPS.length);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('scroll');
        setSelectedIdx((prev) => (prev + 1) % CREDIT_GROUPS.length);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('confirm');
        setOpenIdx(selectedIdx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack, openIdx, selectedIdx]);

  const active = openIdx !== null ? CREDIT_GROUPS[openIdx] : CREDIT_GROUPS[selectedIdx];

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#1D1533] select-none">
      {/* Full-bleed blue/purple sketchy menu background */}
      <img
        src={MENU_BG_BLUE_URL}
        alt=""
        aria-hidden="true"
        className="fixed inset-0 h-full w-full object-cover object-center select-none"
      />
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundColor: '#7A54D1',
          mixBlendMode: 'multiply',
          opacity: 0.45,
        }}
      />

      <CodenameCornerHud />

      {/* Top Translucent Black Header Strip */}
      <header className="relative z-20 flex w-full items-center justify-between gap-4 bg-black/62 px-6 sm:px-10 pt-10 pb-4 backdrop-blur-[1px]">
        <div>
          <h1 className="font-mono text-[clamp(1.6rem,3vw,2.35rem)] font-bold text-white leading-tight">
            {openIdx !== null ? `Credits > ${active.heading}` : 'Credits >'}
          </h1>
          <p className="mt-1 font-mono text-xs sm:text-sm text-white/80">
            {active.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            sharedAudioEngine.playMenuSfx('cancel');
            if (openIdx !== null) setOpenIdx(null);
            else onBack();
          }}
          className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/15 px-3.5 py-2 font-mono text-xs font-bold text-white hover:bg-white/25 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {openIdx !== null ? 'Back' : 'Menu [ESC]'}
        </button>
      </header>

      {/* Main Content */}
      {openIdx === null ? (
        <main className="relative z-10 flex h-[calc(100vh-140px)] flex-col items-center justify-center gap-6 px-6">
          {CREDIT_GROUPS.map((item, idx) => {
            const isSelected = idx === selectedIdx;
            return (
              <button
                key={item.heading}
                type="button"
                onMouseEnter={() => {
                  if (idx !== selectedIdx) {
                    sharedAudioEngine.playMenuSfx('scroll');
                    setSelectedIdx(idx);
                  }
                }}
                onClick={() => {
                  sharedAudioEngine.playMenuSfx('confirm');
                  setOpenIdx(idx);
                }}
                className={`cursor-pointer bg-transparent border-0 uppercase leading-none text-center transition-transform duration-120 ${
                  isSelected
                    ? 'fnf-alphabet scale-105 text-[clamp(2.2rem,5vw,4rem)]'
                    : 'fnf-alphabet-dim hover:opacity-80 text-[clamp(1.9rem,4.3vw,3.5rem)]'
                }`}
              >
                {item.menuLabel}
              </button>
            );
          })}
        </main>
      ) : (
        <main className="relative z-10 flex h-[calc(100vh-140px)] items-center justify-center px-6">
          <div className="w-full max-w-xl rounded-lg border border-white/20 bg-black/68 p-8 backdrop-blur-[2px]">
            <h2 className="fnf-alphabet-sm text-4xl sm:text-5xl uppercase leading-none">
              {active.heading}
            </h2>
            <p className="mt-2 font-mono text-xs font-bold uppercase tracking-wider text-[#FACC15]">
              {active.role}
            </p>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-white/90">
              {active.description}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {active.link && active.linkLabel && (
                <a
                  href={active.link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded bg-[#FACC15] px-4 py-2 font-mono text-xs font-bold text-black hover:bg-[#FDE047] transition-colors"
                >
                  {active.linkLabel}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  sharedAudioEngine.playMenuSfx('cancel');
                  setOpenIdx(null);
                }}
                className="rounded border border-white/25 bg-white/10 px-4 py-2 font-mono text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                Back to Credits
              </button>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
