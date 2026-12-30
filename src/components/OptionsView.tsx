import { useEffect, useState } from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import {
  DEFAULT_OPTIONS,
  KEYBIND_PRESETS,
  formatKeyCode,
  type EngineOptions,
  type KeyBinds,
} from '../types/codename';
import { sharedAudioEngine } from '../engine/audioEngine';

interface OptionsViewProps {
  options: EngineOptions;
  onChange: (next: EngineOptions) => void;
  onBack?: () => void;
}

type OptionsTab = 'gameplay' | 'audio' | 'visuals' | 'controls';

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
    <div className="flex items-center justify-between gap-6 py-4 border-b border-white/8">
      <div>
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="mt-0.5 text-xs text-slate-400">{description}</div>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => {
          sharedAudioEngine.playMenuSfx('scroll');
          onToggle(!checked);
        }}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[#F5A623]' : 'bg-[#2A3142]'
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
    <div className="py-4 border-b border-white/8">
      <div className="flex items-center justify-between gap-4 mb-2">
        <div>
          <div className="text-sm font-medium text-white">{label}</div>
          <div className="mt-0.5 text-xs text-slate-400">{description}</div>
        </div>
        <span className="font-mono-tabular text-sm font-semibold text-[#F5A623]">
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
        className="w-full accent-[#F5A623] cursor-pointer"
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

export function OptionsView({ options, onChange, onBack }: OptionsViewProps) {
  const [tab, setTab] = useState<OptionsTab>('gameplay');
  const [listeningKey, setListeningKey] = useState<keyof KeyBinds | null>(null);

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

  const update = <K extends keyof EngineOptions>(key: K, val: EngineOptions[K]) => {
    onChange({ ...options, [key]: val });
  };

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display italic text-5xl font-extrabold uppercase tracking-tight text-white">
            Options
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Changes are saved automatically to your browser.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold uppercase text-[#0E1015] hover:bg-[#FFB740]"
            >
              Return to Game
            </button>
          )}
          <button
            onClick={() => {
              sharedAudioEngine.playMenuSfx('cancel');
              onChange({ ...DEFAULT_OPTIONS, keyBinds: { ...DEFAULT_OPTIONS.keyBinds } });
            }}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#161A24] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="mt-6 flex flex-wrap gap-1.5 rounded-lg bg-[#151822] p-1 border border-white/8">
        {(
          [
            { id: 'gameplay', label: 'Gameplay' },
            { id: 'audio', label: 'Audio' },
            { id: 'visuals', label: 'Visuals' },
            { id: 'controls', label: 'Controls' },
          ] as { id: OptionsTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => {
              sharedAudioEngine.playMenuSfx('scroll');
              setTab(item.id);
              setListeningKey(null);
            }}
            className={`flex-1 rounded-md px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${
              tab === item.id
                ? 'bg-[#F5A623] text-[#0E1015]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-6 rounded-xl border border-white/10 bg-[#161A24] px-6 py-2">
        {tab === 'gameplay' && (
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

        {tab === 'audio' && (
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
                  className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10 shrink-0"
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

        {tab === 'visuals' && (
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
              description="Display live frame rate in the top-right corner of the gameplay screen."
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

        {tab === 'controls' && (
          <div className="py-2">
            <div className="flex flex-wrap items-center justify-between gap-3 py-4 border-b border-white/8">
              <div>
                <div className="text-sm font-medium text-white">Quick Presets</div>
                <div className="text-xs text-slate-400">Apply a standard rhythm layout in one click.</div>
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
                    className="rounded-md border border-white/10 bg-[#0E1015] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#F5A623] hover:text-[#F5A623]"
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
                  className="flex items-center justify-between py-4 border-b border-white/8 last:border-b-0"
                >
                  <span className="text-sm font-medium text-white">{item.label}</span>
                  <button
                    onClick={() => setListeningKey(isListening ? null : item.key)}
                    className={`min-w-[110px] rounded-md border px-4 py-2 font-mono text-xs font-bold transition-colors ${
                      isListening
                        ? 'border-[#F5A623] bg-[#F5A623]/20 text-[#F5A623]'
                        : 'border-white/15 bg-[#0E1015] text-white hover:border-white/35'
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
  );
}
