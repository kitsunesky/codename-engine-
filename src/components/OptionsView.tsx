import { useEffect, useState } from 'react';
import { ArrowLeft, RotateCcw, Volume2 } from 'lucide-react';
import {
  DEFAULT_OPTIONS,
  KEYBIND_PRESETS,
  formatKeyCode,
  type EngineOptions,
  type KeyBinds,
} from '../types/codename';
import { MENU_BG_BLUE_URL } from '../data/gameAssets';
import { sharedAudioEngine } from '../engine/audioEngine';
import { CodenameCornerHud } from './CodenameCornerHud';

export type OptionsCategory = 'controls' | 'gameplay' | 'visuals' | 'audio';

interface OptionsViewProps {
  options: EngineOptions;
  initialCategory?: OptionsCategory | null;
  onChange: (next: EngineOptions) => void;
  onBack: () => void;
  returnLabel?: string;
}

const CATEGORIES: { id: OptionsCategory; label: string; desc: string }[] = [
  { id: 'controls', label: 'CONTROLS', desc: 'Remap note keys, pause, restart, or apply quick presets.' },
  { id: 'gameplay', label: 'GAMEPLAY >', desc: 'Downscroll, middlescroll, ghost tapping, speed, offset, and modes.' },
  { id: 'visuals', label: 'APPEARANCE >', desc: 'Lane underlay, camera beat zoom, judgements, FPS, and flashing effects.' },
  { id: 'audio', label: 'AUDIO >', desc: 'Master, instrumental, vocal stems, hitsounds, and menu SFX.' },
];

function ToggleRow({
  label,
  description,
  checked,
  onToggle,
}: {
  label: string;
  description: string;
  checked: boolean;
  onToggle: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-6 py-4 border-b border-white/12">
      <div>
        <div className="font-mono text-sm font-bold text-white">{label}</div>
        <div className="mt-0.5 text-xs text-white/65">{description}</div>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => {
          sharedAudioEngine.playMenuSfx('scroll');
          onToggle(!checked);
        }}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors cursor-pointer ${
          checked ? 'bg-[#F5A623]' : 'bg-white/20'
        }`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'left-6' : 'left-1'
          }`}
        />
      </button>
    </div>
  );
}

