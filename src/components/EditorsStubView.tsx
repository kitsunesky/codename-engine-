import { useState } from 'react';
import { Code2, Layers, Music2, Sparkles, UserSquare2 } from 'lucide-react';
import type { CodenameChart, EditorTabId, SongEntry } from '../types/codename';
import type {
  RuntimeCharacterAsset,
  RuntimeStageAsset,
  RuntimeWeekAsset,
} from '../types/codenameXml';
import { sharedAudioEngine } from '../engine/audioEngine';
import { ChartEditorView, type EditorDraftState } from './ChartEditorView';
import { CharacterEditorView } from './CharacterEditorView';
import { StageEditorView } from './StageEditorView';
import { MENU_BG_EDITORS_URL } from '../data/gameAssets';

interface EditorMeta {
  id: EditorTabId;
  label: string;
  headline: string;
  summary: string;
  plannedTools: string[];
  icon: typeof Music2;
}

const EDITOR_TABS: EditorMeta[] = [
  {
    id: 'chart',
    label: 'Chart Editor',
    headline: 'StrumLine & Event Sequencer',
    summary:
      'Snap-to-grid note authoring, multi-strumline support, waveform scrubbers, sustain dragging, and live playtest syncing directly inside the browser.',
    plannedTools: [
      '4-lane and custom-key strumLine grid',
      'Audio waveform overlay with BPM snapping',
      'Camera Movement & BPM Change event markers',
      'Direct Codename Engine JSON export',
    ],
    icon: Music2,
  },
  {
    id: 'character',
    label: 'Character Editor',
    headline: 'XML & Sparrow Spritesheet Workshop',
    summary: 'Inspect character.xml definitions and animate Sparrow .png + .xml atlases live.',
    plannedTools: [],
    icon: UserSquare2,
  },
  {
    id: 'stage',
    label: 'Stage Editor',
    headline: 'Stage XML Parallax Builder',
    summary: 'Inspect stage.xml layers, textures, scroll factors, and character spawn anchors.',
    plannedTools: [],
    icon: Layers,
  },
  {
    id: 'alphabet',
    label: 'Alphabet Editor',
    headline: 'Bitmap Font & Kerning Tool',
    summary:
      'Tune arcade bitmap font glyph spacing, baseline shifts, and bold/regular atlas presets used by Freeplay and menus.',
    plannedTools: [
      'Live glyph preview strip',
      'Per-character X/Y kerning offsets',
      'Atlas texture slicing inspector',
    ],
    icon: Code2,
  },
  {
    id: 'modchart',
    label: 'Modchart',
    headline: 'Timeline Transforms & Shaders',
    summary:
      'Author beat-synced receptor motion paths, wave sweeps, perspective tilts, and safe visual script cues for custom charts.',
    plannedTools: [
      'Keyframe curve editor for strum positions',
      'Beat-synced zoom and rotation macros',
      'Instant sandbox preview playback',
    ],
    icon: Sparkles,
  },
];

interface EditorsStubViewProps {
  songs: SongEntry[];
  editorDraft: EditorDraftState | null;
  onEditorDraftChange: (draft: EditorDraftState) => void;
  onPlaytestChart: (song: SongEntry, difficulty: string, chart: CodenameChart, draft: EditorDraftState) => void;
  characters: RuntimeCharacterAsset[];
  stages: RuntimeStageAsset[];
  weeks: RuntimeWeekAsset[];
  activeOpponentCharId: string | null;
  activePlayerCharId: string | null;
  activeGfCharId: string | null;
  activeStageId: string | null;
  onAssignOpponent: (id: string | null) => void;
  onAssignPlayer: (id: string | null) => void;
  onAssignGf: (id: string | null) => void;
  onAssignStage: (id: string | null) => void;
  onAssetsChanged: () => Promise<void>;
}

