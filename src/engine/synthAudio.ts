import type { CodenameChart, CodenameNote, LaneDirection } from '../types/codename';

const SAMPLE_RATE = 44100;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Smooth soft-clip saturation for punchy arcade audio */
function softClip(x: number): number {
  return Math.tanh(x * 1.15);
}

/** Render a kick drum hit into a Float32Array buffer */
function addKick(out: Float32Array, startTimeSec: number, gain = 0.45): void {
  const start = Math.floor(startTimeSec * SAMPLE_RATE);
  const len = Math.floor(0.18 * SAMPLE_RATE);
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 148 * Math.exp(-t * 28) + 46;
    const env = Math.exp(-t * 15);
    const val = Math.sin(2 * Math.PI * freq * t) * env * gain;
    out[start + i] += val;
  }
}

/** Render a crisp snare hit */
function addSnare(out: Float32Array, startTimeSec: number, gain = 0.25): void {
  const start = Math.floor(startTimeSec * SAMPLE_RATE);
  const len = Math.floor(0.14 * SAMPLE_RATE);
  let seed = (start + 1337) & 0xffff;
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const noise = (seed / 0x7fffffff) * 2 - 1;
    const body = Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t * 32);
    const env = Math.exp(-t * 24);
    out[start + i] += (noise * 0.72 * env + body * 0.45) * gain;
  }
}

/** Render a closed hi-hat tick */
function addHat(out: Float32Array, startTimeSec: number, gain = 0.08, open = false): void {
  const start = Math.floor(startTimeSec * SAMPLE_RATE);
  const dur = open ? 0.14 : 0.04;
  const len = Math.floor(dur * SAMPLE_RATE);
  let seed = (start + 7919) & 0xffff;
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    seed = (seed * 1664525 + 1013904223) & 0x7fffffff;
    const noise = (seed / 0x7fffffff) * 2 - 1;
    const env = Math.exp(-t * (open ? 18 : 65));
    out[start + i] += noise * env * gain;
  }
}

/** Render a groovy FM bass note */
function addBass(out: Float32Array, startTimeSec: number, durSec: number, midi: number, gain = 0.2): void {
  const start = Math.floor(startTimeSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const freq = midiToFreq(midi);
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    const att = Math.min(1, t / 0.008);
    const rel = Math.min(1, (durSec - t) / 0.025);
    const mod = Math.sin(2 * Math.PI * freq * 2 * t) * 1.1 * Math.exp(-t * 9);
    const osc = Math.sin(2 * Math.PI * freq * t + mod) + 0.3 * Math.sin(2 * Math.PI * freq * 0.5 * t);
    out[start + i] += osc * att * rel * gain * Math.exp(-t * 2.2);
  }
}

/** Render a warm electric piano / synth chord stab */
function addChordStab(out: Float32Array, startTimeSec: number, durSec: number, notes: number[], gain = 0.075): void {
  const start = Math.floor(startTimeSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const freqs = notes.map(midiToFreq);
  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    const att = Math.min(1, t / 0.012);
    const rel = Math.min(1, (durSec - t) / 0.06);
    const env = att * rel * Math.exp(-t * 3.8);
    let sample = 0;
    for (let j = 0; j < freqs.length; j++) {
      const f = freqs[j];
      sample += Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t);
    }
    out[start + i] += (sample / freqs.length) * env * gain;
  }
}

/** Render an expressive FNF-style vocal synth note (distinct timbre for Opponent vs Player) */
function addVocalNote(
  out: Float32Array,
  startTimeSec: number,
  durSec: number,
  lane: LaneDirection,
  isPlayer: boolean,
  baseMidi: number,
  gain = 0.16,
): void {
  const intervals = isPlayer ? [0, 3, 5, 7] : [0, -2, 3, 5];
  const midi = baseMidi + intervals[lane];
  const freq = midiToFreq(midi);
  const start = Math.floor(startTimeSec * SAMPLE_RATE);
  const len = Math.floor(Math.max(0.09, durSec) * SAMPLE_RATE);

  for (let i = 0; i < len && start + i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    const att = Math.min(1, t / 0.012);
    const rel = Math.min(1, (durSec - t) / 0.03);
    const vibrato = t > 0.12 ? Math.sin(2 * Math.PI * 5.6 * t) * 0.008 : 0;
    const phase = 2 * Math.PI * freq * (1 + vibrato) * t;

    let wave: number;
    if (isPlayer) {
      // Bright arcade "beep-boop" formant pulse
      wave =
        Math.sin(phase) * 0.55 +
        Math.sin(phase * 2 + 0.4) * 0.28 +
        (Math.sin(phase * 3) > 0 ? 0.12 : -0.12);
    } else {
      // Deeper raspy saw-like opponent voice
      const saw = 2 * ((freq * (1 + vibrato) * t) % 1) - 1;
      wave = saw * 0.4 + Math.sin(phase) * 0.45 + Math.sin(phase * 1.5) * 0.15;
    }

    const vowelBoost = 0.85 + 0.15 * Math.sin(2 * Math.PI * 4.2 * t);
    out[start + i] += wave * att * rel * vowelBoost * gain;
  }
}

export interface SynthesizedStems {
  instBuffer: AudioBuffer;
  voicesBuffer: AudioBuffer;
  durationMs: number;
}

/**
 * Generates real stereo-compatible Web Audio stems (`Inst` and `Voices`)
 * synced precisely to a built-in Codename Engine chart.
 */
