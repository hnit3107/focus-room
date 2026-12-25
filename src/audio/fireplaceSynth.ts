/**
 * Cozy Fireplace Synthesizer (100% offline Web Audio API).
 * Combines a warm low rumble (brown noise, LPF 260 Hz) with organic random-walk flame flutter
 * and sparse natural wood crackle & pop transients panned across stereo space.
 */
export class FireplaceSynth {
  private ctx: AudioContext;
  private output: GainNode;
  private running = false;
  private rumbleSource: AudioBufferSourceNode | null = null;
  private rumbleGain: GainNode | null = null;
  private flutterTimer: number | null = null;
  private crackleTimer: number | null = null;
  private currentFlutter = 0.34;
  private brownBuffer: AudioBuffer;
  private popBuffer: AudioBuffer;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.output.connect(destination);

    this.brownBuffer = this.createBrownLoop(7.0, 0.25);
    this.popBuffer = this.createPopBuffer(0.012);
  }

  private createBrownLoop(seconds: number, targetRms: number): AudioBuffer {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.025 * white) / 1.025;
        data[i] = last;
      }

      const fadeLen = Math.floor(sampleRate * 0.2);
      for (let i = 0; i < fadeLen; i += 1) {
        const t = i / fadeLen;
        data[i] = data[i] * t + data[length - fadeLen + i] * (1 - t);
      }

      let sumSq = 0;
      for (let i = 0; i < length; i += 1) sumSq += data[i] * data[i];
      const rms = Math.sqrt(sumSq / length) || 1;
      const g = targetRms / rms;
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.max(-0.85, Math.min(0.85, data[i] * g));
      }
    }
    return buffer;
  }

  private createPopBuffer(seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.2));
    }
    return buffer;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.brownBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, now);
    lp.Q.setValueAtTime(0.65, now);

    const warmth = this.ctx.createBiquadFilter();
    warmth.type = 'peaking';
    warmth.frequency.setValueAtTime(125, now);
    warmth.gain.setValueAtTime(3.0, now);
    warmth.Q.setValueAtTime(0.8, now);

    const gain = this.ctx.createGain();
    this.currentFlutter = 0.34;
    gain.gain.setValueAtTime(this.currentFlutter, now);

    src.connect(lp);
    lp.connect(warmth);
    warmth.connect(gain);
    gain.connect(this.output);
    src.start(now);

    this.rumbleSource = src;
    this.rumbleGain = gain;

    this.scheduleFlutter();
    this.scheduleCrackle(140);
  }

  /** Organic random-walk flame flicker (no repetitive sine wave) */
  private scheduleFlutter(): void {
    if (!this.running || !this.rumbleGain) return;
    const delay = 140 + Math.random() * 260;
    this.flutterTimer = window.setTimeout(() => {
      if (!this.running || !this.rumbleGain) return;
      const step = (Math.random() - 0.5) * 0.14;
      this.currentFlutter = Math.max(0.24, Math.min(0.46, this.currentFlutter + step));
      this.rumbleGain.gain.setTargetAtTime(this.currentFlutter, this.ctx.currentTime, 0.12);
      this.scheduleFlutter();
    }, delay);
  }

  private scheduleCrackle(customDelay?: number): void {
    if (!this.running) return;
    const delay = customDelay ?? 160 + Math.random() * 780;
    this.crackleTimer = window.setTimeout(() => {
      if (!this.running) return;
      const cluster = Math.random() < 0.35 ? 2 + Math.floor(Math.random() * 2) : 1;
      for (let i = 0; i < cluster; i += 1) {
        this.spawnCracklePop(i * (0.015 + Math.random() * 0.04));
      }
      this.scheduleCrackle();
    }, delay);
  }

  private spawnCracklePop(offsetSec = 0): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + offsetSec;
    const dur = 0.002 + Math.random() * 0.006;

    const src = this.ctx.createBufferSource();
    src.buffer = this.popBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800 + Math.random() * 4000, now);
    bp.Q.setValueAtTime(1.6 + Math.random() * 2.2, now);

    const g = this.ctx.createGain();
    const peak = 0.08 + Math.random() * 0.18;
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.006);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.random() * 1.1 - 0.55, now);
      src.connect(bp);
      bp.connect(g);
      g.connect(panner);
      panner.connect(this.output);
    } else {
      src.connect(bp);
      bp.connect(g);
      g.connect(this.output);
    }

    src.start(now, 0, dur + 0.01);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;

    if (this.flutterTimer !== null) {
      window.clearTimeout(this.flutterTimer);
      this.flutterTimer = null;
    }
    if (this.crackleTimer !== null) {
      window.clearTimeout(this.crackleTimer);
      this.crackleTimer = null;
    }
    if (this.rumbleSource) {
      try {
        this.rumbleSource.stop();
        this.rumbleSource.disconnect();
      } catch {
        // Already stopped
      }
      this.rumbleSource = null;
    }
    this.rumbleGain = null;
  }
}
