import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { ScreenId } from '../types/codename';
import { sharedAudioEngine } from '../engine/audioEngine';

interface TopBarProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  onQuickPlay: () => void;
}

const NAV_ITEMS: { id: ScreenId; label: string }[] = [
  { id: 'STORY_MODE', label: 'Story Mode' },
  { id: 'FREEPLAY', label: 'Freeplay' },
  { id: 'MODS', label: 'Mods' },
  { id: 'EDITORS', label: 'Editors' },
  { id: 'CREDITS', label: 'Credits' },
  { id: 'OPTIONS', label: 'Options' },
];

export function TopBar({ activeScreen, onNavigate, onQuickPlay }: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id: ScreenId) => {
    sharedAudioEngine.playMenuSfx('scroll');
    setMobileOpen(false);
    onNavigate(id);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0E1015]/92 backdrop-blur-md">
      <div className="flex items-center justify-between gap-8 px-6 py-4">
        <button
          onClick={() => handleNav('MAIN_MENU')}
          className="font-display italic text-2xl font-extrabold tracking-wide text-white uppercase whitespace-nowrap shrink-0 hover:text-[#F5A623] transition-colors"
        >
          Codename Web
        </button>

        <nav className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`relative text-sm font-medium whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                  isActive ? 'text-[#F5A623]' : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#F5A623]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              sharedAudioEngine.playMenuSfx('confirm');
              setMobileOpen(false);
              onQuickPlay();
            }}
            className="rounded-md bg-[#F5A623] px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#0E1015] whitespace-nowrap shrink-0 hover:bg-[#FFB740] transition-colors"
          >
            Play Demo
          </button>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="flex md:hidden h-9 w-9 items-center justify-center rounded-md border border-white/10 bg-[#161A24] text-slate-200"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav className="flex md:hidden flex-col border-t border-white/8 bg-[#12151E] px-4 py-2">
          {NAV_ITEMS.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`rounded-md px-3 py-2.5 text-left text-sm font-medium ${
                  isActive ? 'text-[#F5A623] bg-[#F5A623]/10' : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