export function synthesizeTrackAudio(
  ctx: AudioContext,
  preset: 'neon_alley' | 'midnight_check',
  bpm: number,
  chart: CodenameChart,
): SynthesizedStems {
  const beatSec = 60 / bpm;

  // Determine total track length from the last note + 2 measures tail
  let maxNoteMs = 0;
  for (const sl of chart.strumLines) {
    for (const n of sl.notes) {
      maxNoteMs = Math.max(maxNoteMs, n.time + n.sLen);
    }
  }
  const totalSec = Math.max(24, maxNoteMs / 1000 + beatSec * 6);
  const totalSamples = Math.ceil(totalSec * SAMPLE_RATE);

  const instL = new Float32Array(totalSamples);
  const voicesL = new Float32Array(totalSamples);

  const totalBeats = Math.floor(totalSec / beatSec);

  const progressions =
    preset === 'neon_alley'
      ? [
          { bass: 45, chord: [57, 60, 64, 67] }, // Am7
          { bass: 41, chord: [53, 57, 60, 64] }, // Fmaj7
          { bass: 43, chord: [55, 59, 62, 65] }, // G7
          { bass: 40, chord: [52, 55, 59, 62] }, // Em7
        ]
      : [
          { bass: 48, chord: [60, 63, 67, 70] }, // Cm7
          { bass: 44, chord: [56, 60, 63, 67] }, // Abmaj7
          { bass: 46, chord: [58, 62, 65, 68] }, // Bb7
          { bass: 43, chord: [55, 58, 62, 65] }, // Gm7
        ];

  for (let beat = 0; beat < totalBeats; beat++) {
    const t = beat * beatSec;
    const bar = Math.floor(beat / 4);
    const beatInBar = beat % 4;
    const prog = progressions[bar % progressions.length];

    // Fade out last bar
    const isEnding = beat >= totalBeats - 4;
    const fadeMul = isEnding ? Math.max(0.15, (totalBeats - beat) / 4) : 1;

    // Drums
    if (preset === 'neon_alley') {
      if (beatInBar === 0 || beatInBar === 2) addKick(instL, t, 0.44 * fadeMul);
      if (beatInBar === 1 || beatInBar === 3) addSnare(instL, t, 0.24 * fadeMul);
      addHat(instL, t, 0.065 * fadeMul);
      addHat(instL, t + beatSec * 0.5, 0.095 * fadeMul, beatInBar === 3);
      if (beatInBar === 2 && bar % 2 === 1) {
        addKick(instL, t + beatSec * 0.75, 0.28 * fadeMul);
      }
    } else {
      if (beatInBar === 0) addKick(instL, t, 0.42 * fadeMul);
      if (beatInBar === 2) addKick(instL, t + beatSec * 0.5, 0.34 * fadeMul);
      if (beatInBar === 1 || beatInBar === 3) addSnare(instL, t, 0.2 * fadeMul);
      addHat(instL, t, 0.055 * fadeMul);
      addHat(instL, t + beatSec * 0.5, 0.075 * fadeMul);
    }

    // Bass & Chords
    if (beatInBar === 0) {
      addBass(instL, t, beatSec * 1.4, prog.bass, 0.22 * fadeMul);
      addChordStab(instL, t, beatSec * 1.8, prog.chord, 0.08 * fadeMul);
    } else if (beatInBar === 2) {
      addBass(instL, t, beatSec * 0.85, prog.bass + 7, 0.16 * fadeMul);
      addChordStab(instL, t + beatSec * 0.5, beatSec * 0.9, prog.chord, 0.06 * fadeMul);
    } else if (beatInBar === 3) {
      addBass(instL, t + beatSec * 0.5, beatSec * 0.45, prog.bass + 12, 0.14 * fadeMul);
    }
  }

  // Synthesize vocal lines directly from the chart notes
  const playerBaseMidi = preset === 'neon_alley' ? 69 : 72;
  const oppBaseMidi = preset === 'neon_alley' ? 57 : 60;

  for (const strumLine of chart.strumLines) {
    const isPlayer = strumLine.type === 1;
    for (const note of strumLine.notes as CodenameNote[]) {
      const startSec = note.time / 1000;
      const durSec = Math.max(0.11, note.sLen > 0 ? note.sLen / 1000 : beatSec * 0.38);
      addVocalNote(
        voicesL,
        startSec,
        durSec,
        ((note.id % 4) as LaneDirection),
        isPlayer,
        isPlayer ? playerBaseMidi : oppBaseMidi,
        isPlayer ? 0.17 : 0.15,
      );
    }
  }

  // Soft-clip master buffers
  for (let i = 0; i < totalSamples; i++) {
    instL[i] = softClip(instL[i]);
    voicesL[i] = softClip(voicesL[i]);
  }

  const instBuffer = ctx.createBuffer(2, totalSamples, SAMPLE_RATE);
  instBuffer.copyToChannel(instL, 0);
  instBuffer.copyToChannel(instL, 1);

  const voicesBuffer = ctx.createBuffer(2, totalSamples, SAMPLE_RATE);
  voicesBuffer.copyToChannel(voicesL, 0);
  voicesBuffer.copyToChannel(voicesL, 1);

  return {
    instBuffer,
    voicesBuffer,
    durationMs: totalSec * 1000,
  };
}
