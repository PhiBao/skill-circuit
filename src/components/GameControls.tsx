"use client";

export type GamePhase =
  | "staging"
  | "countdown"
  | "running"
  | "paused"
  | "resume"
  | "finished";

interface GameControlsProps {
  phase: GamePhase;
  onLeft: () => void;
  onRight: () => void;
  onPause: () => void;
  onResume: () => void;
  allowPause?: boolean;
}

export function GameControls({
  phase,
  onLeft,
  onRight,
  onPause,
  onResume,
  allowPause = true,
}: GameControlsProps) {
  const running = phase === "running";

  return (
    <div className="game-controls" aria-label="Signal Run controls">
      <button
        className="control-button"
        type="button"
        disabled={!running}
        aria-label="Move left"
        onPointerDown={(event) => {
          event.preventDefault();
          onLeft();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onLeft();
          }
        }}
      >
        <span aria-hidden="true">←</span>
        Move left
      </button>
      <button
        className="control-button control-button-pause"
        type="button"
        disabled={!allowPause || (phase !== "running" && phase !== "paused")}
        onClick={phase === "paused" ? onResume : onPause}
      >
        {!allowPause ? "No pause · verified" : phase === "paused" ? "Resume run" : phase === "resume" ? "Resuming…" : "Pause run"}
      </button>
      <button
        className="control-button"
        type="button"
        disabled={!running}
        aria-label="Move right"
        onPointerDown={(event) => {
          event.preventDefault();
          onRight();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onRight();
          }
        }}
      >
        Move right
        <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}
