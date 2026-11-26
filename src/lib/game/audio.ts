export type AudioCue =
  | "ui"
  | "light"
  | "go"
  | "move"
  | "orb"
  | "clip"
  | "crash"
  | "finish"
  | "pause";

interface AudioEngineOptions {
  onState?: (state: AudioContextState | "unavailable") => void;
  onCue?: (cue: AudioCue) => void;
}

export class SignalAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private effects: GainNode | null = null;
  private interfaceBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = true;
  private readonly options: AudioEngineOptions;

  constructor(options: AudioEngineOptions = {}) {
    this.options = options;
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(enabled ? 0.5 : 0, this.context.currentTime, 0.02);
    }
    this.options.onState?.(this.state);
  }

  get state(): AudioContextState | "unavailable" {
    return this.context?.state ?? "unavailable";
  }

  async unlock() {
    if (!this.context) this.createGraph();
    if (!this.context) return;
    const state = this.context.state as AudioContextState | "interrupted";
    if (state === "suspended" || state === "interrupted") {
      try {
        await this.context.resume();
      } catch {
        // The next real gesture will try again.
      }
    }
    this.options.onState?.(this.context.state);
  }

  play(cue: AudioCue) {
    if (!this.enabled) return;
    if (!this.context) {
      void this.unlock().then(() => {
        if (this.enabled && this.context?.state === "running") this.emit(cue);
      });
      return;
    }
    if (!this.effects || !this.interfaceBus) return;
    const state = this.context.state as AudioContextState | "interrupted";
    if (state === "suspended" || state === "interrupted") {
      void this.unlock().then(() => {
        if (this.enabled && this.context?.state === "running") this.emit(cue);
      });
      return;
    }
    if (this.context.state !== "running") return;
    this.emit(cue);
  }

  private emit(cue: AudioCue) {
    if (!this.context || !this.effects || !this.interfaceBus) return;
    const now = this.context.currentTime;
    switch (cue) {
      case "ui":
        this.tone(440, 660, 0.055, "sine", 0.035, now, this.interfaceBus);
        break;
      case "light":
        this.tone(220, 220, 0.035, "square", 0.018, now, this.interfaceBus);
        break;
      case "go":
        this.tone(523, 523, 0.08, "triangle", 0.05, now, this.interfaceBus);
        this.tone(659, 659, 0.08, "triangle", 0.045, now + 0.055, this.interfaceBus);
        this.tone(784, 784, 0.12, "triangle", 0.05, now + 0.11, this.interfaceBus);
        break;
      case "move":
        this.tone(240, 360, 0.035, "sine", 0.026, now, this.effects);
        break;
      case "orb":
        this.tone(880, 880, 0.055, "sine", 0.045, now, this.effects);
        this.tone(1320, 1320, 0.085, "sine", 0.035, now + 0.045, this.effects);
        break;
      case "clip":
        this.tone(330, 220, 0.06, "triangle", 0.035, now, this.effects);
        break;
      case "crash":
        this.tone(110, 45, 0.18, "sawtooth", 0.045, now, this.effects);
        this.noiseBurst(now, 0.14, 0.05, 520);
        break;
      case "finish":
        [523, 659, 784, 1046].forEach((frequency, index) => {
          this.tone(frequency, frequency, 0.16, "triangle", 0.04, now + index * 0.09, this.interfaceBus!);
        });
        break;
      case "pause":
        this.tone(330, 220, 0.08, "sine", 0.025, now, this.interfaceBus);
        break;
    }
    this.options.onCue?.(cue);
  }

  dispose() {
    if (this.context) void this.context.close();
    this.context = null;
    this.master = null;
    this.effects = null;
    this.interfaceBus = null;
    this.noise = null;
    this.options.onState?.("unavailable");
  }

  private createGraph() {
    const AudioContextConstructor = window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextConstructor) {
      this.options.onState?.("unavailable");
      return;
    }
    try {
      this.context = new AudioContextConstructor();
      this.master = this.context.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.18;
      this.effects = this.context.createGain();
      this.effects.gain.value = 0.8;
      this.interfaceBus = this.context.createGain();
      this.interfaceBus.gain.value = 0.55;
      this.effects.connect(this.master);
      this.interfaceBus.connect(this.master);
      this.master.connect(compressor);
      compressor.connect(this.context.destination);
      this.noise = this.context.createBuffer(1, Math.floor(this.context.sampleRate * 0.2), this.context.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
      this.options.onState?.(this.context.state);
    } catch {
      this.context = null;
      this.options.onState?.("unavailable");
    }
  }

  private tone(
    startFrequency: number,
    endFrequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    when: number,
    destination: AudioNode,
  ) {
    if (!this.context) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startFrequency, when);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), when + duration);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(when);
    oscillator.stop(when + duration + 0.01);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  private noiseBurst(when: number, duration: number, volume: number, cutoff: number) {
    if (!this.context || !this.noise || !this.effects) return;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noise;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.effects);
    source.start(when);
    source.stop(when + duration + 0.01);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
}
