import { afterEach, describe, expect, it, vi } from "vitest";
import { SignalAudio } from "./audio";

class FakeAudioContext {
  state: AudioContextState | "interrupted" = "interrupted";
  currentTime = 0;
  sampleRate = 44_100;
  destination = {};
  resume = vi.fn(async () => { this.state = "running"; });
  close = vi.fn(async () => { this.state = "closed"; });
  createGain = () => ({
    gain: { value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  });
  createDynamicsCompressor = () => ({
    threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 },
    attack: { value: 0 }, release: { value: 0 }, connect: vi.fn(),
  });
  createBuffer = () => ({ getChannelData: () => new Float32Array(64) });
  createOscillator = () => ({
    type: "sine",
    frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), onended: null,
  });
  createBiquadFilter = () => ({
    type: "lowpass", frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(),
  });
  createBufferSource = () => ({
    buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), onended: null,
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("signal audio", () => {
  it("resumes an interrupted context and emits the requested cue", async () => {
    const context = new FakeAudioContext();
    const Constructor = class {
      constructor() { return context; }
    };
    vi.stubGlobal("window", { AudioContext: Constructor });
    const onCue = vi.fn();
    const audio = new SignalAudio({ onCue });
    audio.play("orb");
    await vi.waitFor(() => expect(onCue).toHaveBeenCalledWith("orb"));
    expect(context.resume).toHaveBeenCalledTimes(1);
    audio.dispose();
  });

  it("does not resume or emit when sound is disabled", async () => {
    const context = new FakeAudioContext();
    const Constructor = class {
      constructor() { return context; }
    };
    vi.stubGlobal("window", { AudioContext: Constructor });
    const onCue = vi.fn();
    const audio = new SignalAudio({ onCue });
    audio.setEnabled(false);
    audio.play("move");
    await Promise.resolve();
    expect(context.resume).not.toHaveBeenCalled();
    expect(onCue).not.toHaveBeenCalled();
    audio.dispose();
  });
});
