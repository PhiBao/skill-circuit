"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  advanceTick,
  courseEvent,
  createGameState,
  hasObstacle,
  MAX_TICKS,
  TICKS_PER_BATCH,
  type GameState,
} from "@/lib/game/engine";
import { replayRun } from "@/lib/game/replay";
import { GameControls, type GamePhase } from "@/components/GameControls";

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

  const [phase, setPhase] = useState<GamePhase>("staging");
  const [liveState, setLiveState] = useState<GameState>(() => createGameState(seed));
  const stateRef = useRef<GameState>(liveState);
  const [startLight, setStartLight] = useState(0);
  const [resumeCount, setResumeCount] = useState(3);
  const [judgement, setJudgement] = useState<string | null>(null);
  const [personalBest, setPersonalBest] = useState(0);
  const [pbBaseline, setPbBaseline] = useState(0);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    onBatchRef.current = onBatch;
    onErrorRef.current = onError;
  }, [onBatch, onComplete, onError]);

  const updatePhase = useCallback((next: GamePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const resetClock = useCallback(() => {
    accumulatorRef.current = 0;
    lastFrameRef.current = performance.now();
  }, []);

  const startResumeCountdown = useCallback(() => {
    inputQueueRef.current = [];
    setResumeCount(3);
    updatePhase("resume");
    resetClock();
  }, [resetClock, updatePhase]);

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
      if (document.visibilityState === "hidden") beginResume();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [beginResume]);

  useEffect(() => {
    if (phase !== "countdown") return;
    const timers = [
      window.setTimeout(() => setStartLight(1), 400),
      window.setTimeout(() => setStartLight(2), 800),
      window.setTimeout(() => setStartLight(3), 1_200),
      window.setTimeout(() => {
        updatePhase("running");
        resetClock();
      }, 1_600),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [phase, resetClock, updatePhase]);

  useEffect(() => {
    if (phase !== "resume") return;
    let count = 3;
    const timer = window.setInterval(() => {
      count -= 1;
      if (count === 0) {
        window.clearInterval(timer);
        updatePhase("running");
        resetClock();
      } else {
        setResumeCount(count);
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [phase, resetClock, updatePhase]);

  const dispatchAction = useCallback((action: number) => {
    if (phaseRef.current !== "running" || finishedRef.current) return;
    inputQueueRef.current.push(action);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        dispatchAction(event.key === "ArrowLeft" ? 1 : 2);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatchAction]);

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
        if (next.collisions > previous.collisions) showJudgement("CRASH");
        else if (previous.tick < previous.invulnerableUntil && hasObstacle(event, next.lane)) {
          showJudgement("CLIP");
        } else if (event.orbLane === next.lane) showJudgement("PERFECT LINE");
        else showJudgement("CLEAN");
      }

      if (next.tick % TICKS_PER_BATCH === 0 || next.finished) flushBatch();

      if (next.finished) {
        finishedRef.current = true;
        updatePhase("finished");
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
        try {
          void Promise.resolve(onCompleteRef.current({
            seed,
            actions: [...actionsRef.current],
            state: replay.state,
          })).catch(reportError);
        } catch (error) {
          reportError(error);
        }
      }
    };

    const draw = () => {
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      drawCourse(context, width, height, stateRef.current, seed, phaseRef.current, accumulatorRef.current / TICK_MS);
    };

    const loop = (now: number) => {
      if (phaseRef.current === "running" && !finishedRef.current) {
        if (lastFrameRef.current === 0) lastFrameRef.current = now;
        accumulatorRef.current += Math.min(now - lastFrameRef.current, 250);
        lastFrameRef.current = now;
        while (accumulatorRef.current >= TICK_MS && !finishedRef.current) {
          accumulatorRef.current -= TICK_MS;
          step();
        }
      } else {
        lastFrameRef.current = now;
      }
      draw();
      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      if (judgementTimerRef.current !== null) {
        window.clearTimeout(judgementTimerRef.current);
      }
    };
  }, [mode, resetClock, seed, updatePhase]);

  const startPractice = () => {
    personalBestAtStartRef.current = personalBest;
    setPbBaseline(personalBest);
    setStartLight(0);
    stateRef.current = createGameState(seed);
    actionsRef.current = [];
    inputQueueRef.current = [];
    batchStartRef.current = 0;
    batchIndexRef.current = 0;
    finishedRef.current = false;
    accumulatorRef.current = 0;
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
  const pbDelta = pbBaseline > 0
    ? liveState.score - pbBaseline
    : null;
  const seedLabel = seed.toString(16).padStart(16, "0").slice(0, 8).toUpperCase();

  return (
    <section className="panel run-panel" aria-labelledby="run-title">
      <div className="panel-head">
        <h2 className="panel-title" id="run-title">Signal Run</h2>
        <span className={mode === "verified" ? "verified-badge" : "practice-badge"}>
          {mode === "verified" ? "Verified cup run" : "Practice — not verified"}
        </span>
      </div>
      <div className="run-telemetry">
        <div className="run-clock">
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
      <div className="canvas-wrap">
        <canvas
          ref={canvasRef}
          id="signal-run-canvas"
          className="signal-canvas"
          aria-label="Three-lane Signal Run practice course"
          data-tick={liveState.tick}
          data-lane={liveState.lane}
          data-shields={liveState.shields}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { pointerStartRef.current = null; }}
        />
        {judgement && phase === "running" ? (
          <div className="judgement" aria-hidden="true">{judgement}</div>
        ) : null}
        {phase === "staging" ? (
          <div className="run-overlay">
            <p className="eyebrow">{courseLabel} · {seedLabel}</p>
            <div className="gantry" aria-label="Start lights off">
              {[0, 1, 2].map((light) => <span key={light} className="gantry-light" />)}
              <span className="gantry-light gantry-light-go" />
            </div>
            <h3>One thumb. Three lanes. Sixty seconds.</h3>
            <p>Tap a side, swipe, or use ← / →. Avoid kerbs. Collect teal nodes.</p>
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
        onPause={() => updatePhase("paused")}
        onResume={startResumeCountdown}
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

function drawCourse(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  seed: bigint,
  phase: GamePhase,
  tickProgress: number,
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

  const eventIndex = Math.floor(state.tick / 6) + 1;
  if (eventIndex < 100 && phase !== "finished") {
    const event = courseEvent(seed, eventIndex);
    const progress = ((state.tick % 6) + tickProgress) / 6;
    const eventY = -blockHeight + progress * (hitY + blockHeight);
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
    context.fillStyle = "#00c2a8";
    context.beginPath();
    context.arc(orbX, eventY + blockHeight / 2, Math.max(7, laneWidth * 0.09), 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#f5f4ec";
    context.beginPath();
    context.arc(orbX, eventY + blockHeight / 2, 3, 0, Math.PI * 2);
    context.fill();
  }

  const playerX = padding + state.lane * laneWidth + laneWidth / 2;
  context.fillStyle = state.invulnerableUntil > state.tick ? "#ffb000" : "#f5f4ec";
  context.beginPath();
  context.moveTo(playerX, playerY - 17);
  context.lineTo(playerX - 15, playerY + 12);
  context.lineTo(playerX + 15, playerY + 12);
  context.closePath();
  context.fill();
  context.fillStyle = "#111417";
  context.fillRect(playerX - 2, playerY - 7, 4, 10);

  context.fillStyle = "#2e343a";
  context.fillRect(padding, height - 8, courseWidth, 3);
  context.fillStyle = "#00c2a8";
  context.fillRect(padding, height - 8, courseWidth * (state.tick / MAX_TICKS), 3);

  context.fillStyle = "#9aa3ab";
  context.font = '12px "SF Mono", ui-monospace, monospace';
  context.textAlign = "right";
  context.fillText(`TICK ${String(state.tick).padStart(3, "0")} / ${MAX_TICKS}`, width - padding, height - 18);
}
