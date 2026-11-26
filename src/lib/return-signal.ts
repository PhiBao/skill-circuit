export interface ReturnCupView {
  address: string;
  title: string;
  sponsor: string;
  sponsorName: string | null;
  state: string;
  courseState: string;
  endsAt: number;
  funded: boolean;
  minRatingPoints: number;
  attempts: number;
  settledRuns: number;
  bestScore: number;
  position: number | null;
}

export type ReturnMode =
  | "ready"
  | "unsettled"
  | "exhausted"
  | "gated"
  | "waiting"
  | "unavailable";

export function attemptsLeft(cup: ReturnCupView) {
  return Math.max(0, 3 - cup.attempts);
}

export function returnMode(
  cup: ReturnCupView | null,
  now: number,
  ratingPoints: number,
): ReturnMode {
  if (!cup) return "unavailable";
  if (cup.state !== "open" || !cup.funded || cup.courseState !== "seeded" || now >= cup.endsAt) {
    return "waiting";
  }
  if (ratingPoints < cup.minRatingPoints) return "gated";
  if (cup.attempts > cup.settledRuns) return "unsettled";
  if (attemptsLeft(cup) === 0) return "exhausted";
  return "ready";
}

export function returnTarget(cup: ReturnCupView | null, portableBest: number) {
  if (!cup || cup.bestScore <= 0) return "Post the first verified score in this cup.";
  const gap = Math.max(0, portableBest - cup.bestScore);
  if (gap > 0) {
    return `${gap.toLocaleString()} points to beat your portable best of ${portableBest.toLocaleString()}.`;
  }
  return "You hold the portable best. Set a new one.";
}
