/**
 * Authentic Chill Cafe Synthesizer (100% offline Web Audio API — Zero Wind!).
 * Completely removes slow LFO noise sweeps and instead layers:
 *  1. Quiet, completely steady warm indoor room tone (brown+pink, LPF 380Hz)
 *  2. Two independent distant muffled conversation tables (syllable-paced human formants)
 *  3. Delicate ceramic cup-on-saucer taps & spoon stir clinks
 *  4. Very occasional soft distant espresso steam hiss
 */
interface TableVoiceState {
  panMin: number;
  panMax: number;
  basePitchMin: number;
  basePitchMax: number;
  syllablesLeft: number;
  currentPitch: number;
  timer: number | null;
}

export class CafeSynth {
  private ctx: AudioContext;
  private output: GainNode;
  private running = false;
  private roomSource: AudioBufferSourceNode | null = null;
  private clinkTimer: number | null = null;
  private steamTimer: number | null = null;
  private tables: TableVoiceState[] = [];

  private roomBuffer: AudioBuffer;
  private breathBuffer: AudioBuffer;
  private steamBuffer: AudioBuffer;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.output.connect(destination);

    this.roomBuffer = this.createSteadyRoomBuffer(6.0, 0.22);
    this.breathBuffer = this.createShortPinkNoise(0.25);
    this.steamBuffer = this.createShortPinkNoise(2.2);
  }

  private normalizeChannel(data: Float32Array, targetRms: number): void {
    let sumSq = 0;
    for (let i = 0; i < data.length; i += 1) {
      sumSq += data[i] * data[i];
    }
    const rms = Math.sqrt(sumSq / data.length) || 1;
    const gain = targetRms / rms;
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.max(-0.85, Math.min(0.85, data[i] * gain));
    }
  }

  private createSteadyRoomBuffer(seconds: number, targetRms: number): AudioBuffer {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let brown = 0;
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;

      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.025 * white) / 1.025;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        const pink = b0 + b1 + b2 + white * 0.015;
        data[i] = brown * 1.4 + pink * 0.4;
      }

      const fadeLen = Math.floor(sampleRate * 0.2);
      for (let i = 0; i < fadeLen; i += 1) {
        const t = i / fadeLen;
        data[i] = data[i] * t + data[length - fadeLen + i] * (1 - t);
      }

      this.normalizeChannel(data, targetRms);
    }

    return buffer;
  }

  private createShortPinkNoise(seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = b0 + b1 + b2 + white * 0.02;
    }
    this.normalizeChannel(data, 0.24);
    return buffer;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;

    const now = this.ctx.currentTime;

    // Layer 1: Quiet, steady enclosed warm room tone (ZERO wind modulation)
    const roomSrc = this.ctx.createBufferSource();
    roomSrc.buffer = this.roomBuffer;
    roomSrc.loop = true;

    const roomLp = this.ctx.createBiquadFilter();
    roomLp.type = 'lowpass';
    roomLp.frequency.setValueAtTime(380, now);
    roomLp.Q.setValueAtTime(0.5, now);

    const roomGain = this.ctx.createGain();
    roomGain.gain.setValueAtTime(0.24, now);

    roomSrc.connect(roomLp);
    roomLp.connect(roomGain);
    roomGain.connect(this.output);
    roomSrc.start(now);
    this.roomSource = roomSrc;

    // Layer 2: Two independent distant muffled conversation tables
    this.tables = [
      {
        panMin: -0.55,
        panMax: -0.15,
        basePitchMin: 115,
        basePitchMax: 175,
        syllablesLeft: 0,
        currentPitch: 140,
        timer: null,
      },
      {
        panMin: 0.15,
        panMax: 0.55,
        basePitchMin: 160,
        basePitchMax: 240,
        syllablesLeft: 0,
        currentPitch: 195,
        timer: null,
      },
    ];

    this.scheduleTable(this.tables[0], 120);
    this.scheduleTable(this.tables[1], 480);

    // Layer 3: Delicate porcelain cup/saucer & spoon clinks
    this.scheduleNextClink(1500 + Math.random() * 1800);

    // Layer 4: Rare soft distant espresso steam hiss
    this.scheduleNextSteam(6500 + Math.random() * 7500);
  }

  private scheduleTable(table: TableVoiceState, customDelay?: number): void {
    if (!this.running) return;

    let delay = customDelay;
    if (delay === undefined) {
      if (table.syllablesLeft > 0) {
        delay = 90 + Math.random() * 120;
        table.syllablesLeft -= 1;
      } else {
        // Natural conversational pause before next speaker/phrase
        delay = 450 + Math.random() * 1150;
        table.syllablesLeft = 3 + Math.floor(Math.random() * 7);
        table.currentPitch =
          table.basePitchMin + Math.random() * (table.basePitchMax - table.basePitchMin);
      }
    }

    table.timer = window.setTimeout(() => {
      if (!this.running) return;
      if (table.syllablesLeft === 0) {
        table.syllablesLeft = 3 + Math.floor(Math.random() * 7);
        table.currentPitch =
          table.basePitchMin + Math.random() * (table.basePitchMax - table.basePitchMin);
      }
      this.spawnMuffledSyllable(table);
      this.scheduleTable(table);
    }, delay);
  }

  /** Synthesizes one distant, muffled, non-intelligible human syllable via dual vowel formants */
  private spawnMuffledSyllable(table: TableVoiceState): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dur = 0.085 + Math.random() * 0.11;

    // Gentle pitch contour (slight rise/fall)
    const f0 = table.currentPitch * (0.9 + Math.random() * 0.2);
    const f0End = f0 * (0.88 + Math.random() * 0.22);

    const voiceOsc = this.ctx.createOscillator();
    voiceOsc.type = Math.random() < 0.55 ? 'triangle' : 'sawtooth';
    voiceOsc.frequency.setValueAtTime(f0, now);
    voiceOsc.frequency.exponentialRampToValueAtTime(f0End, now + dur);

    const voiceGain = this.ctx.createGain();
    voiceGain.gain.setValueAtTime(0.65, now);

    // Subtle consonant/breath air
    const breathSrc = this.ctx.createBufferSource();
    breathSrc.buffer = this.breathBuffer;
    const breathGain = this.ctx.createGain();
    breathGain.gain.setValueAtTime(0.28, now);

    // Mix oscillator + breath into dual vowel formants
    const formantMix = this.ctx.createGain();
    voiceOsc.connect(voiceGain);
    voiceGain.connect(formantMix);
    breathSrc.connect(breathGain);
    breathGain.connect(formantMix);

    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(380 + Math.random() * 300, now);
    f1.Q.setValueAtTime(3.2, now);

    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(950 + Math.random() * 600, now);
    f2.Q.setValueAtTime(3.5, now);

    const f1Gain = this.ctx.createGain();
    f1Gain.gain.setValueAtTime(1.0, now);
    const f2Gain = this.ctx.createGain();
    f2Gain.gain.setValueAtTime(0.55, now);

    formantMix.connect(f1);
    f1.connect(f1Gain);
    formantMix.connect(f2);
    f2.connect(f2Gain);

    // Heavy distance lowpass so voices feel far away & warm, never distracting
    const distLp = this.ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.setValueAtTime(880, now);
    distLp.Q.setValueAtTime(0.6, now);

    f1Gain.connect(distLp);
    f2Gain.connect(distLp);

    const env = this.ctx.createGain();
    const peak = 0.11 + Math.random() * 0.08;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + dur * 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    distLp.connect(env);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      const pan = table.panMin + Math.random() * (table.panMax - table.panMin);
      panner.pan.setValueAtTime(pan, now);
      env.connect(panner);
      panner.connect(this.output);
    } else {
      env.connect(this.output);
    }

    voiceOsc.start(now);
    voiceOsc.stop(now + dur + 0.02);
    breathSrc.start(now, 0, Math.min(0.24, dur + 0.01));
  }

  private scheduleNextClink(customDelay?: number): void {
    if (!this.running) return;
    const delay = customDelay ?? 3500 + Math.random() * 6000;
    this.clinkTimer = window.setTimeout(() => {
      if (!this.running) return;
      if (Math.random() < 0.55) {
        this.spawnCupOnSaucer();
      } else {
        this.spawnSpoonStir();
      }
      this.scheduleNextClink();
    }, delay);
  }

  private createPanTarget(panValue: number): AudioNode {
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(panValue, this.ctx.currentTime);
      panner.connect(this.output);
      return panner;
    }
    return this.output;
  }

  private spawnCupOnSaucer(): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const target = this.createPanTarget(Math.random() * 1.1 - 0.55);
    const amp = 0.08 + Math.random() * 0.07;

    // Warm ceramic thud
    const thudOsc = this.ctx.createOscillator();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(220, now);
    thudOsc.frequency.exponentialRampToValueAtTime(110, now + 0.03);
    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(amp * 0.85, now + 0.003);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    thudOsc.connect(thudGain);
    thudGain.connect(target);
    thudOsc.start(now);
    thudOsc.stop(now + 0.06);

    // Delicate porcelain ring
    const detune = 0.94 + Math.random() * 0.14;
    [
      { freq: 2650 * detune, scale: 0.75, decay: 0.13 },
      { freq: 4150 * detune, scale: 0.45, decay: 0.09 },
    ].forEach((p) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp * p.scale, now + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);
      osc.connect(g);
      g.connect(target);
      osc.start(now);
      osc.stop(now + p.decay + 0.02);
    });
  }

  private spawnSpoonStir(): void {
    if (this.ctx.state !== 'running') return;
    const pan = Math.random() * 1.1 - 0.55;
    const target = this.createPanTarget(pan);
    const hit = (offset: number, scale: number) => {
      const now = this.ctx.currentTime + offset;
      const amp = (0.085 + Math.random() * 0.06) * scale;
      const detune = 0.92 + Math.random() * 0.16;
      [
        { freq: 2520 * detune, g: 1, d: 0.14 },
        { freq: 4080 * detune, g: 0.6, d: 0.1 },
      ].forEach((p) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, now);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(amp * p.g, now + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + p.d);
        osc.connect(gain);
        gain.connect(target);
        osc.start(now);
        osc.stop(now + p.d + 0.02);
      });
    };

    hit(0, 1);
    hit(0.19 + Math.random() * 0.12, 0.72);
  }

  private scheduleNextSteam(customDelay?: number): void {
    if (!this.running) return;
    const delay = customDelay ?? 14000 + Math.random() * 14000;
    this.steamTimer = window.setTimeout(() => {
      if (!this.running) return;
      this.spawnEspressoSteam();
      this.scheduleNextSteam();
    }, delay);
  }

  private spawnEspressoSteam(): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dur = 1.0 + Math.random() * 0.8;

    const src = this.ctx.createBufferSource();
    src.buffer = this.steamBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600 + Math.random() * 1600, now);
    bp.Q.setValueAtTime(0.9, now);

    const env = this.ctx.createGain();
    const peak = 0.08 + Math.random() * 0.04;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + dur * 0.25);
    env.gain.setValueAtTime(peak * 0.9, now + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const pan = Math.random() < 0.5 ? -0.55 : 0.55;
    const target = this.createPanTarget(pan);

    src.connect(bp);
    bp.connect(env);
    env.connect(target);
    src.start(now, 0, dur + 0.05);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;

    for (const table of this.tables) {
      if (table.timer !== null) {
        window.clearTimeout(table.timer);
        table.timer = null;
      }
    }
    this.tables = [];

    if (this.clinkTimer !== null) {
      window.clearTimeout(this.clinkTimer);
      this.clinkTimer = null;
    }
    if (this.steamTimer !== null) {
      window.clearTimeout(this.steamTimer);
      this.steamTimer = null;
    }

    if (this.roomSource) {
      try {
        this.roomSource.stop();
        this.roomSource.disconnect();
      } catch {
        // Already stopped
      }
      this.roomSource = null;
    }
  }
}
