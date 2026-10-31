import type { Vehicle } from './types';
import { getEngineTelemetry } from './vehicleDynamics';

export type EngineAudioState = {
  speedKmh: number;
  throttle: boolean;
  brake: boolean;
  active: boolean;
  enabled: boolean;
  volume: number;
};

/**
 * Procedural engine audio, not a recording of any manufacturer.
 * No context is created until unlock() is called from a user's gesture.
 */
export class VehicleEngineAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private voices: OscillatorNode[] = [];
  private voiceGains: GainNode[] = [];
  private noise: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private disposed = false;

  async unlock(): Promise<void> {
    if (this.disposed) return;
    if (!this.context) {
      if (typeof globalThis.AudioContext !== 'function') {
        throw new Error('Bu tarayıcı motor sesi için gereken Web Audio desteğini sunmuyor.');
      }
      const context = new AudioContext({ latencyHint: 'interactive' });
      this.context = context;
      const master = context.createGain();
      master.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      filter.Q.value = 0.7;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;
      filter.connect(master);
      master.connect(compressor);
      compressor.connect(context.destination);
      this.master = master;
      this.filter = filter;
      this.compressor = compressor;
      const amplitudes = [0.5, 0.17, 0.09];
      for (let index = 0; index < amplitudes.length; index += 1) {
        const oscillator = context.createOscillator();
        oscillator.type = index === 0 ? 'sawtooth' : index === 1 ? 'triangle' : 'sine';
        oscillator.frequency.value = 50 * (index + 1);
        const gain = context.createGain();
        gain.gain.value = amplitudes[index];
        oscillator.connect(gain);
        gain.connect(filter);
        oscillator.start();
        this.voices.push(oscillator);
        this.voiceGains.push(gain);
      }
      const noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = noiseBuffer.getChannelData(0);
      let seed = 123456789;
      let brown = 0;
      for (let index = 0; index < samples.length; index += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        brown = 0.88 * brown + (seed / 4294967295 * 2 - 1) * 0.12;
        samples[index] = brown;
      }
      const noise = context.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;
      const noiseGain = context.createGain();
      noiseGain.gain.value = 0.015;
      noise.connect(noiseGain);
      noiseGain.connect(filter);
      noise.start();
      this.noise = noise;
      this.noiseGain = noiseGain;
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }

  update(vehicle: Vehicle, state: EngineAudioState): void {
    const context = this.context;
    if (!context || this.disposed || !this.master || !this.filter) return;
    const audible = state.active && state.enabled && context.state === 'running';
    const volume = Number.isFinite(state.volume) ? Math.min(1, Math.max(0, state.volume)) : 0;
    const now = context.currentTime;
    this.master.gain.setTargetAtTime(audible ? volume * (state.throttle ? 0.19 : 0.11) : 0, now, 0.035);
    if (!audible) return;
    const telemetry = getEngineTelemetry(vehicle, state.speedKmh, state.throttle);
    const harmonics = telemetry.timbre === 'diesel' ? [1, 1.5, 3.02]
      : telemetry.timbre === 'classic' ? [1, 2.04, 2.98]
      : telemetry.timbre === 'sport' ? [1, 2.01, 4] : [1, 2, 3.01];
    for (let index = 0; index < this.voices.length; index += 1) {
      this.voices[index].frequency.setTargetAtTime(
        Math.min(6000, Math.max(20, telemetry.firingHz * harmonics[index])),
        now,
        0.045,
      );
    }
    const muffling = telemetry.timbre === 'diesel' ? 0.7 : telemetry.timbre === 'sport' ? 1.35 : 1;
    this.filter.frequency.setTargetAtTime(
      Math.min(4200, (340 + telemetry.rpm * 0.24 + (state.throttle ? 400 : 0)) * muffling),
      now,
      0.075,
    );
    this.noiseGain?.gain.setTargetAtTime(
      (state.throttle ? 0.045 : 0.015) + (state.brake && Math.abs(state.speedKmh) > 8 ? 0.025 : 0),
      now,
      0.08,
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const oscillator of this.voices) {
      oscillator.stop();
      oscillator.disconnect();
    }
    this.noise?.stop();
    this.noise?.disconnect();
    this.voiceGains.forEach((gain) => gain.disconnect());
    this.noiseGain?.disconnect();
    this.filter?.disconnect();
    this.master?.disconnect();
    this.compressor?.disconnect();
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => {
        // A concurrent browser teardown may already have closed the context.
      });
    }
    this.context = null;
    this.voices = [];
    this.voiceGains = [];
  }
}
