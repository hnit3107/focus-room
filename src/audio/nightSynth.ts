/**
 * Peaceful Summer Night Crickets Synthesizer (100% offline Web Audio API).
 * Pairs a very soft warm night-air floor with 2 distant stereo-panned cricket voices
 * pulsing gentle 3.9–4.45 kHz chirps followed by calm natural rests.
 */
interface CricketVoice {
  freq: number;
  pan: number;
  timer: number | null;
}

export class NightSynth {
  private ctx: AudioContext;
  private output: GainNode;
  private running = false;
  private airSource: AudioBufferSourceNode | null = null;
  private voices: CricketVoice[] = [];
  private airBuffer: AudioBuffer;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.output.connect(destination);

    this.airBuffer = this.createNightAirLoop(7.0, 0.18);
  }

  private createNightAirLoop(seconds: number, targetRms: number): AudioBuffer {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = b0 + b1 + b2 + white * 0.015;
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
        data[i] = Math.max(-0.8, Math.min(0.8, data[i] * g));
      }
    }
    return buffer;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    const now = this.ctx.currentTime;

    const airSrc = this.ctx.createBufferSource();
    airSrc.buffer = this.airBuffer;
    airSrc.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);

    const airGain = this.ctx.createGain();
    airGain.gain.setValueAtTime(0.14, now);

    airSrc.connect(lp);
    lp.connect(airGain);
    airGain.connect(this.output);
    airSrc.start(now);
    this.airSource = airSrc;

    this.voices = [
      { freq: 3960, pan: -0.55, timer: null },
      { freq: 4380, pan: 0.48, timer: null },
    ];

    this.scheduleCricket(this.voices[0], 180);
    this.scheduleCricket(this.voices[1], 1150);
  }

  private scheduleCricket(voice: CricketVoice, customDelay?: number): void {
    if (!this.running) return;
    const delay = customDelay ?? 1200 + Math.random() * 2300;
    voice.timer = window.setTimeout(() => {
      if (!this.running) return;
      this.spawnChirp(voice);
      this.scheduleCricket(voice);
    }, delay);
  }

  private spawnChirp(voice: CricketVoice): void {
    if (this.ctx.state !== 'running') return;
    const baseTime = this.ctx.currentTime;
    const pulses = 3 + Math.floor(Math.random() * 2);
    const freqJitter = voice.freq * (0.985 + Math.random() * 0.03);

    let target: AudioNode = this.output;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(voice.pan, baseTime);
      panner.connect(this.output);
      target = panner;
    }

    // Soften high tone so it stays cozy and never piercing
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5000, baseTime);
    lp.connect(target);

    for (let i = 0; i < pulses; i += 1) {
      const t = baseTime + i * 0.068;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqJitter, t);

      const g = this.ctx.createGain();
      const peak = 0.042 + Math.random() * 0.022;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);

      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;

    for (const v of this.voices) {
      if (v.timer !== null) {
        window.clearTimeout(v.timer);
        v.timer = null;
      }
    }
    this.voices = [];

    if (this.airSource) {
      try {
        this.airSource.stop();
        this.airSource.disconnect();
      } catch {
        // Already stopped
      }
      this.airSource = null;
    }
  }
}
