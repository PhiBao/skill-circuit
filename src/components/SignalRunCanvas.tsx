"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  advanceTick,
  courseEvent,
  createGameState,
  EVENT_EVERY_TICKS,
  hasObstacle,
  MAX_TICKS,
  TICKS_PER_BATCH,
  type GameState,
} from "@/lib/game/engine";
import { replayRun } from "@/lib/game/replay";
import { GameControls, type GamePhase } from "@/components/GameControls";
import { SignalAudio, type AudioCue } from "@/lib/game/audio";
import { damp, traumaOffset } from "@/lib/game/feel";
import {
  defaultFeedbackSettings,
  loadFeedbackSettings,
  saveFeedbackSettings,
  type FeedbackSettings,
} from "@/lib/game/feedback-settings";

const TICK_MS = 100;
const BEST_KEY = "skill-circuit:practice-best:v1";

export interface PracticeResult {
  seed: bigint;
  actions: number[];
  state: GameState;
}

interface SignalRunCanvasProps {
  seed: bigint;
  mode?: "practice" | "verified";
  courseLabel?: string;
  onComplete: (result: PracticeResult) => void | Promise<void>;
  onBatch?: (batchIndex: number, actions: number[]) => void | Promise<void>;
  onError?: (error: Error) => void;
}

interface Point {
  x: number;
  y: number;
}

