import type { RankView } from "@/lib/chain/rank-client";
import type { ProofView } from "@/lib/chain/proof-client";
import { shortAddress } from "@/lib/format";

const WIDTH = 1200;
const HEIGHT = 630;
const COLORS = {
  asphalt: "#111417",
  board: "#1b1f23",
  rule: "#2e343a",
  white: "#f5f4ec",
  dim: "#9aa3ab",
  verified: "#00c2a8",
  caution: "#ffb000",
  hazard: "#ff453a",
};

export interface ProofCardData {
  run: string;
  player: string;
  score: number;
  tick: number;
  batches: number;
  checkpoint: string;
  state: string;
  matches: boolean;
}

function makeCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  return canvas;
}

function getContext(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  return context;
}

function fill(context: CanvasRenderingContext2D, color: string, x: number, y: number, width: number, height: number) {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
}

function label(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size = 18,
  color = COLORS.dim,
  weight = 600,
) {
  context.fillStyle = color;
  context.font = `${weight} ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  context.textAlign = "left";
  context.fillText(text, x, y);
}

function display(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color = COLORS.white,
  weight = 900,
) {
  context.fillStyle = color;
  context.font = `${weight} ${size}px "Arial Narrow", "Roboto Condensed", system-ui, sans-serif`;
  context.textAlign = "left";
  context.fillText(text, x, y);
}

export function fitFontSize(
  text: string,
  maxSize: number,
  minSize: number,
  maxWidth: number,
  measure: (text: string, size: number) => number,
) {
  let size = maxSize;
  while (size > minSize && measure(text, size) > maxWidth) size -= 2;
  return size;
}

export function compactCount(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return value.toLocaleString();
}

function displayFit(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxSize: number,
  minSize: number,
  maxWidth: number,
  color = COLORS.white,
  weight = 900,
) {
  const size = fitFontSize(text, maxSize, minSize, maxWidth, (value, fontSize) => {
    context.font = `${weight} ${fontSize}px "Arial Narrow", "Roboto Condensed", system-ui, sans-serif`;
    return context.measureText(value).width;
  });
  display(context, text, x, y, size, color, weight);
}

function header(context: CanvasRenderingContext2D, kicker: string, status: string) {
  fill(context, COLORS.asphalt, 0, 0, WIDTH, HEIGHT);
  fill(context, COLORS.verified, 48, 42, 18, 18);
  display(context, "SKILL CIRCUIT", 82, 60, 34);
  label(context, status, 910, 58, 14, COLORS.verified, 700);
  label(context, kicker, 48, 108, 16, COLORS.verified);
  fill(context, COLORS.rule, 48, 132, WIDTH - 96, 2);
}

function footer(context: CanvasRenderingContext2D, url: string) {
  fill(context, COLORS.rule, 48, 562, WIDTH - 96, 2);
  label(context, url, 48, 602, 16, COLORS.dim, 500);
}

function laneMotif(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  fill(context, COLORS.board, x, y, width, height);
  context.strokeStyle = COLORS.rule;
  context.lineWidth = 2;
  for (let lane = 0; lane <= 3; lane += 1) {
    const laneX = x + (width / 3) * lane;
    context.beginPath();
    context.moveTo(laneX, y);
    context.lineTo(laneX, y + height);
    context.stroke();
  }
  const hitY = y + height * 0.68;
  context.strokeStyle = COLORS.caution;
  context.beginPath();
  context.moveTo(x, hitY);
  context.lineTo(x + width, hitY);
  context.stroke();
  const centerX = x + width / 2;
  context.fillStyle = COLORS.hazard;
  context.fillRect(x + width * 0.64, y + height * 0.25, width * 0.2, 42);
  context.fillStyle = COLORS.verified;
  context.beginPath();
  context.arc(centerX, y + height * 0.25, 15, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = COLORS.white;
  context.beginPath();
  context.moveTo(centerX, y + height * 0.78);
  context.lineTo(centerX - 24, y + height * 0.9);
  context.lineTo(centerX + 24, y + height * 0.9);
  context.closePath();
  context.fill();
}

export function renderRankCard(view: RankView) {
  const canvas = makeCanvas();
  const context = getContext(canvas);
  header(context, "PORTABLE RANK PASSPORT", view.verifiedRuns > 0 ? "VERIFIED ONCHAIN" : "PROFILE ONCHAIN");
  label(context, shortAddress(view.wallet), 48, 184, 22, COLORS.dim);
  displayFit(context, view.band.toUpperCase(), 48, 248, 54, 28, 700, COLORS.verified);
  displayFit(context, view.ratingPoints.toLocaleString(), 48, 356, 108, 36, 700);
  label(context, "VERIFIED RATING POINTS", 52, 396, 18, COLORS.dim);

  const stats = [
    ["VERIFIED RUNS", compactCount(view.verifiedRuns)],
    ["BEST SCORE", compactCount(view.bestScore)],
    ["PODIUMS", compactCount(view.podiums)],
  ];
  stats.forEach(([name, value], index) => {
    const x = 48 + index * 230;
    label(context, name, x, 462, 14);
    displayFit(context, value, x, 512, 42, 20, 200, COLORS.white, 800);
  });
  laneMotif(context, 790, 170, 362, 344);
  footer(context, `${window.location.origin}/rank/${view.wallet}`);
  return canvas;
}

export function renderProofCard(data: ProofCardData) {
  const canvas = makeCanvas();
  const context = getContext(canvas);
  header(context, "PUBLIC RUN PROOF", data.state === "settled" ? "VERIFIED ONCHAIN" : "RUN PROOF");
  label(context, `PLAYER ${shortAddress(data.player)}`, 48, 184, 20);
  display(context, data.score.toLocaleString(), 48, 350, 132);
  label(context, "ONCHAIN SCORE", 52, 394, 18);

  const facts = [
    ["TICKS", `${data.tick} / 600`],
    ["ER BATCHES", String(data.batches)],
    ["STATE", data.state.toUpperCase()],
  ];
  facts.forEach(([name, value], index) => {
    const x = 48 + index * 220;
    label(context, name, x, 462, 14);
    display(context, value, x, 512, 38, COLORS.white, 800);
  });

  fill(context, COLORS.board, 760, 170, 392, 344);
  label(context, "RUN", 788, 210, 14);
  display(context, shortAddress(data.run), 788, 252, 34);
  label(context, "CHECKPOINT", 788, 304, 14);
  label(context, data.checkpoint.slice(0, 24), 788, 340, 16, COLORS.white, 500);
  label(context, data.checkpoint.slice(24, 48), 788, 370, 16, COLORS.white, 500);
  const verdict = data.matches ? "HASH MATCH" : "MISMATCH";
  context.strokeStyle = data.matches ? COLORS.verified : COLORS.hazard;
  context.lineWidth = 3;
  context.strokeRect(788, 414, 336, 64);
  label(context, verdict, 812, 454, 24, data.matches ? COLORS.verified : COLORS.hazard, 800);
  footer(context, `${window.location.origin}/proof/${data.run}`);
  return canvas;
}

export async function shareOrDownload(
  canvas: HTMLCanvasElement,
  filename: string,
  title: string,
  text: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error("Could not render card"));
    }, "image/png");
  });
  const file = new File([blob], filename, { type: "image/png" });
  if (typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  return "downloaded";
}

export function proofCardData(proof: ProofView, matches: boolean): ProofCardData {
  return {
    run: proof.run,
    player: proof.player,
    score: proof.score,
    tick: proof.tick,
    batches: proof.batches.length,
    checkpoint: proof.checkpoint,
    state: proof.state,
    matches,
  };
}
