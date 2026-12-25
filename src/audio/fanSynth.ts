/**
 * Smooth Desk Fan Synthesizer (100% offline Web Audio API).
 * Produces a steady, comforting air cushion from uncorrelated stereo pink/brown noise
 * filtered smoothly (HPF 65 Hz -> LPF 460 Hz) with a subtle warm motor hump (165 Hz).
 */
export class FanSynth {
  private ctx: AudioContext;
  private output: GainNode;
  private running = false;
  private source: AudioBufferSourceNode | null = null;
  private fanBuffer: AudioBuffer;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.output.connect(destination);

    this.fanBuffer = this.createFanNoiseLoop(8.0, 0.24);
  }

  private createFanNoiseLoop(seconds: number, targetRms: number): AudioBuffer {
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

        data[i] = pink * 0.52 + brown * 1.65;
      }

      const fadeLen = Math.floor(sampleRate * 0.25);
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

  public start(): void {
    if (this.running) return;
    this.running = true;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.fanBuffer;
    src.loop = true;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(65, now);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(460, now);
    lp.Q.setValueAtTime(0.55, now);

    const body = this.ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.setValueAtTime(165, now);
    body.Q.setValueAtTime(1.1, now);
    body.gain.setValueAtTime(2.6, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);

    src.connect(hp);
    hp.connect(lp);
    lp.connect(body);
    body.connect(gain);
    gain.connect(this.output);
    src.start(now);

    this.source = src;
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {
        // Already stopped
      }
      this.source = null;
    }
  }
}