export function SignalRunCanvas({
  seed,
  mode = "practice",
  courseLabel = "Practice course",
  onComplete,
  onBatch,
  onError,
}: SignalRunCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<GamePhase>("staging");
  const actionsRef = useRef<number[]>([]);
  const inputQueueRef = useRef<number[]>([]);
  const batchStartRef = useRef(0);
  const batchIndexRef = useRef(0);
  const finishedRef = useRef(false);
  const accumulatorRef = useRef(0);
  const lastFrameRef = useRef(0);
  const pointerStartRef = useRef<Point | null>(null);
  const judgementTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  const onBatchRef = useRef(onBatch);
  const onErrorRef = useRef(onError);
  const personalBestAtStartRef = useRef(0);
  const audioRef = useRef<SignalAudio | null>(null);
  const feedbackRef = useRef<FeedbackSettings>(defaultFeedbackSettings);
  const reducedMotionRef = useRef(false);
  const renderLaneRef = useRef<number | null>(null);
  const renderLastRef = useRef(0);
  const traumaRef = useRef(0);
  const hitFlashRef = useRef(0);
  const orbBurstRef = useRef<{ lane: number; age: number } | null>(null);
  const completionTimerRef = useRef<number | null>(null);

  const [phase, setPhase] = useState<GamePhase>("staging");
  const [liveState, setLiveState] = useState<GameState>(() => createGameState(seed));
  const stateRef = useRef<GameState>(liveState);
  const [startLight, setStartLight] = useState(0);
  const [resumeCount, setResumeCount] = useState(3);
  const [judgement, setJudgement] = useState<string | null>(null);
  const [personalBest, setPersonalBest] = useState(0);
  const [pbBaseline, setPbBaseline] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackSettings>(defaultFeedbackSettings);
  const [audioState, setAudioState] = useState<AudioContextState | "unavailable">("unavailable");
  const [cueCount, setCueCount] = useState(0);
  const [lastCue, setLastCue] = useState<{ name: AudioCue; tick: number } | null>(null);
  const [lastOrbTick, setLastOrbTick] = useState<number | null>(null);
  const [lastCrashTick, setLastCrashTick] = useState<number | null>(null);
  const [hapticsAvailable, setHapticsAvailable] = useState(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    onBatchRef.current = onBatch;
    onErrorRef.current = onError;
  }, [onBatch, onComplete, onError]);

  useEffect(() => {
    const audio = new SignalAudio({
      onState: setAudioState,
      onCue: (cue) => {
        setCueCount((count) => count + 1);
        setLastCue({ name: cue, tick: stateRef.current.tick });
      },
    });
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const settings = loadFeedbackSettings();
      feedbackRef.current = settings;
      setFeedback(settings);
      audioRef.current?.setEnabled(settings.sound);
      setHapticsAvailable(typeof navigator.vibrate === "function");
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      reducedMotionRef.current = media.matches;
      const onChange = () => { reducedMotionRef.current = media.matches; };
      media.addEventListener("change", onChange);
      cleanupMedia = () => media.removeEventListener("change", onChange);
    }, 0);
    let cleanupMedia: (() => void) | undefined;
    return () => {
      window.clearTimeout(timer);
      cleanupMedia?.();
    };
  }, []);

  const updatePhase = useCallback((next: GamePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const playCue = useCallback((cue: AudioCue) => {
    audioRef.current?.play(cue);
  }, []);

  const vibrate = useCallback((pattern: number | number[]) => {
    if (!feedbackRef.current.haptics || typeof navigator.vibrate !== "function") return;
    navigator.vibrate(pattern);
  }, []);

  const ensureAudio = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.setEnabled(feedbackRef.current.sound);
    await audio.unlock();
    audio.play("ui");
  }, []);

  const setFeedbackOption = useCallback((key: keyof FeedbackSettings, value: boolean) => {
    const next = { ...feedbackRef.current, [key]: value };
    feedbackRef.current = next;
    saveFeedbackSettings(next);
    setFeedback(next);
    if (key === "sound") {
      audioRef.current?.setEnabled(value);
      if (value) void audioRef.current?.unlock();
    }
  }, []);

  const pauseRun = useCallback(() => {
    if (mode === "verified" || phaseRef.current !== "running") return;
    updatePhase("paused");
    playCue("pause");
  }, [mode, playCue, updatePhase]);

  const resetClock = useCallback(() => {
    accumulatorRef.current = 0;
    lastFrameRef.current = performance.now();
  }, []);

  const startResumeCountdown = useCallback(() => {
    inputQueueRef.current = [];
    setResumeCount(3);
    updatePhase("resume");
    resetClock();
    playCue("ui");
  }, [playCue, resetClock, updatePhase]);

  const beginResume = useCallback(() => {
    if (phaseRef.current !== "running") return;
    startResumeCountdown();
  }, [startResumeCountdown]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = Number(window.localStorage.getItem(BEST_KEY) || 0);
        if (Number.isFinite(stored) && stored >= 0) setPersonalBest(stored);
      } catch {
        setPersonalBest(0);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (mode === "practice") beginResume();
      } else {
        void audioRef.current?.unlock();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [beginResume, mode]);

  useEffect(() => {
    if (phase !== "countdown") return;
    const timers = [
      window.setTimeout(() => { setStartLight(1); playCue("light"); }, 400),
      window.setTimeout(() => { setStartLight(2); playCue("light"); }, 800),
      window.setTimeout(() => { setStartLight(3); playCue("light"); }, 1_200),
      window.setTimeout(() => {
        updatePhase("running");
        resetClock();
        playCue("go");
        vibrate([25]);
      }, 1_600),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [phase, playCue, resetClock, updatePhase, vibrate]);

  useEffect(() => {
    if (phase !== "resume") return;
    let count = 3;
    const timer = window.setInterval(() => {
      count -= 1;
      if (count === 0) {
        window.clearInterval(timer);
        updatePhase("running");
        resetClock();
        playCue("go");
        vibrate([25]);
      } else {
        setResumeCount(count);
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [phase, playCue, resetClock, updatePhase, vibrate]);

  const dispatchAction = useCallback((action: number) => {
    if (phaseRef.current !== "running" || finishedRef.current) return;
    inputQueueRef.current.push(action);
    playCue("move");
    vibrate(6);
  }, [playCue, vibrate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const key = event.key.toLowerCase();
      if ((key === "arrowleft" || key === "a") && phaseRef.current === "running") {
        event.preventDefault();
        dispatchAction(1);
      } else if ((key === "arrowright" || key === "d") && phaseRef.current === "running") {
        event.preventDefault();
        dispatchAction(2);
      } else if (mode === "practice" && !event.repeat && (key === "p" || key === "escape")) {
        if (phaseRef.current === "running") {
          event.preventDefault();
          pauseRun();
        } else if (phaseRef.current === "paused") {
          event.preventDefault();
          startResumeCountdown();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatchAction, mode, pauseRun, startResumeCountdown]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    let frame = 0;
    let width = 0;
    let height = 0;
    let pixelRatio = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const showJudgement = (text: string) => {
      setJudgement(text);
      if (judgementTimerRef.current !== null) {
        window.clearTimeout(judgementTimerRef.current);
      }
      judgementTimerRef.current = window.setTimeout(() => setJudgement(null), 500);
    };

    const reportError = (error: unknown) => {
      if (!finishedRef.current) {
        inputQueueRef.current = [];
        updatePhase("paused");
      }
      onErrorRef.current?.(error instanceof Error ? error : new Error(String(error)));
    };

    const flushBatch = () => {
      const actions = actionsRef.current.slice(batchStartRef.current);
      if (actions.length === 0) return;
      try {
        void Promise.resolve(onBatchRef.current?.(batchIndexRef.current, actions)).catch(reportError);
      } catch (error) {
        reportError(error);
      }
      batchIndexRef.current += 1;
      batchStartRef.current = actionsRef.current.length;
    };

    const step = () => {
      if (finishedRef.current) return;
      const action = inputQueueRef.current.shift() ?? 0;
      const previous = stateRef.current;
      const next = advanceTick(previous, seed, action);
      actionsRef.current.push(action);
      stateRef.current = next;
      setLiveState(next);

      if ((previous.tick + 1) % 6 === 0) {
        const event = courseEvent(seed, Math.floor(previous.tick / 6));
        if (next.collisions > previous.collisions) {
          showJudgement("CRASH");
          traumaRef.current = 1;
          hitFlashRef.current = 1;
          playCue("crash");
          setLastCrashTick(next.tick);
          vibrate([35, 25, 55]);
        } else if (previous.tick < previous.invulnerableUntil && hasObstacle(event, next.lane)) {
          showJudgement("CLIP");
          traumaRef.current = Math.max(traumaRef.current, 0.3);
          hitFlashRef.current = Math.max(hitFlashRef.current, 0.45);
          playCue("clip");
          vibrate(12);
        } else if (event.orbLane === next.lane) {
          showJudgement("PERFECT LINE");
          orbBurstRef.current = { lane: next.lane, age: 0 };
          playCue("orb");
          setLastOrbTick(next.tick);
          vibrate(8);
        } else {
          showJudgement("CLEAN");
        }
      }

      if (next.tick % TICKS_PER_BATCH === 0 || next.finished) flushBatch();

      if (next.finished) {
        finishedRef.current = true;
        updatePhase("finished");
        const completedCleanly = next.shields > 0;
        if (completedCleanly) {
          playCue("finish");
          vibrate([20, 45, 20]);
        }
        const batches: number[][] = [];
        for (let index = 0; index < actionsRef.current.length; index += TICKS_PER_BATCH) {
          batches.push(actionsRef.current.slice(index, index + TICKS_PER_BATCH));
        }
        const replay = replayRun(seed, batches);
        if (mode === "practice" && replay.state.score > personalBestAtStartRef.current) {
          setPersonalBest(replay.state.score);
          try {
            window.localStorage.setItem(BEST_KEY, String(replay.state.score));
          } catch {
            // Practice remains usable when storage is unavailable.
          }
        }
        completionTimerRef.current = window.setTimeout(() => {
          try {
            void Promise.resolve(onCompleteRef.current({
              seed,
              actions: [...actionsRef.current],
              state: replay.state,
            })).catch(reportError);
          } catch (error) {
            reportError(error);
          }
        }, completedCleanly ? 520 : 280);
      }
    };

    const draw = (now: number) => {
      const delta = renderLastRef.current === 0 ? 0 : Math.min((now - renderLastRef.current) / 1000, 0.1);
      renderLastRef.current = now;
      if (renderLaneRef.current === null) renderLaneRef.current = stateRef.current.lane;
      renderLaneRef.current = damp(renderLaneRef.current, stateRef.current.lane, 30, delta);
      traumaRef.current = Math.max(0, traumaRef.current - delta * 3.5);
      hitFlashRef.current = Math.max(0, hitFlashRef.current - delta * 6);
      if (orbBurstRef.current) {
        orbBurstRef.current.age += delta;
        if (orbBurstRef.current.age > 0.28) orbBurstRef.current = null;
      }
      const shake = traumaOffset(traumaRef.current, now / 1000, reducedMotionRef.current);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      drawCourse(context, width, height, stateRef.current, seed, phaseRef.current, accumulatorRef.current / TICK_MS, {
        playerLane: renderLaneRef.current,
        shakeX: shake.x,
        shakeY: shake.y,
        hitFlash: hitFlashRef.current,
        orbBurst: orbBurstRef.current,
        reducedMotion: reducedMotionRef.current,
      });
    };

    const loop = (now: number) => {
      if (phaseRef.current === "running" && !finishedRef.current) {
        if (lastFrameRef.current === 0) lastFrameRef.current = now;
        const maxCatchUp = mode === "verified" ? MAX_TICKS * TICK_MS : 250;
        accumulatorRef.current += Math.min(now - lastFrameRef.current, maxCatchUp);
        lastFrameRef.current = now;
        while (accumulatorRef.current >= TICK_MS && !finishedRef.current) {
          accumulatorRef.current -= TICK_MS;
          step();
        }
      } else {
        lastFrameRef.current = now;
      }
      draw(now);
      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      if (judgementTimerRef.current !== null) {
        window.clearTimeout(judgementTimerRef.current);
      }
      if (completionTimerRef.current !== null) {
        window.clearTimeout(completionTimerRef.current);
      }
    };
  }, [mode, playCue, resetClock, seed, updatePhase, vibrate]);

  const startPractice = () => {
    void ensureAudio();
    personalBestAtStartRef.current = personalBest;
    setPbBaseline(personalBest);
    setStartLight(0);
    stateRef.current = createGameState(seed);
    actionsRef.current = [];
    inputQueueRef.current = [];
    batchStartRef.current = 0;
    batchIndexRef.current = 0;
    finishedRef.current = false;
    if (completionTimerRef.current !== null) {
      window.clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    accumulatorRef.current = 0;
    renderLaneRef.current = stateRef.current.lane;
    traumaRef.current = 0;
    hitFlashRef.current = 0;
    orbBurstRef.current = null;
    setLastOrbTick(null);
    setLastCrashTick(null);
    setLiveState(stateRef.current);
    setJudgement(null);
    updatePhase("countdown");
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== "running") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start || phaseRef.current !== "running") return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) {
      dispatchAction(dx > 0 ? 2 : 1);
      return;
    }
    if (Math.abs(dx) <= 24 && Math.abs(dy) <= 24) {
      const rect = event.currentTarget.getBoundingClientRect();
      dispatchAction(event.clientX - rect.left < rect.width / 2 ? 1 : 2);
    }
  };

  const secondsLeft = Math.max(0, Math.ceil((MAX_TICKS - liveState.tick) / 10));
  const incomingLane = mode === "practice"
    ? courseEvent(seed, Math.floor(liveState.tick / EVENT_EVERY_TICKS)).orbLane
    : null;
  const incomingLabel = incomingLane === null ? null : ["LEFT", "CENTER", "RIGHT"][incomingLane];
  const pbDelta = pbBaseline > 0
    ? liveState.score - pbBaseline
    : null;
  const seedLabel = seed.toString(16).padStart(16, "0").slice(0, 8).toUpperCase();

  return (
    <section
      className="panel run-panel"
      aria-labelledby="run-title"
      data-audio-state={audioState}
      data-cue-count={cueCount}
      data-last-cue={lastCue?.name ?? ""}
      data-last-cue-tick={lastCue?.tick ?? ""}
      data-last-orb-tick={lastOrbTick ?? ""}
      data-last-crash-tick={lastCrashTick ?? ""}
      data-sound-enabled={feedback.sound}
      data-haptics-enabled={feedback.haptics}
    >
      <div className="panel-head">
        <h2 className="panel-title" id="run-title">Signal Run</h2>
        <span className={mode === "verified" ? "verified-badge" : "practice-badge"}>
          {mode === "verified" ? "Verified cup run" : "Practice — not verified"}
        </span>
      </div>
      <div className="run-telemetry">
        <div className={`run-clock${phase === "running" && secondsLeft <= 10 ? " run-clock-urgent" : ""}`}>
          <span className="run-clock-value">{String(secondsLeft).padStart(2, "0")}</span>
          <span className="run-clock-unit">SEC</span>
        </div>
        <div className="run-data">
          <span>SCORE <strong>{liveState.score.toLocaleString()}</strong></span>
          <span>SHIELDS <strong>{"■".repeat(liveState.shields)}{"□".repeat(3 - liveState.shields)}</strong></span>
          <span>ORBS <strong>{liveState.orbs}</strong></span>
          {pbDelta === null ? (
            <span className="pb-chip">PB —</span>
          ) : (
            <span className={`pb-chip${pbDelta > 0 ? " pb-chip-up" : ""}`}>
              PB {pbDelta >= 0 ? "+" : "−"}{Math.abs(pbDelta)}
            </span>
          )}
        </div>
      </div>
      {incomingLabel ? (
        <div className="practice-cue" data-incoming-lane={incomingLabel.toLowerCase()} aria-label={`Next safe lane ${incomingLabel}`}>
          <span>Next safe lane</span>
          <strong>{incomingLabel}</strong>
        </div>
      ) : null}
      <div className="feedback-strip" aria-label="Feedback settings">
        <button
          type="button"
          aria-pressed={feedback.sound}
          onClick={() => setFeedbackOption("sound", !feedback.sound)}
        >
          Sound {feedback.sound ? "on" : "off"}
        </button>
        <button
          type="button"
          aria-pressed={hapticsAvailable && feedback.haptics}
          disabled={!hapticsAvailable}
          onClick={() => setFeedbackOption("haptics", !feedback.haptics)}
        >
          Haptics {!hapticsAvailable ? "unavailable" : feedback.haptics ? "on" : "off"}
        </button>
        <span className="feedback-hint">{mode === "practice" ? "P / Esc pauses" : "No pause · keep tab visible"}</span>
      </div>
      <div className="canvas-wrap">
        <canvas
          ref={canvasRef}
          id="signal-run-canvas"
          className="signal-canvas"
          aria-label={mode === "verified" ? "Three-lane verified Signal Run course" : "Three-lane Signal Run practice course"}
          data-tick={liveState.tick}
          data-lane={liveState.lane}
          data-shields={liveState.shields}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { pointerStartRef.current = null; }}
        />
        {judgement && phase === "running" ? (
          <div className={`judgement judgement-${judgement.toLowerCase().replaceAll(" ", "-")}`} aria-hidden="true">{judgement}</div>
        ) : null}
        {phase === "staging" ? (
          <div className="run-overlay">
            <p className="eyebrow">{courseLabel} · {seedLabel}</p>
            <div className="gantry" aria-label="Start lights off">
              {[0, 1, 2].map((light) => <span key={light} className="gantry-light" />)}
              <span className="gantry-light gantry-light-go" />
            </div>
            <h3>One thumb. Three lanes. Sixty seconds.</h3>
            <p>Tap a side, swipe, or use ← / → or A / D. Avoid kerbs. Collect teal nodes.</p>
            <button className="button button-primary" type="button" onClick={startPractice}>
              {mode === "verified" ? "Start verified run" : "Start practice"}
            </button>
            <p className="overlay-note">
              {mode === "verified"
                ? "Session posted — no wallet popups during play."
                : "Practice never writes chain state or posts rank."}
            </p>
          </div>
        ) : null}
        {phase === "countdown" ? (
          <div className="run-overlay run-overlay-compact" role="status">
            <div className="gantry" aria-label={`${Math.min(startLight, 3)} of 3 start lights on${startLight === 3 ? ", go" : ""}`}>
              {[0, 1, 2].map((light) => (
                <span key={light} className={`gantry-light${startLight > light ? " gantry-light-on" : ""}`} />
              ))}
              <span className={`gantry-light gantry-light-go${startLight === 3 ? " gantry-light-go-on" : ""}`} />
            </div>
            <p>{startLight < 3 ? "Hold your line" : "GO"}</p>
          </div>
        ) : null}
        {phase === "paused" || phase === "resume" ? (
          <div className="run-overlay run-overlay-compact" role="status">
            <p className="eyebrow">Run paused</p>
            <h3>{phase === "resume" ? `Resuming ${resumeCount}` : "Clock held"}</h3>
            {phase === "paused" ? (
              <button className="button button-primary" type="button" onClick={startResumeCountdown}>
                Resume with countdown
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <GameControls
        phase={phase}
        onLeft={() => dispatchAction(1)}
        onRight={() => dispatchAction(2)}
        onPause={pauseRun}
        onResume={startResumeCountdown}
        allowPause={mode === "practice"}
      />
      <p className="sr-only" aria-live="polite">
        {phase === "running"
          ? judgement
            ? `Running. ${judgement}.`
            : "Run in progress."
          : phase === "finished"
            ? mode === "verified"
              ? "Verified run complete. Settling on base."
              : `Practice complete. Score ${liveState.score}. Not verified.`
            : phase === "resume"
              ? `Paused. Resuming in ${resumeCount}.`
              : phase === "paused"
                ? "Run paused."
                : "Practice staging."}
      </p>
    </section>
  );
}

interface CourseFeel {
  playerLane: number;
  shakeX: number;
  shakeY: number;
  hitFlash: number;
  orbBurst: { lane: number; age: number } | null;
  reducedMotion: boolean;
}

function drawCourse(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  seed: bigint,
  phase: GamePhase,
  tickProgress: number,
  feel: CourseFeel,
) {
  if (width <= 0 || height <= 0) return;
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#111417";
  context.fillRect(0, 0, width, height);

  const padding = Math.max(12, width * 0.04);
  const courseWidth = width - padding * 2;
  const laneWidth = courseWidth / 3;
  const hitY = height * 0.68;
  const playerY = height * 0.82;
  const blockHeight = Math.max(28, height * 0.075);

  context.save();
  context.translate(feel.shakeX, feel.shakeY);

  for (let lane = 0; lane < 3; lane += 1) {
    context.fillStyle = lane === 1 ? "#1b1f23" : "#171b1f";
    context.fillRect(padding + lane * laneWidth, 0, laneWidth, height);
  }

  context.strokeStyle = "#2e343a";
  context.lineWidth = 2;
  for (let lane = 0; lane <= 3; lane += 1) {
    const x = padding + lane * laneWidth;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }

  context.strokeStyle = "#ffb000";
  context.beginPath();
  context.moveTo(padding, hitY);
  context.lineTo(width - padding, hitY);
  context.stroke();

  context.fillStyle = "#9aa3ab";
  context.font = '12px "SF Mono", ui-monospace, monospace';
  context.textAlign = "left";
  context.fillText("HIT LINE", padding + 4, hitY - 8);

  const eventIndex = Math.floor(state.tick / EVENT_EVERY_TICKS);
  if (eventIndex < 100 && phase !== "finished") {
    const event = courseEvent(seed, eventIndex);
    const progress = ((state.tick % EVENT_EVERY_TICKS) + tickProgress) / EVENT_EVERY_TICKS;
    const eventY = -blockHeight + progress * (hitY + blockHeight);
    const pulse = feel.reducedMotion ? 1 : 1 + Math.sin(progress * Math.PI) * 0.12;
    for (let lane = 0; lane < 3; lane += 1) {
      if (!hasObstacle(event, lane)) continue;
      const x = padding + lane * laneWidth + laneWidth * 0.16;
      const blockWidth = laneWidth * 0.68;
      context.fillStyle = "#ff453a";
      context.fillRect(x, eventY, blockWidth, blockHeight);
      context.fillStyle = "#111417";
      context.fillRect(x + blockWidth * 0.42, eventY + 6, 5, blockHeight - 12);
      context.fillRect(x + 6, eventY + blockHeight / 2 - 3, blockWidth - 12, 5);
    }
    const orbX = padding + event.orbLane * laneWidth + laneWidth / 2;
    const orbY = eventY + blockHeight / 2;
    context.fillStyle = "#00c2a8";
    context.beginPath();
    context.arc(orbX, orbY, Math.max(7, laneWidth * 0.09) * pulse, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f5f4ec";
    context.beginPath();
    context.arc(orbX, orbY, 3, 0, Math.PI * 2);
    context.fill();
  }

  if (feel.orbBurst) {
    const burstX = padding + feel.orbBurst.lane * laneWidth + laneWidth / 2;
    const progress = Math.min(1, feel.orbBurst.age / 0.28);
    context.globalAlpha = 1 - progress;
    context.strokeStyle = "#00c2a8";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(burstX, hitY, feel.reducedMotion ? 12 : 8 + progress * 42, 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = 1;
  }

  const playerX = padding + feel.playerLane * laneWidth + laneWidth / 2;
  context.fillStyle = state.invulnerableUntil > state.tick ? "#ffb000" : "#f5f4ec";
  context.beginPath();
  context.moveTo(playerX, playerY - 17);
  context.lineTo(playerX - 15, playerY + 12);
  context.lineTo(playerX + 15, playerY + 12);
  context.closePath();
  context.fill();
  context.fillStyle = "#111417";
  context.fillRect(playerX - 2, playerY - 7, 4, 10);
  context.restore();

  if (!feel.reducedMotion && feel.hitFlash > 0) {
    context.globalAlpha = Math.min(0.35, feel.hitFlash * 0.35);
    context.strokeStyle = "#ff453a";
    context.lineWidth = 6;
    context.strokeRect(3, 3, width - 6, height - 6);
    context.globalAlpha = 1;
  }

  context.fillStyle = "#2e343a";
  context.fillRect(padding, height - 8, courseWidth, 3);
  context.fillStyle = "#00c2a8";
  context.fillRect(padding, height - 8, courseWidth * (state.tick / MAX_TICKS), 3);

  context.fillStyle = "#9aa3ab";
  context.font = '12px "SF Mono", ui-monospace, monospace';
  context.textAlign = "right";
  context.fillText(`TICK ${String(state.tick).padStart(3, "0")} / ${MAX_TICKS}`, width - padding, height - 18);
}
