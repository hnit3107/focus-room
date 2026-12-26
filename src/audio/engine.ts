import type { ChimeStyle, SoundChannelId, SoundChannelState } from '../types';
import { RainSynth } from './rainSynth';
import { CafeSynth } from './cafeSynth';
import { KeyboardSynth } from './keyboardSynth';
import { FireplaceSynth } from './fireplaceSynth';
import { NightSynth } from './nightSynth';
import { FanSynth } from './fanSynth';

interface ChannelBundle {
  gain: GainNode;
  synth: RainSynth | CafeSynth | KeyboardSynth | FireplaceSynth | NightSynth | FanSynth;
}

export interface AudioSyncPayload {
  channels: Record<SoundChannelId, SoundChannelState>;
  masterVolume: number;
  isMuted: boolean;
  engineActive: boolean;
}

export interface AudioDiagnostics {
  state: AudioContextState | 'uninitialized';
  rms: number;
  peak: number;
}

declare global {
  interface Window {
    __focusRoomAudioDiagnostics?: () => AudioDiagnostics;
  }
}

const MASTER_CEILING = 0.85;
const ALL_CHANNEL_IDS: readonly SoundChannelId[] = [
  'rain',
  'cafe',
  'keyboard',
  'fireplace',
  'night',
  'fan',
];

