/**
 * Procedural Mechanical Keyboard Synthesizer (100% offline Web Audio API).
 * Synthesizes warm thocky/tactile keystrokes arranged in human-paced typing bursts
 * with occasional deeper space bar presses and natural thinking pauses.
 */
export class KeyboardSynth {
  private ctx: AudioContext;
  private output: GainNode;
  private running = false;
  private timer: number | null = null;
  private burstRemaining = 0;
  private clickBuffer: AudioBuffer;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.output.connect(destination);

    this.clickBuffer = this.createClickNoiseBuffer(0.028);
  }

  private createClickNoiseBuffer(seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const env = Math.exp(-i / (length * 0.24));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    return buffer;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.burstRemaining = 3 + Math.floor(Math.random() * 9);
    // Fire first keystroke within 60ms for instant audible feedback
    this.scheduleNext(45);
  }

  private scheduleNext(customDelay?: number): void {
    if (!this.running) return;

    let delay = customDelay;
    if (delay === undefined) {
      if (this.burstRemaining > 0) {
        delay = 75 + Math.random() * 105;
        this.burstRemaining -= 1;
      } else {
        // Natural thinking pause between phrases/words
        delay = 420 + Math.random() * 880;
        this.burstRemaining = 3 + Math.floor(Math.random() * 9);
      }
    }

    this.timer = window.setTimeout(() => {
      if (!this.running) return;
      const isSpace = this.burstRemaining === 0 ? Math.random() < 0.65 : Math.random() < 0.14;
      this.playKeystroke(isSpace);
      this.scheduleNext();
    }, delay);
  }

  private playKeystroke(isSpace: boolean): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.88 + Math.random() * 0.26;
    const vel = 0.8 + Math.random() * 0.32;

    let target: AudioNode = this.output;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(isSpace ? 0 : Math.random() * 0.55 - 0.275, now);
      panner.connect(this.output);
      target = panner;
    }

    // 1. Thocky keycap body resonance (warm pitch drop)
    const bodyOsc = this.ctx.createOscillator();
    bodyOsc.type = 'triangle';
    const startFreq = (isSpace ? 155 : 235) * pitchJitter;
    const endFreq = (isSpace ? 56 : 74) * pitchJitter;
    bodyOsc.frequency.setValueAtTime(startFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.032);

    const bodyLp = this.ctx.createBiquadFilter();
    bodyLp.type = 'lowpass';
    bodyLp.frequency.setValueAtTime(isSpace ? 480 : 760, now);

    const bodyGain = this.ctx.createGain();
    const bodyPeak = (isSpace ? 0.42 : 0.32) * vel;
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(bodyPeak, now + 0.0025);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + (isSpace ? 0.062 : 0.04));

    bodyOsc.connect(bodyLp);
    bodyLp.connect(bodyGain);
    bodyGain.connect(target);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.075);

    // 2. Tactile switch bump / stem contact (1600–2800 Hz)
    const clickSrc = this.ctx.createBufferSource();
    clickSrc.buffer = this.clickBuffer;

    const clickBp = this.ctx.createBiquadFilter();
    clickBp.type = 'bandpass';
    clickBp.frequency.setValueAtTime((isSpace ? 1600 : 2200) * pitchJitter, now);
    clickBp.Q.setValueAtTime(1.5, now);

    const clickGain = this.ctx.createGain();
    const clickPeak = (isSpace ? 0.24 : 0.32) * vel;
    clickGain.gain.setValueAtTime(clickPeak, now);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

    clickSrc.connect(clickBp);
    clickBp.connect(clickGain);
    clickGain.connect(target);
    clickSrc.start(now);
    clickSrc.stop(now + 0.025);

    // 3. Quiet key-release upstroke
    const upTime = now + 0.052 + Math.random() * 0.028;
    const upSrc = this.ctx.createBufferSource();
    upSrc.buffer = this.clickBuffer;

    const upBp = this.ctx.createBiquadFilter();
    upBp.type = 'bandpass';
    upBp.frequency.setValueAtTime((isSpace ? 1650 : 2650) * pitchJitter, upTime);
    upBp.Q.setValueAtTime(2.1, upTime);

    const upGain = this.ctx.createGain();
    upGain.gain.setValueAtTime(0.09 * vel, upTime);
    upGain.gain.exponentialRampToValueAtTime(0.0001, upTime + 0.014);

    upSrc.connect(upBp);
    upBp.connect(upGain);
    upGain.connect(target);
    upSrc.start(upTime);
    upSrc.stop(upTime + 0.02);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
