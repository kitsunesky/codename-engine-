import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileJson,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  Copy,
  Eye,
  X,
  Volume2,
} from 'lucide-react';
import {
  LANE_COLORS,
  type CodenameChart,
  type CodenameEvent,
  type CodenameMeta,
  type CodenameNote,
  type LaneDirection,
  type SongEntry,
} from '../types/codename';
import { EVENT_ICON_URLS, getEventIconUrl } from '../data/gameAssets';
import { sharedAudioEngine } from '../engine/audioEngine';
import { formatTimeMs } from '../engine/rhythmCore';

export interface EditorDraftState {
  songId: string;
  difficulty: string;
  meta: CodenameMeta;
  chart: CodenameChart;
}

interface ChartEditorViewProps {
  songs: SongEntry[];
  initialDraft?: EditorDraftState | null;
  onDraftChange: (draft: EditorDraftState) => void;
  onPlaytest: (song: SongEntry, difficulty: string, chart: CodenameChart, draft: EditorDraftState) => void;
}

interface SelectedNoteRef {
  strumIndex: number; // 0 = opp, 1 = player
  noteIndex: number;
}

const EVENT_PRESETS = [
  { name: 'Camera Movement', defaultParams: [1], label: 'Camera Movement' },
  { name: 'Camera Position', defaultParams: [0, 0], label: 'Camera Position' },
  { name: 'Camera Zoom', defaultParams: [1.05, 4, 'CLASSIC', 'InOut', 'direct'], label: 'Camera Zoom' },
  { name: 'Add Camera Zoom', defaultParams: [0.04, 0.03], label: 'Add Camera Zoom' },
  { name: 'Camera Bop', defaultParams: [1.0], label: 'Camera Bop' },
  { name: 'Camera Modulo Change', defaultParams: [4, 1], label: 'Camera Modulo Change' },
  { name: 'Camera Flash', defaultParams: [true, '#FFFFFF', 16], label: 'Camera Flash' },
  { name: 'BPM Change', defaultParams: [128], label: 'BPM Change' },
  { name: 'BPM Change Start', defaultParams: [120], label: 'BPM Change Start' },
  { name: 'Time Signature Change', defaultParams: [4, 4], label: 'Time Signature Change' },
  { name: 'Scroll Speed Change', defaultParams: [3.0, 2], label: 'Scroll Speed Change' },
  { name: 'Play Animation', defaultParams: [0, 'hey', true], label: 'Play Animation' },
  { name: 'Alt Animation Toggle', defaultParams: [0, true], label: 'Alt Animation Toggle' },
  { name: 'HScript Call', defaultParams: ['myFunc', ''], label: 'HScript Call' },
] as const;

const EVENT_COLORS: Record<string, string> = {
  'Camera Movement': '#00C8E6',
  'Camera Position': '#38BDF8',
  'Camera Zoom': '#22D3EE',
  'Add Camera Zoom': '#12E25A',
  'Camera Bop': '#FACC15',
  'Camera Modulo Change': '#FB923C',
  'Camera Flash': '#F87171',
  'BPM Change': '#F5A623',
  'BPM Change Start': '#60A5FA',
  'Time Signature Change': '#A3E635',
  'Scroll Speed Change': '#2DD4BF',
  'Play Animation': '#E879F9',
  'Alt Animation Toggle': '#C084FC',
  'HScript Call': '#94A3B8',
};

function cloneChart(c: CodenameChart): CodenameChart {
  return {
    ...c,
    noteTypes: c.noteTypes ? [...c.noteTypes] : [],
    events: (c.events || []).map((e) => ({ ...e, params: [...e.params] })),
    strumLines: c.strumLines.map((sl) => ({
      ...sl,
      characters: sl.characters ? [...sl.characters] : [],
      notes: sl.notes.map((n) => ({ ...n })),
    })),
  };
}

function downloadJson(filename: string, obj: unknown): void {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const ARROW_ROT: Record<LaneDirection, number> = {
  0: Math.PI,
  1: Math.PI / 2,
  2: -Math.PI / 2,
  3: 0,
};

function drawEditorArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  lane: LaneDirection,
  selected: boolean,
  alpha = 1,
): void {
  const col = LANE_COLORS[lane];
  const r = size * 0.44;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(ARROW_ROT[lane]);
  ctx.beginPath();
  ctx.moveTo(r * 0.96, 0);
  ctx.lineTo(r * 0.08, -r * 0.88);
  ctx.lineTo(-r * 0.22, -r * 0.56);
  ctx.lineTo(r * 0.14, -r * 0.25);
  ctx.lineTo(-r * 0.86, -r * 0.25);
  ctx.lineTo(-r * 0.86, r * 0.25);
  ctx.lineTo(r * 0.14, r * 0.25);
  ctx.lineTo(-r * 0.22, r * 0.56);
  ctx.lineTo(r * 0.08, r * 0.88);
  ctx.closePath();
  ctx.fillStyle = col.main;
  ctx.fill();
  ctx.strokeStyle = selected ? '#FFFFFF' : '#0B0D12';
  ctx.lineWidth = selected ? 3 : 2;
  ctx.stroke();
  ctx.restore();
}

