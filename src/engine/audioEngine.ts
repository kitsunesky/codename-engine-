import type { CodenameChart, EngineOptions, SongEntry } from '../types/codename';
import { getModAudioFromDB } from './storage';
import { synthesizeTrackAudio } from './synthAudio';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private instGain: GainNode | null = null;
  private voicesGain: GainNode | null = null;
  private oppVoicesGain: GainNode | null = null;
  private playerVoicesGain: GainNode | null = null;

  private instBuffer: AudioBuffer | null = null;
  private voicesBuffer: AudioBuffer | null = null;
  private oppVoicesBuffer: AudioBuffer | null = null;
  private playerVoicesBuffer: AudioBuffer | null = null;

  private activeSources: AudioBufferSourceNode[] = [];
  private isPlaying = false;
  private isPaused = false;
  private startCtxTime = 0;
  private pausedAtMs = 0;
  private durationMs = 0;
  private currentOptions: EngineOptions | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.instGain = this.ctx.createGain();
      this.voicesGain = this.ctx.createGain();
      this.oppVoicesGain = this.ctx.createGain();
      this.playerVoicesGain = this.ctx.createGain();

      this.instGain.connect(this.masterGain);
      this.voicesGain.connect(this.masterGain);
      this.oppVoicesGain.connect(this.masterGain);
      this.playerVoicesGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public applyOptions(options: EngineOptions): void {
    this.currentOptions = options;
    if (!this.masterGain || !this.instGain || !this.voicesGain || !this.oppVoicesGain || !this.playerVoicesGain) {
      return;
    }
    this.masterGain.gain.value = options.masterVolume;
    this.instGain.gain.value = options.instVolume;
    this.voicesGain.gain.value = options.voicesVolume;
    this.oppVoicesGain.gain.value = options.voicesVolume;
    this.playerVoicesGain.gain.value = options.voicesVolume;
  }

  public async loadSong(song: SongEntry, chart: CodenameChart): Promise<{ durationMs: number; hasAudio: boolean }> {
    this.stop();
    const ctx = this.ensureContext();

    this.instBuffer = null;
    this.voicesBuffer = null;
    this.oppVoicesBuffer = null;
    this.playerVoicesBuffer = null;

    if (song.source === 'builtin' && song.synthPreset) {
      const stems = synthesizeTrackAudio(ctx, song.synthPreset, song.meta.bpm, chart);
      this.instBuffer = stems.instBuffer;
      this.voicesBuffer = stems.voicesBuffer;
      this.durationMs = stems.durationMs;
      return { durationMs: this.durationMs, hasAudio: true };
    }

    // Load imported mod audio blobs from IndexedDB
    const stored = await getModAudioFromDB(song.id);
    if (stored?.audio) {
      if (stored.audio.instBlob) {
        const arr = await stored.audio.instBlob.arrayBuffer();
        this.instBuffer = await ctx.decodeAudioData(arr);
      }
      if (stored.audio.voicesBlob) {
        const arr = await stored.audio.voicesBlob.arrayBuffer();
        this.voicesBuffer = await ctx.decodeAudioData(arr);
      }
      if (stored.audio.opponentVoicesBlob) {
        const arr = await stored.audio.opponentVoicesBlob.arrayBuffer();
        this.oppVoicesBuffer = await ctx.decodeAudioData(arr);
      }
      if (stored.audio.playerVoicesBlob) {
        const arr = await stored.audio.playerVoicesBlob.arrayBuffer();
        this.playerVoicesBuffer = await ctx.decodeAudioData(arr);
      }
    }

    // Compute duration from audio or last chart note
    let maxNoteMs = 0;
    for (const sl of chart.strumLines) {
      for (const n of sl.notes) {
        maxNoteMs = Math.max(maxNoteMs, n.time + n.sLen);
      }
    }
    const audioDurMs = Math.max(
      this.instBuffer ? this.instBuffer.duration * 1000 : 0,
      this.voicesBuffer ? this.voicesBuffer.duration * 1000 : 0,
      this.oppVoicesBuffer ? this.oppVoicesBuffer.duration * 1000 : 0,
      this.playerVoicesBuffer ? this.playerVoicesBuffer.duration * 1000 : 0,
    );

    this.durationMs = Math.max(audioDurMs, maxNoteMs + 2500, 5000);
    return { durationMs: this.durationMs, hasAudio: audioDurMs > 0 };
  }

  public startFrom(offsetMs = 0): void {
    this.stopSourcesOnly();
    const ctx = this.ensureContext();
    if (this.currentOptions) this.applyOptions(this.currentOptions);

    const startOffsetSec = Math.max(0, offsetMs / 1000);
    const now = ctx.currentTime + 0.03;
    this.startCtxTime = now - startOffsetSec;
    this.pausedAtMs = offsetMs;
    this.isPlaying = true;
    this.isPaused = false;

    const schedule = (buffer: AudioBuffer | null, target: GainNode | null) => {
      if (!buffer || !target) return;
      if (startOffsetSec >= buffer.duration) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(target);
      src.start(now, startOffsetSec);
      this.activeSources.push(src);
    };

    schedule(this.instBuffer, this.instGain);
    schedule(this.voicesBuffer, this.voicesGain);
    schedule(this.oppVoicesBuffer, this.oppVoicesGain);
    schedule(this.playerVoicesBuffer, this.playerVoicesGain);
  }

  public pause(): void {
    if (!this.isPlaying || this.isPaused) return;
    this.pausedAtMs = this.getSongTimeMs();
    this.stopSourcesOnly();
    this.isPaused = true;
    this.isPlaying = false;
  }

  public resume(): void {
    if (!this.isPaused) return;
    this.startFrom(this.pausedAtMs);
  }

  public stop(): void {
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.isPaused = false;
    this.pausedAtMs = 0;
  }

  private stopSourcesOnly(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
  }

  public getSongTimeMs(): number {
    if (this.isPaused) return this.pausedAtMs;
    if (!this.isPlaying || !this.ctx) return 0;
    return (this.ctx.currentTime - this.startCtxTime) * 1000;
  }

  public getDurationMs(): number {
    return this.durationMs;
  }

  public setVocalMute(muted: boolean): void {
    if (!this.currentOptions) return;
    const base = this.currentOptions.voicesVolume;
    const val = muted ? 0.08 * base : base;
    if (this.playerVoicesGain && this.playerVoicesBuffer) {
      this.playerVoicesGain.gain.value = val;
    } else if (this.voicesGain) {
      this.voicesGain.gain.value = val;
    }
  }

  public playHitsound(): void {
    if (!this.currentOptions?.hitsoundEnabled) return;
    const ctx = this.ensureContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.032);
    const vol = this.currentOptions.masterVolume * this.currentOptions.hitsoundVolume * 0.45;
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
  }

  public playMenuSfx(type: 'scroll' | 'confirm' | 'cancel' | 'countdown' | 'go'): void {
    if (this.currentOptions && !this.currentOptions.menuSfxEnabled) return;
    const ctx = this.ensureContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const master = this.currentOptions?.masterVolume ?? 0.8;

    if (type === 'scroll') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.045);
      gain.gain.setValueAtTime(master * 0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (type === 'confirm') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(659, now + 0.055);
      osc.frequency.setValueAtTime(784, now + 0.11);
      gain.gain.setValueAtTime(master * 0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (type === 'cancel') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.1);
      gain.gain.setValueAtTime(master * 0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (type === 'countdown') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(master * 0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (type === 'go') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(659, now);
      osc.frequency.setValueAtTime(880, now + 0.06);
      gain.gain.setValueAtTime(master * 0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  }
}

export const sharedAudioEngine = new AudioEngine();
