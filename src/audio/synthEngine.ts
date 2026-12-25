import type { TrackId } from '../types/rhythm';

/**
 * Pure Web Audio API percussion synthesizer (zero external samples).
 * Generates Kick, Snare, and Hi-Hat with continuous velocity support for ghost notes.
 */
export class PercussionSynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.8;
  private enabled = true;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getCurrentTime(): number {
    return this.ensureContext().currentTime;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? this.volume : 0,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? this.volume : 0,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public trigger(track: TrackId, time: number, velocity = 1.0, accented = false): void {
    if (!this.enabled || velocity <= 0.001) return;
    const ctx = this.ensureContext();
    const dest = this.compressor!;
    const vel = Math.max(0.05, Math.min(1.18, accented ? velocity * 1.16 : velocity));

    switch (track) {
      case 'kick':
        this.triggerKick(ctx, dest, time, vel, accented);
        break;
      case 'snare':
        this.triggerSnare(ctx, dest, time, vel, accented);
        break;
      case 'hat':
        this.triggerHat(ctx, dest, time, vel, accented);
        break;
    }
  }

  private triggerKick(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    vel: number,
    accented = false
  ): void {
    // Sub/body sine sweep
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const startFreq = (accented ? 155 : 125) + 45 * vel;
    const endFreq = 42;
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.085);

    const decay = 0.16 + 0.14 * vel;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(Math.min(1.0, 0.92 * vel), time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + decay + 0.02);

    // Punch click transient
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(accented ? 1350 : 900, time);
    clickOsc.frequency.exponentialRampToValueAtTime(120, time + 0.015);
    clickGain.gain.setValueAtTime((accented ? 0.42 : 0.26) * vel, time);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);

    clickOsc.connect(clickGain);
    clickGain.connect(dest);
    clickOsc.start(time);
    clickOsc.stop(time + 0.022);
  }

  private triggerSnare(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    vel: number,
    accented = false
  ): void {
    // Filtered noise snare wires
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((accented ? 2200 : 1600) + 800 * vel, time);
      bp.Q.value = accented ? 0.7 : 0.85;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(750, time);

      const nGain = ctx.createGain();
      const nDecay = 0.09 + (accented ? 0.14 : 0.1) * vel;
      nGain.gain.setValueAtTime(0.0001, time);
      nGain.gain.linearRampToValueAtTime(Math.min(0.95, 0.65 * vel), time + 0.002);
      nGain.gain.exponentialRampToValueAtTime(0.0001, time + nDecay);

      noise.connect(bp);
      bp.connect(hp);
      hp.connect(nGain);
      nGain.connect(dest);
      noise.start(time);
      noise.stop(time + nDecay + 0.02);
    }

    // Resonant drum body
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(accented ? 235 : 205, time);
    body.frequency.exponentialRampToValueAtTime(122, time + 0.065);

    bGain.gain.setValueAtTime(Math.min(0.75, 0.45 * vel), time);
    bGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.095);

    body.connect(bGain);
    bGain.connect(dest);
    body.start(time);
    body.stop(time + 0.11);
  }

  private triggerHat(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    vel: number,
    accented = false
  ): void {
    const decay = (accented ? 0.06 : 0.032) + 0.035 * vel;

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime((accented ? 5800 : 6800) + 1800 * vel, time);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(Math.min(0.58, 0.36 * vel), time + 0.0015);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

      noise.connect(hp);
      hp.connect(gain);
      gain.connect(dest);
      noise.start(time);
      noise.stop(time + decay + 0.015);
    }

    // Subtle metallic sheen
    const freqs = [620, 937, 1341];
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(accented ? 10200 : 9200, time);
    bp.Q.value = 1.4;

    const mGain = ctx.createGain();
    mGain.gain.setValueAtTime((accented ? 0.13 : 0.08) * vel, time);
    mGain.gain.exponentialRampToValueAtTime(0.0001, time + decay * 0.85);

    bp.connect(mGain);
    mGain.connect(dest);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, time);
      osc.connect(bp);
      osc.start(time);
      osc.stop(time + decay + 0.01);
    }
  }
}