export function EditorsStubView({
  songs,
  editorDraft,
  onEditorDraftChange,
  onPlaytestChart,
  characters,
  stages,
  weeks,
  activeOpponentCharId,
  activePlayerCharId,
  activeGfCharId,
  activeStageId,
  onAssignOpponent,
  onAssignPlayer,
  onAssignGf,
  onAssignStage,
  onAssetsChanged,
}: EditorsStubViewProps) {
  const [activeTab, setActiveTab] = useState<EditorTabId>('chart');
  const current = EDITOR_TABS.find((t) => t.id === activeTab) || EDITOR_TABS[0];
  const Icon = current.icon;

  return (
    <div className="relative min-h-[calc(100vh-65px)] overflow-hidden">
      {/* Authentic Codename Engine Editors background */}
      <img
        src={MENU_BG_EDITORS_URL}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover object-center opacity-55"
      />
      <div className="pointer-events-none fixed inset-0 bg-[#0B0D12]/55" />

      <main className="relative z-10 mx-auto max-w-6xl px-6 py-10">
      <div className="border-b border-white/10 pb-6">
        <h1 className="font-display italic text-5xl font-extrabold uppercase tracking-tight text-white">
          Editors
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Author charts, events, characters with Sparrow offset dragging, and parallax stages directly in the browser.
        </p>
      </div>

      {/* Editor Tabs */}
      <div className="mt-6 flex flex-wrap gap-1.5 rounded-lg bg-[#151822] p-1 border border-white/8">
        {EDITOR_TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              onClick={() => {
                sharedAudioEngine.playMenuSfx('scroll');
                setActiveTab(tab.id);
              }}
              className={`rounded-md px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                active ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'chart' ? (
        <div className="mt-8">
          <ChartEditorView
            songs={songs}
            initialDraft={editorDraft}
            onDraftChange={onEditorDraftChange}
            onPlaytest={onPlaytestChart}
          />
        </div>
      ) : activeTab === 'character' ? (
        <div className="mt-8">
          <CharacterEditorView
            characters={characters}
            activeOpponentCharId={activeOpponentCharId}
            activePlayerCharId={activePlayerCharId}
            activeGfCharId={activeGfCharId}
            onAssignOpponent={onAssignOpponent}
            onAssignPlayer={onAssignPlayer}
            onAssignGf={onAssignGf}
            onAssetsChanged={onAssetsChanged}
          />
        </div>
      ) : activeTab === 'stage' ? (
        <div className="mt-8">
          <StageEditorView
            stages={stages}
            activeStageId={activeStageId}
            onAssignStage={onAssignStage}
            onAssetsChanged={onAssetsChanged}
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch rounded-xl border border-white/10 bg-[#161A24] p-8">
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 text-[#F5A623]">
                <Icon className="h-5 w-5" />
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Planned Workspace · Stubbed
                </span>
              </div>
              <h2 className="mt-3 font-display italic text-4xl font-extrabold uppercase tracking-tight text-white">
                {current.headline}
              </h2>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed max-w-lg">
                {current.summary}
              </p>

              <ul className="mt-6 space-y-2.5 text-sm text-slate-300">
                {current.plannedTools.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#F5A623] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="mt-8 text-xs text-slate-500">
              This editor tab is stubbed for a later step.
            </p>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-between rounded-lg border border-dashed border-white/15 bg-[#0E1015] p-6">
            <div className="flex items-center justify-between border-b border-white/8 pb-3 text-xs text-slate-500">
              <span>{current.label} Canvas Layout</span>
              <span className="font-mono-tabular">1280 × 720</span>
            </div>

            <div className="my-6 flex flex-1 items-end">
              <div className="flex h-44 w-full items-center justify-center rounded border border-white/5 bg-white/[0.02] text-xs text-slate-500">
                Interactive {current.label} viewport coming in a future step
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-white/8">
              <div className="h-full w-1/4 rounded-full bg-[#F5A623]/45" />
            </div>
          </div>
        </div>
      )}
      </main>
    </div>
  );
}
