export function damp(current: number, target: number, rate: number, deltaSeconds: number) {
  return target + (current - target) * Math.exp(-rate * deltaSeconds);
}

export function traumaOffset(trauma: number, elapsedSeconds: number, reducedMotion: boolean) {
  if (reducedMotion || trauma <= 0) return { x: 0, y: 0 };
  const strength = trauma * trauma;
  return {
    x: Math.sin(elapsedSeconds * 91) * strength * 4,
    y: Math.cos(elapsedSeconds * 127) * strength * 3,
  };
}