export function ChartEditorView({
  songs,
  initialDraft,
  onDraftChange,
  onPlaytest,
}: ChartEditorViewProps) {
  const firstSong = songs[0];
  const defaultDiff = firstSong?.charts.normal
    ? 'normal'
    : Object.keys(firstSong?.charts || {})[0] || 'hard';

  const [sourceSongId, setSourceSongId] = useState<string>(initialDraft?.songId || firstSong?.id || 'blank');
  const [difficulty, setDifficulty] = useState<string>(initialDraft?.difficulty || defaultDiff);
  const [meta, setMeta] = useState<CodenameMeta>(() =>
    initialDraft
      ? { ...initialDraft.meta }
      : firstSong
        ? { ...firstSong.meta }
        : {
            name: 'new-track',
            displayName: 'New Track',
            bpm: 120,
            beatsPerMeasure: 4,
            stepsPerBeat: 4,
            needsVoices: true,
            color: '#F5A623',
            difficulties: ['hard'],
            opponentModeAllowed: true,
          },
  );
  const [chart, setChart] = useState<CodenameChart>(() =>
    initialDraft
      ? cloneChart(initialDraft.chart)
      : firstSong?.charts[defaultDiff]
        ? cloneChart(firstSong.charts[defaultDiff])
        : {
            codenameChart: true,
            scrollSpeed: 2.6,
            stage: 'neon_alley',
            noteTypes: [],
            events: [{ name: 'Camera Movement', time: 0, params: [0] }],
            strumLines: [
              { characters: ['dad'], type: 0, position: 'dad', visible: true, notes: [] },
              { characters: ['bf'], type: 1, position: 'boyfriend', visible: true, notes: [] },
            ],
          },
  );

  // Undo / redo history
  const [undoStack, setUndoStack] = useState<CodenameChart[]>([]);
  const [redoStack, setRedoStack] = useState<CodenameChart[]>([]);

  // Inspector tabs & selection
  const [inspectorTab, setInspectorTab] = useState<'note' | 'event' | 'song'>('event');
  const [selectedNote, setSelectedNote] = useState<SelectedNoteRef | null>(null);
  const [selectedEventIdx, setSelectedEventIdx] = useState<number | null>(null);
  const [customParamsText, setCustomParamsText] = useState<string>('');
  const [showJsonModal, setShowJsonModal] = useState<'chart' | 'meta' | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Playback & grid view controls
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [durationMs, setDurationMs] = useState(40000);
  const [audioReady, setAudioReady] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [hitsoundOnPlay, setHitsoundOnPlay] = useState(true);
  const [snapDiv, setSnapDiv] = useState<number>(16); // 16 = 1/16 note steps per measure
  const [stepPx, setStepPx] = useState<number>(30);
  const [scrollTopPx, setScrollTopPx] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverRef = useRef<{ col: number; timeMs: number } | null>(null);
  const dragPlaceRef = useRef<{
    strumIndex: number;
    lane: LaneDirection;
    startTimeMs: number;
    noteIndex: number;
  } | null>(null);
  const isPlayingRef = useRef(false);
  const playheadRef = useRef(0);
  const chartRef = useRef(chart);
  const metaRef = useRef(meta);
  const lastSoundTimeRef = useRef(-1);
  const selectedNoteRef = useRef<SelectedNoteRef | null>(null);
  const selectedEventRef = useRef<number | null>(null);
  const eventIconsRef = useRef<Record<string, HTMLImageElement>>({});

  isPlayingRef.current = isPlaying;
  playheadRef.current = playheadMs;
  chartRef.current = chart;
  metaRef.current = meta;
  selectedNoteRef.current = selectedNote;
  selectedEventRef.current = selectedEventIdx;

  // Preload all 15 Codename Engine event icon PNGs for canvas drawing
  useEffect(() => {
    for (const [name, url] of Object.entries(EVENT_ICON_URLS)) {
      const img = new Image();
      img.onload = () => {
        eventIconsRef.current[name] = img;
      };
      img.src = url;
    }
  }, []);

  // Keep parent draft synchronized so Live Playtest -> Back to Editor keeps edits
  useEffect(() => {
    onDraftChange({ songId: sourceSongId, difficulty, meta, chart });
  }, [chart, difficulty, meta, onDraftChange, sourceSongId]);

  const activeSongEntry = useMemo(
    () => songs.find((s) => s.id === sourceSongId) || null,
    [songs, sourceSongId],
  );

  // Sync custom event params text box when selection changes
  useEffect(() => {
    if (selectedEventIdx !== null && chart.events?.[selectedEventIdx]) {
      setCustomParamsText(JSON.stringify(chart.events[selectedEventIdx].params));
    }
  }, [selectedEventIdx, chart.events]);

  const bpm = Math.max(30, Math.min(400, meta.bpm || 120));
  const beatsPerMeasure = meta.beatsPerMeasure || 4;
  const stepMs = (60 / bpm / (snapDiv / beatsPerMeasure)) * 1000;
  const baseSixteenthMs = (60 / bpm / 4) * 1000;
  const pxPerMs = stepPx / baseSixteenthMs;

  // Total timeline duration from audio or last note + 4 measures
  const maxChartMs = useMemo(() => {
    let maxT = 0;
    for (const sl of chart.strumLines) {
      for (const n of sl.notes) maxT = Math.max(maxT, n.time + n.sLen);
    }
    for (const ev of chart.events || []) maxT = Math.max(maxT, ev.time);
    return Math.max(durationMs, maxT + baseSixteenthMs * 32, 32000);
  }, [baseSixteenthMs, chart.events, chart.strumLines, durationMs]);

  // Commit chart change with undo snapshot
  const mutateChart = useCallback(
    (updater: (draft: CodenameChart) => void, recordUndo = true) => {
      setChart((prev) => {
        if (recordUndo) {
          setUndoStack((u) => [...u.slice(-29), cloneChart(prev)]);
          setRedoStack([]);
        }
        const next = cloneChart(prev);
        updater(next);
        for (const sl of next.strumLines) {
          sl.notes.sort((a, b) => a.time - b.time || a.id - b.id);
        }
        if (next.events) {
          next.events.sort((a, b) => a.time - b.time);
        }
        return next;
      });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setRedoStack((r) => [...r, cloneChart(chartRef.current)]);
      setChart(previous);
      setSelectedNote(null);
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u, cloneChart(chartRef.current)]);
      setChart(next);
      setSelectedNote(null);
      return r.slice(0, -1);
    });
  }, []);

  // Load audio for the currently selected source song
  const loadAudioForSong = useCallback(
    async (song: SongEntry | null, targetChart: CodenameChart) => {
      sharedAudioEngine.stop();
      setIsPlaying(false);
      setAudioReady(false);
      if (!song) return;
      setAudioLoading(true);
      try {
        const res = await sharedAudioEngine.loadSong(song, targetChart);
        setDurationMs(res.durationMs);
        setAudioReady(res.hasAudio);
      } catch {
        setAudioReady(false);
      } finally {
        setAudioLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadAudioForSong(activeSongEntry, chartRef.current);
    return () => {
      sharedAudioEngine.stop();
    };
  }, [activeSongEntry, loadAudioForSong]);

  // Switch loaded song + difficulty
  const handleLoadSong = (songId: string, diffOverride?: string) => {
    sharedAudioEngine.stop();
    setIsPlaying(false);
    setPlayheadMs(0);
    setScrollTopPx(0);
    setSelectedNote(null);
    setSelectedEventIdx(null);
    setUndoStack([]);
    setRedoStack([]);
    setSourceSongId(songId);

    if (songId === 'blank') {
      setDifficulty('hard');
      setMeta({
        name: 'new-track',
        displayName: 'New Track',
        bpm: 120,
        beatsPerMeasure: 4,
        stepsPerBeat: 4,
        needsVoices: true,
        color: '#F5A623',
        difficulties: ['hard'],
        opponentModeAllowed: true,
      });
      setChart({
        codenameChart: true,
        scrollSpeed: 2.6,
        stage: 'neon_alley',
        noteTypes: [],
        events: [{ name: 'Camera Movement', time: 0, params: [0] }],
        strumLines: [
          { characters: ['dad'], type: 0, position: 'dad', visible: true, notes: [] },
          { characters: ['bf'], type: 1, position: 'boyfriend', visible: true, notes: [] },
        ],
      });
      setDurationMs(40000);
      return;
    }

    const found = songs.find((s) => s.id === songId);
    if (!found) return;
    const avail = Object.keys(found.charts);
    const chosenDiff =
      diffOverride && found.charts[diffOverride]
        ? diffOverride
        : found.charts.normal
          ? 'normal'
          : avail[0] || 'hard';
    setDifficulty(chosenDiff);
    setMeta({ ...found.meta });
    setChart(cloneChart(found.charts[chosenDiff]));
  };

  const togglePlayback = useCallback(() => {
    sharedAudioEngine.unlock();
    if (isPlayingRef.current) {
      sharedAudioEngine.pause();
      setIsPlaying(false);
    } else {
      lastSoundTimeRef.current = playheadRef.current;
      if (audioReady) {
        sharedAudioEngine.startFrom(playheadRef.current);
      }
      setIsPlaying(true);
    }
  }, [audioReady]);

  // Keyboard shortcuts (Space play/pause, Ctrl+Z undo, Ctrl+Y redo, Delete note/event)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayback();
      } else if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
      } else if (e.code === 'Delete' || e.code === 'Backspace') {
        if (selectedNoteRef.current) {
          e.preventDefault();
          const sel = selectedNoteRef.current;
          mutateChart((d) => {
            d.strumLines[sel.strumIndex]?.notes.splice(sel.noteIndex, 1);
          });
          setSelectedNote(null);
        } else if (selectedEventRef.current !== null) {
          e.preventDefault();
          const evIdx = selectedEventRef.current;
          mutateChart((d) => {
            d.events?.splice(evIdx, 1);
          });
          setSelectedEventIdx(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo, mutateChart, togglePlayback]);

  // Playback animation loop + 60fps Canvas grid rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastNow = performance.now();

    const draw = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      // Advance playhead
      if (isPlayingRef.current) {
        const nextMs = audioReady
          ? sharedAudioEngine.getSongTimeMs()
          : playheadRef.current + dtSec * 1000;

        if (hitsoundOnPlay) {
          const prev = lastSoundTimeRef.current;
          for (const sl of chartRef.current.strumLines) {
            for (const n of sl.notes) {
              if (n.time > prev && n.time <= nextMs) {
                sharedAudioEngine.playHitsound();
              }
            }
          }
          lastSoundTimeRef.current = nextMs;
        }

        if (nextMs >= maxChartMs) {
          sharedAudioEngine.stop();
          setIsPlaying(false);
          setPlayheadMs(0);
          setScrollTopPx(0);
        } else {
          playheadRef.current = nextMs;
          setPlayheadMs(nextMs);
          // Smooth auto-scroll keeping playhead around 180px from top
          const y = nextMs * pxPerMs;
          const viewH = canvas.clientHeight;
          if (y - scrollTopPx > viewH * 0.65 || y - scrollTopPx < 40) {
            setScrollTopPx(Math.max(0, y - 160));
          }
        }
      }

      // Sync DPR canvas size
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Layout constants
      const gutterW = 58;
      const headerH = 34;
      const cols = 9; // 4 opp + 4 player + 1 events
      const colW = Math.max(42, Math.floor((cw - gutterW - 12) / cols));
      const gridLeft = gutterW;
      const totalGridW = colW * cols;

      // Clear background
      ctx.fillStyle = '#0D1017';
      ctx.fillRect(0, 0, cw, ch);

      // Column backgrounds (checkerboard sections by beat)
      for (let c = 0; c < cols; c++) {
        const cx = gridLeft + c * colW;
        if (c === 8) {
          ctx.fillStyle = 'rgba(245, 166, 35, 0.06)';
        } else if (c < 4) {
          ctx.fillStyle = c % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.01)';
        } else {
          ctx.fillStyle = c % 2 === 0 ? 'rgba(0,200,230,0.035)' : 'rgba(0,200,230,0.015)';
        }
        ctx.fillRect(cx, headerH, colW, ch - headerH);
      }

      // Clip scrollable area below sticky column header
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, headerH, cw, ch - headerH);
      ctx.clip();

      const timeToY = (tMs: number) => headerH + tMs * pxPerMs - scrollTopPx;
      const visibleStartMs = Math.max(0, (scrollTopPx - 40) / pxPerMs);
      const visibleEndMs = (scrollTopPx + ch + 80) / pxPerMs;

      // Draw snap grid lines & beat/measure markers
      const firstStepIdx = Math.floor(visibleStartMs / stepMs);
      const lastStepIdx = Math.ceil(visibleEndMs / stepMs);
      const stepsPerBeatGrid = Math.max(1, snapDiv / beatsPerMeasure);

      for (let si = firstStepIdx; si <= lastStepIdx; si++) {
        const tMs = si * stepMs;
        const y = timeToY(tMs);
        const isMeasure = si % snapDiv === 0;
        const isBeat = si % stepsPerBeatGrid === 0;

        ctx.strokeStyle = isMeasure
          ? 'rgba(255, 255, 255, 0.34)'
          : isBeat
            ? 'rgba(255, 255, 255, 0.14)'
            : 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = isMeasure ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(gridLeft, y);
        ctx.lineTo(gridLeft + totalGridW, y);
        ctx.stroke();

        if (isMeasure) {
          const measureNum = Math.floor(si / snapDiv);
          ctx.fillStyle = '#9BA3B4';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'right';
          ctx.fillText(`M${measureNum}`, gutterW - 10, y + 13);
        }
      }

      // Draw vertical column dividers
      for (let c = 0; c <= cols; c++) {
        const cx = gridLeft + c * colW;
        ctx.strokeStyle =
          c === 4 || c === 8
            ? 'rgba(245, 166, 35, 0.42)'
            : 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = c === 4 || c === 8 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(cx, headerH);
        ctx.lineTo(cx, ch);
        ctx.stroke();
      }

      // Draw Notes & Sustain Tails
      chartRef.current.strumLines.slice(0, 2).forEach((sl, strumIndex) => {
        sl.notes.forEach((n, noteIndex) => {
          const ny = timeToY(n.time);
          const endY = timeToY(n.time + n.sLen);
          if (endY < headerH - 40 || ny > ch + 40) return;

          const col = strumIndex === 0 ? n.id % 4 : 4 + (n.id % 4);
          const cx = gridLeft + col * colW + colW / 2;
          const lane = (n.id % 4) as LaneDirection;
          const isSelected =
            selectedNoteRef.current?.strumIndex === strumIndex &&
            selectedNoteRef.current?.noteIndex === noteIndex;

          // Sustain tail
          if (n.sLen > 0) {
            const tailW = Math.max(8, colW * 0.24);
            ctx.save();
            ctx.fillStyle = LANE_COLORS[lane].main;
            ctx.globalAlpha = isSelected ? 0.92 : 0.65;
            ctx.beginPath();
            ctx.roundRect(cx - tailW / 2, ny, tailW, Math.max(4, endY - ny), tailW / 2);
            ctx.fill();
            ctx.strokeStyle = isSelected ? '#FFFFFF' : '#0B0D12';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();
          }

          drawEditorArrow(ctx, cx, ny, Math.min(colW, 44), lane, isSelected, 1);
        });
      });

      // Draw Event Markers
      const events = chartRef.current.events || [];
      events.forEach((ev, evIdx) => {
        const ey = timeToY(ev.time);
        if (ey < headerH - 30 || ey > ch + 30) return;
        const cx = gridLeft + 8 * colW + colW / 2;
        const color = EVENT_COLORS[ev.name] || '#F5A623';
        const isSel = selectedEventRef.current === evIdx;

        // Horizontal event hairline across timeline
        ctx.save();
        ctx.strokeStyle = `${color}44`;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gridLeft, ey);
        ctx.lineTo(gridLeft + totalGridW, ey);
        ctx.stroke();
        ctx.restore();

        // Event icon badge (crisp light backing so black-outline icons stay clear)
        const iconImg = eventIconsRef.current[ev.name] || eventIconsRef.current.Unknown;
        const badgeSize = Math.min(28, Math.max(22, colW * 0.58));
        ctx.save();
        ctx.fillStyle = isSel ? '#FFFFFF' : '#E2E8F0';
        ctx.strokeStyle = isSel ? '#F5A623' : color;
        ctx.lineWidth = isSel ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.roundRect(cx - badgeSize / 2, ey - badgeSize / 2, badgeSize, badgeSize, 5);
        ctx.fill();
        ctx.stroke();

        if (iconImg && iconImg.complete && iconImg.naturalWidth > 0) {
          ctx.imageSmoothingEnabled = false;
          const iconSize = badgeSize - 6;
          ctx.drawImage(iconImg, cx - iconSize / 2, ey - iconSize / 2, iconSize, iconSize);
        } else {
          ctx.translate(cx, ey);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = color;
          ctx.fillRect(-6, -6, 12, 12);
        }
        ctx.restore();
      });

      // Ghost hover preview
      const hover = hoverRef.current;
      if (hover) {
        const hy = timeToY(hover.timeMs);
        const cx = gridLeft + hover.col * colW + colW / 2;
        if (hover.col < 8) {
          drawEditorArrow(ctx, cx, hy, Math.min(colW, 44), (hover.col % 4) as LaneDirection, false, 0.35);
        } else {
          ctx.save();
          ctx.translate(cx, hy);
          ctx.rotate(Math.PI / 4);
          ctx.strokeStyle = 'rgba(245, 166, 35, 0.65)';
          ctx.lineWidth = 2;
          ctx.strokeRect(-8, -8, 16, 16);
          ctx.restore();
        }
      }

      // Playhead line
      const py = timeToY(playheadRef.current);
      if (py >= headerH - 2 && py <= ch + 2) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(gridLeft, py);
        ctx.lineTo(gridLeft + totalGridW, py);
        ctx.stroke();
        ctx.fillStyle = '#F5A623';
        ctx.beginPath();
        ctx.moveTo(gutterW - 2, py);
        ctx.lineTo(gutterW - 12, py - 6);
        ctx.lineTo(gutterW - 12, py + 6);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();

      // Sticky Column Header Strip
      ctx.fillStyle = '#141822';
      ctx.fillRect(0, 0, cw, headerH);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, headerH);
      ctx.lineTo(cw, headerH);
      ctx.stroke();

      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const labels = ['L', 'D', 'U', 'R', 'L', 'D', 'U', 'R', 'EVT'];
      for (let c = 0; c < cols; c++) {
        const cx = gridLeft + c * colW + colW / 2;
        ctx.fillStyle =
          c === 8
            ? '#F5A623'
            : LANE_COLORS[(c % 4) as LaneDirection].main;
        ctx.fillText(labels[c], cx, 21);
      }

      // Subtle group text in gutter
      ctx.fillStyle = '#6B7280';
      ctx.textAlign = 'right';
      ctx.fillText('BAR', gutterW - 10, 21);

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [audioReady, hitsoundOnPlay, maxChartMs, pxPerMs, scrollTopPx, snapDiv, stepMs, beatsPerMeasure]);

  // Helper converting pointer event to grid cell
  const pointerToCell = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const gutterW = 58;
    const headerH = 34;
    const colW = Math.max(42, Math.floor((rect.width - gutterW - 12) / 9));

    if (y < headerH || x < gutterW || x > gutterW + colW * 9) return null;
    const col = Math.floor((x - gutterW) / colW);
    const rawTimeMs = Math.max(0, (y - headerH + scrollTopPx) / pxPerMs);
    const snappedMs = Math.round(rawTimeMs / stepMs) * stepMs;
    return { col, rawTimeMs, snappedMs };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = pointerToCell(e);
    if (!cell) return;

    const isRightClick = e.button === 2 || e.shiftKey;

    // Events column click
    if (cell.col === 8) {
      const events = chart.events || [];
      const hitIdx = events.findIndex((ev) => Math.abs(ev.time - cell.rawTimeMs) < stepMs * 0.65);

      if (hitIdx !== -1) {
        if (isRightClick) {
          mutateChart((d) => {
            d.events?.splice(hitIdx, 1);
          });
          setSelectedEventIdx(null);
        } else {
          setSelectedEventIdx(hitIdx);
          setSelectedNote(null);
          setInspectorTab('event');
        }
        return;
      }

      if (!isRightClick) {
        const newEvent: CodenameEvent = {
          name: 'Camera Movement',
          time: Math.round(cell.snappedMs),
          params: [1],
        };
        let createdIdx = 0;
        mutateChart((d) => {
          if (!d.events) d.events = [];
          d.events.push(newEvent);
          d.events.sort((a, b) => a.time - b.time);
          createdIdx = d.events.findIndex((ev) => ev.time === newEvent.time && ev.name === newEvent.name);
        });
        setSelectedEventIdx(Math.max(0, createdIdx));
        setSelectedNote(null);
        setInspectorTab('event');
      }
      return;
    }

    // Note columns (0..3 Opponent, 4..7 Player)
    const strumIndex = cell.col < 4 ? 0 : 1;
    const lane = (cell.col % 4) as LaneDirection;
    const notes = chart.strumLines[strumIndex]?.notes || [];
    const hitIdx = notes.findIndex(
      (n) => n.id % 4 === lane && Math.abs(n.time - cell.rawTimeMs) < stepMs * 0.6,
    );

    if (hitIdx !== -1) {
      if (isRightClick) {
        mutateChart((d) => {
          d.strumLines[strumIndex]?.notes.splice(hitIdx, 1);
        });
        setSelectedNote(null);
      } else {
        setSelectedNote({ strumIndex, noteIndex: hitIdx });
        setSelectedEventIdx(null);
        setInspectorTab('note');
      }
      return;
    }

    if (!isRightClick) {
      const newNote: CodenameNote = {
        time: Math.round(cell.snappedMs),
        id: lane,
        sLen: 0,
        type: 0,
      };
      let createdIdx = 0;
      mutateChart((d) => {
        if (!d.strumLines[strumIndex]) {
          d.strumLines[strumIndex] = {
            characters: [strumIndex === 0 ? 'dad' : 'bf'],
            type: strumIndex === 0 ? 0 : 1,
            position: strumIndex === 0 ? 'dad' : 'boyfriend',
            visible: true,
            notes: [],
          };
        }
        d.strumLines[strumIndex].notes.push(newNote);
        d.strumLines[strumIndex].notes.sort((a, b) => a.time - b.time || a.id - b.id);
        createdIdx = d.strumLines[strumIndex].notes.findIndex(
          (n) => n.time === newNote.time && n.id === newNote.id,
        );
      });
      setSelectedNote({ strumIndex, noteIndex: Math.max(0, createdIdx) });
      setSelectedEventIdx(null);
      setInspectorTab('note');
      dragPlaceRef.current = {
        strumIndex,
        lane,
        startTimeMs: Math.round(cell.snappedMs),
        noteIndex: Math.max(0, createdIdx),
      };
      sharedAudioEngine.playHitsound();
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = pointerToCell(e);
    hoverRef.current = cell ? { col: cell.col, timeMs: cell.snappedMs } : null;

    if (dragPlaceRef.current && cell) {
      const drag = dragPlaceRef.current;
      const newSLen = Math.max(0, Math.round(cell.snappedMs - drag.startTimeMs));
      setChart((prev) => {
        const next = cloneChart(prev);
        const target = next.strumLines[drag.strumIndex]?.notes.find(
          (n) => n.time === drag.startTimeMs && n.id === drag.lane,
        );
        if (target) target.sLen = newSLen;
        return next;
      });
    }
  };

  const handleCanvasPointerUp = () => {
    dragPlaceRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setScrollTopPx((prev) => Math.max(0, Math.min(maxChartMs * pxPerMs, prev + e.deltaY * 0.85)));
  };

  const selectedNoteObj =
    selectedNote && chart.strumLines[selectedNote.strumIndex]?.notes[selectedNote.noteIndex]
      ? chart.strumLines[selectedNote.strumIndex].notes[selectedNote.noteIndex]
      : null;

  const selectedEventObj =
    selectedEventIdx !== null && chart.events?.[selectedEventIdx]
      ? chart.events[selectedEventIdx]
      : null;

  const totalNotes = useMemo(
    () => chart.strumLines.reduce((sum, sl) => sum + sl.notes.length, 0),
    [chart.strumLines],
  );

  const exportChartPayload = (): CodenameChart => ({
    codenameChart: true,
    scrollSpeed: chart.scrollSpeed,
    stage: chart.stage || 'neon_alley',
    noteTypes: chart.noteTypes || [],
    events: (chart.events || []).slice().sort((a, b) => a.time - b.time),
    strumLines: chart.strumLines.map((sl) => ({
      characters: sl.characters || [sl.type === 1 ? 'bf' : 'dad'],
      type: sl.type,
      position: sl.position || (sl.type === 1 ? 'boyfriend' : 'dad'),
      visible: sl.visible !== false,
      notes: sl.notes.slice().sort((a, b) => a.time - b.time || a.id - b.id),
    })),
  });

  const exportMetaPayload = (): CodenameMeta => ({
    name: meta.name,
    displayName: meta.displayName || meta.name,
    bpm: meta.bpm,
    beatsPerMeasure: meta.beatsPerMeasure || 4,
    stepsPerBeat: meta.stepsPerBeat || 4,
    needsVoices: meta.needsVoices !== false,
    color: meta.color || '#F5A623',
    difficulties: meta.difficulties && meta.difficulties.length > 0 ? meta.difficulties : [difficulty],
    opponentModeAllowed: meta.opponentModeAllowed !== false,
    coopAllowed: Boolean(meta.coopAllowed),
  });

  const handleTriggerPlaytest = () => {
    sharedAudioEngine.stop();
    setIsPlaying(false);
    const playSong: SongEntry = activeSongEntry
      ? {
          ...activeSongEntry,
          meta: exportMetaPayload(),
          charts: { ...activeSongEntry.charts, [difficulty]: exportChartPayload() },
        }
      : {
          id: `editor-draft-${meta.name}`,
          source: 'mod',
          meta: exportMetaPayload(),
          charts: { [difficulty]: exportChartPayload() },
          stageBackgroundUrl: songs[0]?.stageBackgroundUrl || '',
          coverArtUrl: songs[0]?.coverArtUrl || '',
          accentColor: meta.color || '#F5A623',
        };

    onPlaytest(playSong, difficulty, exportChartPayload(), {
      songId: sourceSongId,
      difficulty,
      meta: exportMetaPayload(),
      chart: exportChartPayload(),
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Top Editor Command Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#151822] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={sourceSongId}
            onChange={(e) => handleLoadSong(e.target.value)}
            aria-label="Select song to edit"
            className="rounded-lg border border-white/10 bg-[#0E1015] px-3 py-2 text-xs font-medium text-white"
          >
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.meta.displayName || s.meta.name}
              </option>
            ))}
            <option value="blank">+ New Blank Chart</option>
          </select>

          {activeSongEntry && (
            <select
              value={difficulty}
              onChange={(e) => handleLoadSong(sourceSongId, e.target.value)}
              aria-label="Select difficulty"
              className="rounded-lg border border-white/10 bg-[#0E1015] px-3 py-2 text-xs font-medium capitalize text-white"
            >
              {Object.keys(activeSongEntry.charts).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1 rounded-lg bg-[#0E1015] p-0.5 border border-white/10">
            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              className="flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-30"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo"
              title="Redo (Ctrl+Y)"
              className="flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-30"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              downloadJson(`${difficulty}.json`, exportChartPayload());
              setStatusNote(`Exported ${difficulty}.json`);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1D2230] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#262C3D] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            chart.json
          </button>
          <button
            onClick={() => {
              downloadJson('meta.json', exportMetaPayload());
              setStatusNote('Exported meta.json');
            }}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1D2230] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#262C3D] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            meta.json
          </button>
          <button
            onClick={() => setShowJsonModal('chart')}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E1015] px-3 py-2 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
          >
            <Eye className="h-3.5 w-3.5" />
            JSON
          </button>
          <button
            onClick={handleTriggerPlaytest}
            className="flex items-center gap-1.5 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#0E1015] hover:bg-[#FFB740] whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            Playtest
          </button>
        </div>
      </div>

      {/* Main Split: Grid Canvas + Right Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0D1017]">
          {/* Playback & Grid Snap Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 bg-[#141822] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                onClick={togglePlayback}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-[#F5A623] text-[#0E1015] hover:bg-[#FFB740]"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button
                onClick={() => {
                  sharedAudioEngine.stop();
                  setIsPlaying(false);
                  setPlayheadMs(0);
                  setScrollTopPx(0);
                }}
                aria-label="Rewind to start"
                className="flex h-8 w-8 items-center justify-center rounded-md bg-white/5 text-slate-200 hover:bg-white/15"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono-tabular text-xs text-white ml-1">
                {formatTimeMs(playheadMs)} / {formatTimeMs(maxChartMs)}
              </span>
              {audioLoading && <span className="text-[11px] text-amber-300">Loading audio...</span>}
              <button
                onClick={() => setHitsoundOnPlay((v) => !v)}
                title="Toggle hitsounds during playback"
                className={`ml-1 flex h-7 w-7 items-center justify-center rounded border text-xs ${
                  hitsoundOnPlay
                    ? 'border-[#F5A623]/50 bg-[#F5A623]/15 text-[#F5A623]'
                    : 'border-white/10 text-slate-500'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <label className="flex items-center gap-1.5">
                Snap
                <select
                  value={snapDiv}
                  onChange={(e) => setSnapDiv(Number(e.target.value))}
                  className="rounded border border-white/10 bg-[#0E1015] px-2 py-1 font-mono text-xs text-white"
                >
                  <option value={4}>1/4</option>
                  <option value={8}>1/8</option>
                  <option value={12}>1/12</option>
                  <option value={16}>1/16</option>
                  <option value={32}>1/32</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5">
                Zoom
                <input
                  type="range"
                  min={18}
                  max={52}
                  value={stepPx}
                  onChange={(e) => setStepPx(Number(e.target.value))}
                  className="w-16 accent-[#F5A623]"
                />
              </label>

              <span className="font-mono-tabular text-slate-400">
                {totalNotes} notes · {chart.events?.length || 0} evts
              </span>
            </div>
          </div>

          {/* Interactive Timeline Canvas + Column Legend */}
          <div className="relative">
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={() => {
                hoverRef.current = null;
                dragPlaceRef.current = null;
              }}
              onWheel={handleWheel}
              onContextMenu={(e) => e.preventDefault()}
              className="block h-[500px] w-full cursor-crosshair"
            />
          </div>

          {/* Scrubber slider */}
          <div className="flex items-center gap-3 border-t border-white/8 bg-[#141822] px-4 py-2 text-[11px] text-slate-400">
            <span className="whitespace-nowrap">Left-click: place/select · Drag: sustain · Right-click: delete</span>
            <input
              type="range"
              min={0}
              max={maxChartMs}
              step={100}
              value={playheadMs}
              onChange={(e) => {
                const t = Number(e.target.value);
                setPlayheadMs(t);
                playheadRef.current = t;
                setScrollTopPx(Math.max(0, t * pxPerMs - 140));
                if (isPlaying && audioReady) {
                  sharedAudioEngine.startFrom(t);
                }
              }}
              className="flex-1 accent-[#F5A623]"
            />
          </div>
        </div>

        {/* Right Inspector Sidebar */}
        <div className="lg:col-span-4 flex flex-col gap-4 rounded-xl border border-white/10 bg-[#151822] p-5">
          <div className="flex items-center gap-1 rounded-lg bg-[#0E1015] p-1 border border-white/8">
            {(
              [
                { id: 'event', label: 'Events' },
                { id: 'note', label: 'Note' },
                { id: 'song', label: 'Song Meta' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setInspectorTab(t.id)}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  inspectorTab === t.id
                    ? 'bg-[#F5A623] text-[#0E1015]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {statusNote && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {statusNote}
            </div>
          )}

          {/* ---------- EVENT INSPECTOR ---------- */}
          {inspectorTab === 'event' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Timeline Events</span>
                <button
                  onClick={() => {
                    const ev: CodenameEvent = {
                      name: 'Camera Movement',
                      time: Math.round(playheadMs),
                      params: [1],
                    };
                    let idx = 0;
                    mutateChart((d) => {
                      if (!d.events) d.events = [];
                      d.events.push(ev);
                      d.events.sort((a, b) => a.time - b.time);
                      idx = d.events.findIndex((x) => x.time === ev.time && x.name === ev.name);
                    });
                    setSelectedEventIdx(Math.max(0, idx));
                  }}
                  className="flex items-center gap-1 rounded-md bg-[#F5A623]/15 border border-[#F5A623]/35 px-2.5 py-1 text-[11px] font-semibold text-[#F5A623] hover:bg-[#F5A623]/25"
                >
                  <Plus className="h-3 w-3" />
                  Add at Playhead
                </button>
              </div>

              {selectedEventObj && selectedEventIdx !== null ? (
                <div className="rounded-lg border border-white/10 bg-[#0E1015] p-3.5 space-y-3">
                  <div>
                    <label className="text-[11px] text-slate-400">Event Type</label>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-white/25 bg-slate-200">
                        <img
                          src={getEventIconUrl(selectedEventObj.name)}
                          alt={selectedEventObj.name}
                          className="h-5 w-5 [image-rendering:pixelated]"
                        />
                      </div>
                      <select
                        value={selectedEventObj.name}
                        onChange={(e) => {
                          const preset = EVENT_PRESETS.find((p) => p.name === e.target.value);
                          mutateChart((d) => {
                            const ev = d.events?.[selectedEventIdx];
                            if (!ev) return;
                            ev.name = e.target.value;
                            if (preset) ev.params = [...preset.defaultParams];
                          });
                        }}
                        className="flex-1 rounded border border-white/10 bg-[#151822] px-2.5 py-1.5 text-xs text-white"
                      >
                        {EVENT_PRESETS.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.label}
                          </option>
                        ))}
                        {!EVENT_PRESETS.some((p) => p.name === selectedEventObj.name) && (
                          <option value={selectedEventObj.name}>{selectedEventObj.name}</option>
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400">Time (ms)</label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={Math.round(selectedEventObj.time)}
                      onChange={(e) => {
                        const t = Math.max(0, Number(e.target.value) || 0);
                        mutateChart((d) => {
                          if (d.events?.[selectedEventIdx]) d.events[selectedEventIdx].time = t;
                        }, false);
                      }}
                      className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2.5 py-1.5 font-mono-tabular text-xs text-white"
                    />
                  </div>

                  {selectedEventObj.name === 'Camera Movement' && (
                    <div>
                      <label className="text-[11px] text-slate-400">Target StrumLine</label>
                      <select
                        value={Number(selectedEventObj.params[0] ?? 0)}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          mutateChart((d) => {
                            if (d.events?.[selectedEventIdx]) d.events[selectedEventIdx].params = [val];
                          });
                        }}
                        className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value={0}>0 · Opponent (Dad)</option>
                        <option value={1}>1 · Player (BF)</option>
                        <option value={2}>2 · Extra (GF)</option>
                      </select>
                    </div>
                  )}

                  {selectedEventObj.name === 'BPM Change' && (
                    <div>
                      <label className="text-[11px] text-slate-400">New BPM</label>
                      <input
                        type="number"
                        min={30}
                        max={400}
                        value={Number(selectedEventObj.params[0] ?? bpm)}
                        onChange={(e) => {
                          const val = Math.max(30, Number(e.target.value) || bpm);
                          mutateChart((d) => {
                            if (d.events?.[selectedEventIdx]) d.events[selectedEventIdx].params = [val];
                          }, false);
                        }}
                        className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2.5 py-1.5 font-mono-tabular text-xs text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] text-slate-400">Params (JSON Array)</label>
                    <input
                      type="text"
                      value={customParamsText}
                      onChange={(e) => {
                        setCustomParamsText(e.target.value);
                        try {
                          const parsed = JSON.parse(e.target.value);
                          if (Array.isArray(parsed)) {
                            mutateChart((d) => {
                              if (d.events?.[selectedEventIdx]) d.events[selectedEventIdx].params = parsed;
                            }, false);
                          }
                        } catch {
                          // wait until valid JSON
                        }
                      }}
                      className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2.5 py-1.5 font-mono text-xs text-white"
                    />
                  </div>

                  <button
                    onClick={() => {
                      mutateChart((d) => {
                        d.events?.splice(selectedEventIdx, 1);
                      });
                      setSelectedEventIdx(null);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-red-500/30 bg-red-500/10 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Event
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Click the far-right <span className="text-[#F5A623] font-mono">EVT</span> column on the timeline or add an event at the playhead.
                </p>
              )}

              {/* Quick Event Icon Picker Strip */}
              <div>
                <p className="text-[11px] text-slate-400 mb-2">Quick Add Event at Playhead</p>
                <div className="grid grid-cols-7 gap-1.5">
                  {EVENT_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      title={preset.label}
                      aria-label={`Add ${preset.label}`}
                      onClick={() => {
                        const ev: CodenameEvent = {
                          name: preset.name,
                          time: Math.round(playheadMs),
                          params: [...preset.defaultParams],
                        };
                        let idx = 0;
                        mutateChart((d) => {
                          if (!d.events) d.events = [];
                          d.events.push(ev);
                          d.events.sort((a, b) => a.time - b.time);
                          idx = d.events.findIndex((x) => x.time === ev.time && x.name === ev.name);
                        });
                        setSelectedEventIdx(Math.max(0, idx));
                        setSelectedNote(null);
                      }}
                      className="flex h-9 items-center justify-center rounded-md border border-black/40 bg-slate-200/95 hover:border-[#F5A623] hover:bg-white transition-colors"
                    >
                      <img
                        src={getEventIconUrl(preset.name)}
                        alt={preset.label}
                        className="h-5 w-5 [image-rendering:pixelated]"
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-white/6 rounded-lg border border-white/8 bg-[#0E1015]">
                {(chart.events || []).length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">No events yet.</div>
                ) : (
                  (chart.events || []).map((ev, idx) => (
                    <button
                      key={`${ev.name}-${ev.time}-${idx}`}
                      onClick={() => {
                        setSelectedEventIdx(idx);
                        setSelectedNote(null);
                        setPlayheadMs(ev.time);
                        setScrollTopPx(Math.max(0, ev.time * pxPerMs - 140));
                      }}
                      className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                        selectedEventIdx === idx ? 'bg-[#F5A623]/15 text-white' : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0 truncate">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-200">
                          <img
                            src={getEventIconUrl(ev.name)}
                            alt=""
                            className="h-3.5 w-3.5 [image-rendering:pixelated]"
                          />
                        </span>
                        <span className="truncate">{ev.name}</span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0 ml-2">
                        {formatTimeMs(ev.time)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ---------- NOTE INSPECTOR ---------- */}
          {inspectorTab === 'note' && (
            <div className="flex flex-col gap-4">
              {selectedNoteObj && selectedNote ? (
                <div className="rounded-lg border border-white/10 bg-[#0E1015] p-4 space-y-3.5 text-xs">
                  <div className="flex items-center justify-between border-b border-white/8 pb-2.5">
                    <span className="font-semibold text-white">
                      {selectedNote.strumIndex === 0 ? 'Opponent' : 'Player'} ·{' '}
                      {LANE_COLORS[(selectedNoteObj.id % 4) as LaneDirection].name} Note
                    </span>
                    <span className="font-mono-tabular text-slate-400">
                      {Math.round(selectedNoteObj.time)} ms
                    </span>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400">
                      Sustain Length: {Math.round(selectedNoteObj.sLen)} ms
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={Math.round(baseSixteenthMs * 16)}
                      step={Math.round(baseSixteenthMs)}
                      value={selectedNoteObj.sLen}
                      onChange={(e) => {
                        const sLen = Number(e.target.value);
                        mutateChart((d) => {
                          const target = d.strumLines[selectedNote.strumIndex]?.notes[selectedNote.noteIndex];
                          if (target) target.sLen = sLen;
                        }, false);
                      }}
                      className="mt-1 w-full accent-[#F5A623]"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400">Note Type Index</label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={selectedNoteObj.type || 0}
                      onChange={(e) => {
                        const t = Math.max(0, Number(e.target.value) || 0);
                        mutateChart((d) => {
                          const target = d.strumLines[selectedNote.strumIndex]?.notes[selectedNote.noteIndex];
                          if (target) target.type = t;
                        });
                      }}
                      className="mt-1 w-full rounded border border-white/10 bg-[#151822] px-2.5 py-1.5 font-mono text-xs text-white"
                    />
                  </div>

                  <button
                    onClick={() => {
                      mutateChart((d) => {
                        d.strumLines[selectedNote.strumIndex]?.notes.splice(selectedNote.noteIndex, 1);
                      });
                      setSelectedNote(null);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-red-500/30 bg-red-500/10 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Note
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Click any note on the grid to inspect or adjust sustain length, or drag down when placing a new note to create a hold tail.
                </p>
              )}

              <div className="border-t border-white/8 pt-4 space-y-2">
                <div className="text-xs font-semibold text-white">Quick Chart Actions</div>
                <button
                  onClick={() => {
                    mutateChart((d) => {
                      const opp = d.strumLines[0]?.notes || [];
                      if (d.strumLines[1]) {
                        d.strumLines[1].notes = opp.map((n) => ({ ...n }));
                      }
                    });
                    setStatusNote('Copied Opponent notes to Player strumLine.');
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#0E1015] py-2 text-xs text-slate-200 hover:bg-white/5"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Opponent → Player
                </button>
                <button
                  onClick={() => {
                    mutateChart((d) => {
                      for (const sl of d.strumLines) {
                        for (const n of sl.notes) {
                          n.time = Math.round(n.time / stepMs) * Math.round(stepMs);
                        }
                      }
                    });
                    setStatusNote(`Quantized all notes to 1/${snapDiv} grid.`);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#0E1015] py-2 text-xs text-slate-200 hover:bg-white/5"
                >
                  Quantize Notes to Grid
                </button>
              </div>
            </div>
          )}

          {/* ---------- SONG META INSPECTOR ---------- */}
          {inspectorTab === 'song' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] text-slate-400">Display Name (meta.json)</label>
                <input
                  type="text"
                  value={meta.displayName || ''}
                  onChange={(e) => setMeta({ ...meta, displayName: e.target.value })}
                  className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-slate-400">BPM</label>
                  <input
                    type="number"
                    min={30}
                    max={400}
                    value={meta.bpm}
                    onChange={(e) => setMeta({ ...meta, bpm: Math.max(30, Number(e.target.value) || 120) })}
                    className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">Scroll Speed</label>
                  <input
                    type="number"
                    min={0.5}
                    max={6}
                    step={0.1}
                    value={chart.scrollSpeed}
                    onChange={(e) =>
                      setChart({ ...chart, scrollSpeed: Math.max(0.5, Number(e.target.value) || 2.6) })
                    }
                    className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono-tabular text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-slate-400">Stage Key</label>
                  <input
                    type="text"
                    value={chart.stage || ''}
                    onChange={(e) => setChart({ ...chart, stage: e.target.value })}
                    className="mt-1 w-full rounded border border-white/10 bg-[#0E1015] px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400">Accent Color</label>
                  <input
                    type="color"
                    value={meta.color || '#F5A623'}
                    onChange={(e) => setMeta({ ...meta, color: e.target.value })}
                    className="mt-1 h-8 w-full cursor-pointer rounded border border-white/10 bg-[#0E1015] p-0.5"
                  />
                </div>
              </div>
              <label className="flex items-center justify-between pt-2 border-t border-white/8 text-slate-300">
                <span>Needs Voices Stem</span>
                <input
                  type="checkbox"
                  checked={meta.needsVoices !== false}
                  onChange={(e) => setMeta({ ...meta, needsVoices: e.target.checked })}
                  className="accent-[#F5A623]"
                />
              </label>
              <label className="flex items-center justify-between text-slate-300">
                <span>Opponent Mode Allowed</span>
                <input
                  type="checkbox"
                  checked={meta.opponentModeAllowed !== false}
                  onChange={(e) => setMeta({ ...meta, opponentModeAllowed: e.target.checked })}
                  className="accent-[#F5A623]"
                />
              </label>

              <button
                onClick={() => {
                  downloadJson(`${difficulty}.json`, exportChartPayload());
                  downloadJson('meta.json', exportMetaPayload());
                  setStatusNote(`Exported ${difficulty}.json and meta.json.`);
                }}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A623] py-2.5 text-xs font-bold uppercase text-[#0E1015] hover:bg-[#FFB740]"
              >
                <FileJson className="h-4 w-4" />
                Export chart.json + meta.json
              </button>
            </div>
          )}
        </div>
      </div>

      {/* JSON Preview Modal */}
      {showJsonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#141822]">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowJsonModal('chart')}
                  className={`rounded px-3 py-1 text-xs font-semibold ${
                    showJsonModal === 'chart' ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {difficulty}.json
                </button>
                <button
                  onClick={() => setShowJsonModal('meta')}
                  className={`rounded px-3 py-1 text-xs font-semibold ${
                    showJsonModal === 'meta' ? 'bg-[#F5A623] text-[#0E1015]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  meta.json
                </button>
              </div>
              <button
                onClick={() => setShowJsonModal(null)}
                aria-label="Close JSON preview"
                className="rounded p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto bg-[#0B0D12] p-5 font-mono text-xs text-slate-200 leading-relaxed">
              {JSON.stringify(
                showJsonModal === 'chart' ? exportChartPayload() : exportMetaPayload(),
                null,
                2,
              )}
            </pre>
            <div className="flex justify-end gap-2 border-t border-white/10 px-5 py-3">
              <button
                onClick={() => {
                  const filename = showJsonModal === 'chart' ? `${difficulty}.json` : 'meta.json';
                  downloadJson(
                    filename,
                    showJsonModal === 'chart' ? exportChartPayload() : exportMetaPayload(),
                  );
                }}
                className="flex items-center gap-1.5 rounded-lg bg-[#F5A623] px-4 py-2 text-xs font-bold text-[#0E1015] hover:bg-[#FFB740]"
              >
                <Download className="h-3.5 w-3.5" />
                Download {showJsonModal === 'chart' ? `${difficulty}.json` : 'meta.json'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
