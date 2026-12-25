/**
 * Natural Realistic Rain Synthesizer (100% offline Web Audio API).
 * No periodic sine-wave wind sweeps — instead layers:
 *  1. Crisp airy drizzle sheet (8s uncorrelated stereo pink/white noise, HPF 550Hz / LPF 5200Hz)
 *  2. Soft warm roof/window pattering body (pink/brown blend, HPF 140Hz / LPF 900Hz)
 *  3. Dense randomized micro-droplet patter grains (30–115ms, 5–14ms stereo bandpass pops)
 *  4. Occasional resonant glass/puddle drops with physics-accurate upward bubble chirps
 */
export class RainSynth {
  private ctx: AudioContext;
  private output: GainNode;
  private running = false;
  private sources: AudioBufferSourceNode[] = [];
  private grainTimer: number | null = null;
  private dropTimer: number | null = null;
  private drizzleBuffer: AudioBuffer;
  private bodyBuffer: AudioBuffer;
  private grainNoiseBuffer: AudioBuffer;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.output.connect(destination);

    this.drizzleBuffer = this.createUncorrelatedNoiseLoop(8.0, 0.35, 0.2);
    this.bodyBuffer = this.createUncorrelatedPinkBrownLoop(8.0, 0.2);
    this.grainNoiseBuffer = this.createShortNoiseBuffer(0.02);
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

  /** Creates an uncorrelated stereo white+pink noise loop for airy drizzle texture */
  private createUncorrelatedNoiseLoop(
    seconds: number,
    whiteMix: number,
    targetRms: number,
  ): AudioBuffer {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;

      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;

        data[i] = white * whiteMix + pink * (1 - whiteMix);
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

  /** Creates an uncorrelated stereo pink/brown blend for soft window/roof warmth */
  private createUncorrelatedPinkBrownLoop(seconds: number, targetRms: number): AudioBuffer {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      let brown = 0;

      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;

        brown = (brown + 0.025 * white) / 1.025;
        data[i] = pink * 0.62 + brown * 1.45;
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

  private createShortNoiseBuffer(seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      // Smooth Hanning-like micro envelope for natural droplet grain
      const env = Math.sin((Math.PI * i) / length);
      data[i] = (Math.random() * 2 - 1) * env * env;
    }
    return buffer;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;

    const now = this.ctx.currentTime;

    // Layer 1: Steady crisp airy drizzle sheet (NO periodic LFO sweep!)
    const drizzleSrc = this.ctx.createBufferSource();
    drizzleSrc.buffer = this.drizzleBuffer;
    drizzleSrc.loop = true;

    const drizzleHp = this.ctx.createBiquadFilter();
    drizzleHp.type = 'highpass';
    drizzleHp.frequency.setValueAtTime(550, now);

    const drizzleLp = this.ctx.createBiquadFilter();
    drizzleLp.type = 'lowpass';
    drizzleLp.frequency.setValueAtTime(5200, now);
    drizzleLp.Q.setValueAtTime(0.45, now);

    const drizzleShelf = this.ctx.createBiquadFilter();
    drizzleShelf.type = 'highshelf';
    drizzleShelf.frequency.setValueAtTime(3400, now);
    drizzleShelf.gain.setValueAtTime(-3.5, now);

    const drizzleGain = this.ctx.createGain();
    drizzleGain.gain.setValueAtTime(0.42, now);

    drizzleSrc.connect(drizzleHp);
    drizzleHp.connect(drizzleLp);
    drizzleLp.connect(drizzleShelf);
    drizzleShelf.connect(drizzleGain);
    drizzleGain.connect(this.output);

    // Layer 2: Soft warm roof/window pattering body
    const bodySrc = this.ctx.createBufferSource();
    bodySrc.buffer = this.bodyBuffer;
    bodySrc.loop = true;

    const bodyHp = this.ctx.createBiquadFilter();
    bodyHp.type = 'highpass';
    bodyHp.frequency.setValueAtTime(140, now);

    const bodyLp = this.ctx.createBiquadFilter();
    bodyLp.type = 'lowpass';
    bodyLp.frequency.setValueAtTime(900, now);
    bodyLp.Q.setValueAtTime(0.5, now);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.3, now);

    bodySrc.connect(bodyHp);
    bodyHp.connect(bodyLp);
    bodyLp.connect(bodyGain);
    bodyGain.connect(this.output);

    drizzleSrc.start(now);
    bodySrc.start(now);
    this.sources = [drizzleSrc, bodySrc];

    // Layer 3: Dense micro-droplet patter
    this.scheduleNextGrain(25);
    // Layer 4: Occasional resonant upward-chirp drops on glass/puddle
    this.scheduleNextDrop(160 + Math.random() * 240);
  }

  private scheduleNextGrain(customDelay?: number): void {
    if (!this.running) return;
    const delay = customDelay ?? 30 + Math.random() * 85;
    this.grainTimer = window.setTimeout(() => {
      if (!this.running) return;
      this.spawnMicroGrain();
      // Slight natural clustering for authentic rain patter
      if (Math.random() < 0.35) {
        this.spawnMicroGrain(0.012 + Math.random() * 0.02);
      }
      this.scheduleNextGrain();
    }, delay);
  }

  private spawnMicroGrain(offsetSec = 0): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + offsetSec;
    const dur = 0.005 + Math.random() * 0.009;

    const src = this.ctx.createBufferSource();
    src.buffer = this.grainNoiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200 + Math.random() * 4000, now);
    bp.Q.setValueAtTime(1.3 + Math.random() * 1.1, now);

    const gain = this.ctx.createGain();
    const amp = 0.05 + Math.random() * 0.09;
    gain.gain.setValueAtTime(amp, now);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.random() * 1.7 - 0.85, now);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(panner);
      panner.connect(this.output);
    } else {
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.output);
    }

    src.start(now, 0, dur);
  }

  private scheduleNextDrop(customDelay?: number): void {
    if (!this.running) return;
    const delay = customDelay ?? 220 + Math.random() * 630;
    this.dropTimer = window.setTimeout(() => {
      if (!this.running) return;
      this.spawnBubbleDrop();
      if (Math.random() < 0.22) {
        this.spawnBubbleDrop(0.08 + Math.random() * 0.11);
      }
      this.scheduleNextDrop();
    }, delay);
  }

  /** Physics-accurate tiny water droplet bubble resonance: quick upward pitch chirp */
  private spawnBubbleDrop(offsetSec = 0): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + offsetSec;
    const dur = 0.014 + Math.random() * 0.01;
    const startFreq = 750 + Math.random() * 450;
    const endFreq = 1500 + Math.random() * 900;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    const gain = this.ctx.createGain();
    const peak = 0.06 + Math.random() * 0.05;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.018);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.random() * 1.5 - 0.75, now);
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(this.output);
    } else {
      osc.connect(gain);
      gain.connect(this.output);
    }

    osc.start(now);
    osc.stop(now + dur + 0.025);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;

    if (this.grainTimer !== null) {
      window.clearTimeout(this.grainTimer);
      this.grainTimer = null;
    }
    if (this.dropTimer !== null) {
      window.clearTimeout(this.dropTimer);
      this.dropTimer = null;
    }

    for (const src of this.sources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.sources = [];
  }
}
