export function shortAddress(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function formatUsdc(baseUnits: number | bigint) {
  const value = typeof baseUnits === "bigint" ? baseUnits : BigInt(baseUnits);
  return `${(value / 1_000_000n).toString()}.${(value % 1_000_000n).toString().padStart(6, "0")}`;
}

export function formatCountdown(seconds: number) {
  if (seconds <= 0) return "CLOSED";
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remaining = seconds % 60;
  const clock = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
  return days > 0 ? `${days}d ${clock}` : clock;
}

export function cupWindowStatus(state: string, endsAt: number, now: number) {
  if (state === "closed") return "closed";
  if (state === "open" && endsAt <= now) return "ended";
  return state;
}

export function formatCupWindow(state: string, endsAt: number, now: number) {
  const status = cupWindowStatus(state, endsAt, now);
  if (status === "open") return `Closes ${formatCountdown(endsAt - now)}`;
  if (status === "ended") return "Cup window ended";
  if (status === "closed") return "Cup closed";
  return `Cup ${status}`;
}