function SliderRow({
  label,
  description,
  value,
  min,
  max,
  step,
  formatValue,
  onChange,
}: {
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formatValue: (v: number) => string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="py-4 border-b border-white/12">
      <div className="flex items-center justify-between gap-4 mb-2">
        <div>
          <div className="font-mono text-sm font-bold text-white">{label}</div>
          <div className="mt-0.5 text-xs text-white/65">{description}</div>
        </div>
        <span className="font-mono-tabular text-sm font-bold text-[#FACC15]">
          {formatValue(value)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-[#FACC15] cursor-pointer"
      />
    </div>
  );
}

const KEYBIND_ACTIONS: { key: keyof KeyBinds; label: string }[] = [
  { key: 'left', label: 'Left Note' },
  { key: 'down', label: 'Down Note' },
  { key: 'up', label: 'Up Note' },
  { key: 'right', label: 'Right Note' },
  { key: 'pause', label: 'Pause / Resume' },
  { key: 'restart', label: 'Quick Restart' },
];

export function OptionsView({
  options,
  initialCategory = null,
  onChange,
  onBack,
  returnLabel = 'Back',
}: OptionsViewProps) {
  const [activeCat, setActiveCat] = useState<OptionsCategory | null>(initialCategory);
  const [selectedIdx, setSelectedIdx] = useState(() => {
    if (!initialCategory) return 0;
    const found = CATEGORIES.findIndex((c) => c.id === initialCategory);
    return found >= 0 ? found : 0;
  });
  const [listeningKey, setListeningKey] = useState<keyof KeyBinds | null>(null);

  useEffect(() => {
    setActiveCat(initialCategory);
  }, [initialCategory]);

  // Listening for key rebind
  useEffect(() => {
    if (!listeningKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape' && listeningKey !== 'pause') {
        setListeningKey(null);
        return;
      }
      onChange({
        ...options,
        keyBinds: {
          ...options.keyBinds,
          [listeningKey]: e.code,
        },
      });
      sharedAudioEngine.playMenuSfx('confirm');
      setListeningKey(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningKey, onChange, options]);

  // Keyboard navigation across category menu / Esc back
  useEffect(() => {
    if (listeningKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('cancel');
        if (activeCat) {
          setActiveCat(null);
        } else {
          onBack();
        }
        return;
      }

      if (activeCat !== null) return;

      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('scroll');
        setSelectedIdx((prev) => (prev - 1 + CATEGORIES.length) % CATEGORIES.length);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('scroll');
        setSelectedIdx((prev) => (prev + 1) % CATEGORIES.length);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        sharedAudioEngine.playMenuSfx('confirm');
        setActiveCat(CATEGORIES[selectedIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCat, listeningKey, onBack, selectedIdx]);

  const update = <K extends keyof EngineOptions>(key: K, val: EngineOptions[K]) => {
    onChange({ ...options, [key]: val });
  };

  const activeCategoryMeta = activeCat ? CATEGORIES.find((c) => c.id === activeCat) : null;
  const headerPath = activeCategoryMeta
    ? `Options Menu > ${activeCategoryMeta.label.replace(' >', '')}`
    : 'Options Menu >';
  const headerSub = activeCategoryMeta
    ? activeCategoryMeta.desc
    : CATEGORIES[selectedIdx]?.desc || 'Select a category to continue.';

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#1D1533] select-none">
      {/* Full-bleed Codename Engine purple/blue sketchy background */}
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

      {/* Top Translucent Black Header Strip matching Codename Engine Options screenshot */}
      <header className="relative z-20 flex w-full flex-wrap items-center justify-between gap-4 bg-black/62 px-6 sm:px-10 pt-10 pb-4 backdrop-blur-[1px]">
        <div>
          <h1 className="font-mono text-[clamp(1.6rem,3vw,2.35rem)] font-bold text-white leading-tight">
            {headerPath}
          </h1>
          <p className="mt-1 font-mono text-xs sm:text-sm text-white/80">
            {headerSub}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {activeCat && (
            <button
              type="button"
              onClick={() => {
                sharedAudioEngine.playMenuSfx('cancel');
                setActiveCat(null);
                setListeningKey(null);
              }}
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-black/50 px-3.5 py-2 font-mono text-xs font-bold text-white hover:bg-black/75 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Categories
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              sharedAudioEngine.playMenuSfx('cancel');
              onChange({ ...DEFAULT_OPTIONS, keyBinds: { ...DEFAULT_OPTIONS.keyBinds } });
            }}
            className="inline-flex items-center gap-1.5 rounded border border-white/20 bg-black/45 px-3.5 py-2 font-mono text-xs font-medium text-white/85 hover:text-white hover:bg-black/70 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => {
              sharedAudioEngine.playMenuSfx('cancel');
              onBack();
            }}
            className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/15 px-3.5 py-2 font-mono text-xs font-bold text-white hover:bg-white/25 cursor-pointer"
          >
            {returnLabel} [ESC]
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {activeCat === null ? (
        <main className="relative z-10 flex min-h-[calc(100vh-140px)] flex-col items-start justify-center gap-4 px-8 sm:px-20 py-10">
          {CATEGORIES.map((cat, idx) => {
            const isSelected = idx === selectedIdx;
            const offsetX = idx * 28 + (isSelected ? 34 : 0);
            return (
              <button
                key={cat.id}
                type="button"
                onMouseEnter={() => {
                  if (idx !== selectedIdx) {
                    sharedAudioEngine.playMenuSfx('scroll');
                    setSelectedIdx(idx);
                  }
                }}
                onClick={() => {
                  sharedAudioEngine.playMenuSfx('confirm');
                  setActiveCat(cat.id);
                }}
                style={{ transform: `translateX(${offsetX}px)` }}
                className={`cursor-pointer bg-transparent border-0 uppercase leading-none text-left transition-transform duration-120 ${
                  isSelected
                    ? 'fnf-alphabet text-[clamp(2.5rem,5.2vw,4.3rem)]'
                    : 'fnf-alphabet-dim hover:opacity-80 text-[clamp(2.15rem,4.5vw,3.75rem)]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </main>
      ) : (
        <main className="relative z-10 mx-auto max-w-3xl px-6 py-8">
          <div className="rounded-lg bg-black/62 px-6 py-2 backdrop-blur-[2px] border border-white/15">
            {activeCat === 'gameplay' && (
              <div>
                <ToggleRow
                  label="Downscroll"
                  description="Notes travel downward toward receptors near the bottom of the stage."
                  checked={options.downscroll}
                  onToggle={(v) => update('downscroll', v)}
                />
                <ToggleRow
                  label="Middlescroll"
                  description="Centers your notes and hides the opponent strumline for focused reading."
                  checked={options.middlescroll}
                  onToggle={(v) => update('middlescroll', v)}
                />
                <ToggleRow
                  label="Ghost Tapping"
                  description="Pressing a key with no nearby note will not deduct score or health."
                  checked={options.ghostTapping}
                  onToggle={(v) => update('ghostTapping', v)}
                />
                <ToggleRow
                  label="Override Chart Scroll Speed"
                  description="Use a fixed scroll speed across every chart instead of the chart's value."
                  checked={options.overrideScrollSpeed}
                  onToggle={(v) => update('overrideScrollSpeed', v)}
                />
                {options.overrideScrollSpeed && (
                  <SliderRow
                    label="Custom Scroll Speed"
                    description="Higher values space notes further apart visually."
                    value={options.scrollSpeed}
                    min={1.4}
                    max={4.5}
                    step={0.05}
                    formatValue={(v) => `${v.toFixed(2)}x`}
                    onChange={(v) => update('scrollSpeed', v)}
                  />
                )}
                <SliderRow
                  label="Audio Offset"
                  description="Shift timing calibration in milliseconds (positive if audio feels early)."
                  value={options.audioOffsetMs}
                  min={-200}
                  max={200}
                  step={5}
                  formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)} ms`}
                  onChange={(v) => update('audioOffsetMs', v)}
                />
                <ToggleRow
                  label="Botplay"
                  description="Automatically hits every note cleanly for chart previewing."
                  checked={options.botplay}
                  onToggle={(v) => update('botplay', v)}
                />
                <ToggleRow
                  label="Practice / No-Fail"
                  description="Prevents game over when health hits zero."
                  checked={options.noFail}
                  onToggle={(v) => update('noFail', v)}
                />
                <ToggleRow
                  label="Opponent Mode"
                  description="Play the opponent's strumline instead of the player side."
                  checked={options.opponentMode}
                  onToggle={(v) => update('opponentMode', v)}
                />
              </div>
            )}

            {activeCat === 'audio' && (
              <div>
                <SliderRow
                  label="Master Volume"
                  description="Controls overall engine output across music, stems, and SFX."
                  value={options.masterVolume}
                  min={0}
                  max={1}
                  step={0.02}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => update('masterVolume', v)}
                />
                <SliderRow
                  label="Instrumental Volume"
                  description="Adjusts the backing track (Inst stem) volume."
                  value={options.instVolume}
                  min={0}
                  max={1}
                  step={0.02}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => update('instVolume', v)}
                />
                <SliderRow
                  label="Voices Volume"
                  description="Adjusts the character vocal stems (Voices / Voices-Player / Voices-Opponent)."
                  value={options.voicesVolume}
                  min={0}
                  max={1}
                  step={0.02}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => update('voicesVolume', v)}
                />
                <ToggleRow
                  label="Note Hitsounds"
                  description="Play a crisp percussive click on every hit note."
                  checked={options.hitsoundEnabled}
                  onToggle={(v) => update('hitsoundEnabled', v)}
                />
                {options.hitsoundEnabled && (
                  <div className="flex items-center gap-4">
                    <div className="flex-1">
                      <SliderRow
                        label="Hitsound Volume"
                        description="Level for note confirmation clicks."
                        value={options.hitsoundVolume}
                        min={0.05}
                        max={1}
                        step={0.05}
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        onChange={(v) => update('hitsoundVolume', v)}
                      />
                    </div>
                    <button
                      onClick={() => sharedAudioEngine.playHitsound()}
                      className="flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-3 py-2 text-xs font-mono text-white hover:bg-white/20 shrink-0 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Test
                    </button>
                  </div>
                )}
                <ToggleRow
                  label="Menu Sound Effects"
                  description="Scroll ticks, confirmation chimes, and countdown cues."
                  checked={options.menuSfxEnabled}
                  onToggle={(v) => update('menuSfxEnabled', v)}
                />
              </div>
            )}

            {activeCat === 'visuals' && (
              <div>
                <SliderRow
                  label="Lane Underlay Opacity"
                  description="Darkens the area directly behind notes so arrows stand out over bright stages."
                  value={options.laneUnderlayOpacity}
                  min={0}
                  max={0.9}
                  step={0.05}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => update('laneUnderlayOpacity', v)}
                />
                <SliderRow
                  label="Camera Beat Zoom"
                  description="Strength of the rhythmic stage camera bump on every beat."
                  value={options.beatZoomIntensity}
                  min={0}
                  max={2}
                  step={0.1}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => update('beatZoomIntensity', v)}
                />
                <ToggleRow
                  label="Show Judgement Popups"
                  description="Display SICK!, GOOD, BAD, MISS and combo counters during play."
                  checked={options.showJudgements}
                  onToggle={(v) => update('showJudgements', v)}
                />
                <ToggleRow
                  label="Show FPS Counter"
                  description="Display live frame rate in the top-left corner of the gameplay screen."
                  checked={options.showFps}
                  onToggle={(v) => update('showFps', v)}
                />
                <ToggleRow
                  label="Flashing Effects"
                  description="Toggle intense hit flashes and lighting pulses."
                  checked={options.flashingLights}
                  onToggle={(v) => update('flashingLights', v)}
                />
              </div>
            )}

            {activeCat === 'controls' && (
              <div className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-3 py-4 border-b border-white/12">
                  <div>
                    <div className="font-mono text-sm font-bold text-white">Quick Presets</div>
                    <div className="text-xs text-white/65">Apply a standard rhythm layout in one click.</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {(
                      [
                        { id: 'arrows', label: 'Arrow Keys' },
                        { id: 'wasd', label: 'WASD' },
                        { id: 'dfjk', label: 'DFJK' },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        onClick={() => {
                          sharedAudioEngine.playMenuSfx('confirm');
                          onChange({
                            ...options,
                            keyBinds: { ...options.keyBinds, ...KEYBIND_PRESETS[preset.id] },
                          });
                        }}
                        className="rounded border border-white/25 bg-black/50 px-3 py-1.5 font-mono text-xs font-bold text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {KEYBIND_ACTIONS.map((item) => {
                  const isListening = listeningKey === item.key;
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between py-4 border-b border-white/12 last:border-b-0"
                    >
                      <span className="font-mono text-sm font-bold text-white">{item.label}</span>
                      <button
                        onClick={() => setListeningKey(isListening ? null : item.key)}
                        className={`min-w-[120px] rounded border px-4 py-2 font-mono text-xs font-bold transition-colors cursor-pointer ${
                          isListening
                            ? 'border-[#FACC15] bg-[#FACC15]/25 text-[#FACC15]'
                            : 'border-white/25 bg-black/60 text-white hover:border-white/50'
                        }`}
                      >
                        {isListening ? 'Press key...' : formatKeyCode(options.keyBinds[item.key])}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