/**
 * Singleton offline Web Audio API engine (6 procedural synths + 3 completion chimes).
 * Graph: [Synth] -> [Channel Gain] -> [Master Gain] -> [DynamicsCompressor] -> [Analyser] -> [Destination]
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Float32Array<ArrayBuffer> | null = null;
  private bundles: Partial<Record<SoundChannelId, ChannelBundle>> = {};
  private lastPayload: AudioSyncPayload | null = null;
  private alarmTimer: number | null = null;
  private alarmBus: GainNode | null = null;
  private scheduledChimeBus: GainNode | null = null;
  private scheduledOscs: OscillatorNode[] = [];

  constructor() {
    if (typeof window !== 'undefined') {
      window.__focusRoomAudioDiagnostics = () => this.getDiagnostics();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -6;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 3;
      this.compressor.attack.value = 0.008;
      this.compressor.release.value = 0.16;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyserData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx
        .resume()
        .then(() => {
          if (this.lastPayload) {
            this.applyPayload(this.lastPayload);
          }
        })
        .catch(() => {
          // Safely ignore autoplay refusal if invoked outside user gesture
        });
    }

    return this.ctx;
  }

  private getOrCreateBundle(id: SoundChannelId): ChannelBundle | null {
    const existing = this.bundles[id];
    if (existing) return existing;
    if (!this.ctx || !this.masterGain) return null;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.masterGain);

    let synth: ChannelBundle['synth'];
    switch (id) {
      case 'rain':
        synth = new RainSynth(this.ctx, gain);
        break;
      case 'cafe':
        synth = new CafeSynth(this.ctx, gain);
        break;
      case 'keyboard':
        synth = new KeyboardSynth(this.ctx, gain);
        break;
      case 'fireplace':
        synth = new FireplaceSynth(this.ctx, gain);
        break;
      case 'night':
        synth = new NightSynth(this.ctx, gain);
        break;
      case 'fan':
        synth = new FanSynth(this.ctx, gain);
        break;
    }

    const bundle: ChannelBundle = { gain, synth };
    this.bundles[id] = bundle;
    return bundle;
  }

  private applyPayload(payload: AudioSyncPayload): void {
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const effectiveMaster =
      payload.engineActive && !payload.isMuted
        ? MASTER_CEILING * Math.pow(Math.max(0, Math.min(1, payload.masterVolume)), 1.2)
        : 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(effectiveMaster, now, 0.04);

    for (const id of ALL_CHANNEL_IDS) {
      const ch = payload.channels[id];
      const enabled = ch?.enabled ?? false;
      const vol = ch?.volume ?? 0;
      const shouldPlay =
        payload.engineActive && !payload.isMuted && enabled && vol > 0 && payload.masterVolume > 0;

      if (shouldPlay) {
        const bundle = this.getOrCreateBundle(id);
        if (!bundle) continue;
        const curvedGain = Math.pow(Math.max(0, Math.min(1, vol)), 1.2);
        bundle.gain.gain.cancelScheduledValues(now);
        bundle.gain.gain.setTargetAtTime(curvedGain, now, 0.04);
        bundle.synth.start();
      } else {
        const bundle = this.bundles[id];
        if (!bundle) continue;
        bundle.gain.gain.cancelScheduledValues(now);
        bundle.gain.gain.setTargetAtTime(0, now, 0.04);
        bundle.synth.stop();
      }
    }
  }

  public unlock(): void {
    this.ensureContext();
  }

  public sync(payload: AudioSyncPayload): void {
    this.lastPayload = payload;
    if (!payload.engineActive && !this.ctx) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.applyPayload(payload);
  }

  public playCompletionChime(
    style: ChimeStyle = 'bowl',
    options?: { gainLevel?: number; targetNode?: AudioNode; startOffsetSec?: number; trackScheduled?: boolean },
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const now = ctx.currentTime + Math.max(0, options?.startOffsetSec ?? 0);
    const gainLevel = options?.gainLevel ?? 0.34;
    const dest = options?.targetNode ?? this.compressor;
    const track = Boolean(options?.trackScheduled);
    const chimeGain = ctx.createGain();
    chimeGain.gain.setValueAtTime(gainLevel, now);
    chimeGain.connect(dest);

    const recordOsc = (osc: OscillatorNode) => {
      if (track) {
        this.scheduledOscs.push(osc);
      }
    };

    if (style === 'piano') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, now);
      lp.connect(chimeGain);

      // Soft lo-fi Cmaj7 arpeggio
      const notes = [261.63, 329.63, 392.0, 493.88];
      notes.forEach((freq, idx) => {
        const start = now + 0.02 + idx * 0.14;
        const osc1 = ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, start);

        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq, start);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.18, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.45);

        osc1.connect(g);
        osc2.connect(g);
        g.connect(lp);
        recordOsc(osc1);
        recordOsc(osc2);
        osc1.start(start);
        osc2.start(start);
        osc1.stop(start + 1.5);
        osc2.stop(start + 1.5);
      });
      return;
    }

    if (style === 'wood') {
      // Warm analog kalimba / woodblock 2-note chime (D5 -> A5)
      const notes = [
        { freq: 587.33, offset: 0.02, amp: 0.24 },
        { freq: 880.0, offset: 0.2, amp: 0.2 },
      ];
      notes.forEach(({ freq, offset, amp }) => {
        const t = now + offset;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);

        const overtone = ctx.createOscillator();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, t);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(amp, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(amp * 0.22, t + 0.004);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

        osc.connect(g);
        overtone.connect(og);
        g.connect(chimeGain);
        og.connect(chimeGain);
        recordOsc(osc);
        recordOsc(overtone);
        osc.start(t);
        overtone.start(t);
        osc.stop(t + 0.6);
        overtone.stop(t + 0.2);
      });
      return;
    }

    // Default 'bowl': warm singing bowl two-strike chime
    const strikeBell = (startTime: number, ampScale: number) => {
      const harmonics = [
        { freq: 523.25, amp: 0.28 * ampScale, decay: 2.1 },
        { freq: 783.99, amp: 0.16 * ampScale, decay: 1.75 },
        { freq: 1046.5, amp: 0.11 * ampScale, decay: 1.4 },
      ];

      harmonics.forEach(({ freq, amp, decay }) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, startTime);
        g.gain.linearRampToValueAtTime(amp, startTime + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, startTime + decay);

        osc.connect(g);
        g.connect(chimeGain);
        recordOsc(osc);
        osc.start(startTime);
        osc.stop(startTime + decay + 0.08);
      });
    };

    strikeBell(now + 0.02, 1);
    strikeBell(now + 0.65, 0.72);
  }

  /**
   * Pre-schedules a hardware-clock completion chime on Web Audio API so the
   * notification still rings accurately even if JS timers are throttled.
   */
  public scheduleCompletionChimeAt(delaySec: number, style: ChimeStyle = 'bowl'): void {
    this.cancelScheduledCompletionChime();
    if (!Number.isFinite(delaySec) || delaySec <= 0.1) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(1, ctx.currentTime);
    bus.connect(this.compressor);
    this.scheduledChimeBus = bus;
    this.scheduledOscs = [];

    this.playCompletionChime(style, {
      gainLevel: 0.56,
      targetNode: bus,
      startOffsetSec: delaySec,
      trackScheduled: true,
    });
  }

  public cancelScheduledCompletionChime(): void {
    const oscs = this.scheduledOscs;
    this.scheduledOscs = [];
    for (const osc of oscs) {
      try {
        osc.stop();
      } catch {
        // Ignore already-stopped or unstarted oscillators
      }
      try {
        osc.disconnect();
      } catch {
        // Ignore
      }
    }

    const bus = this.scheduledChimeBus;
    this.scheduledChimeBus = null;
    if (bus) {
      try {
        bus.disconnect();
      } catch {
        // Ignore
      }
    }
  }

  public startCompletionAlarm(style: ChimeStyle = 'bowl'): void {
    this.cancelScheduledCompletionChime();
    this.stopCompletionAlarm();
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(1, ctx.currentTime);
    bus.connect(this.compressor);
    this.alarmBus = bus;

    const ring = () => {
      if (this.alarmBus !== bus || !this.ctx) return;
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.playCompletionChime(style, { gainLevel: 0.56, targetNode: bus });
    };

    ring();

    const intervalMs = style === 'wood' ? 1800 : style === 'piano' ? 2400 : 2600;
    this.alarmTimer = window.setInterval(ring, intervalMs);
  }

  public stopCompletionAlarm(): void {
    if (this.alarmTimer !== null) {
      window.clearInterval(this.alarmTimer);
      this.alarmTimer = null;
    }

    const bus = this.alarmBus;
    this.alarmBus = null;
    if (!bus || !this.ctx) return;

    const now = this.ctx.currentTime;
    try {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
      bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      window.setTimeout(() => {
        try {
          bus.disconnect();
        } catch {
          // Ignore disconnect errors if context closed
        }
      }, 60);
    } catch {
      try {
        bus.disconnect();
      } catch {
        // Ignore
      }
    }
  }

  public getDiagnostics(): AudioDiagnostics {
    if (!this.ctx || !this.analyser || !this.analyserData) {
      return { state: 'uninitialized', rms: 0, peak: 0 };
    }

    this.analyser.getFloatTimeDomainData(this.analyserData);
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < this.analyserData.length; i += 1) {
      const sample = this.analyserData[i];
      sumSq += sample * sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }

    return {
      state: this.ctx.state,
      rms: Math.sqrt(sumSq / this.analyserData.length),
      peak,
    };
  }
}

export const ambientAudioEngine = new AmbientAudioEngine();
