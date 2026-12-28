export function createBeatDetector() {
  let previous = 0, average = 0, noise = 0, lastSample = -Infinity, lastBeat = -Infinity;
  return (now, bass, mids) => {
    const signal = 0.84 * bass + 0.16 * mids;
    const elapsed = now - lastSample;
    lastSample = now;
    if (elapsed > 550) {
      previous = average = signal;
      noise = 0.01;
      return false;
    }
    const rise = Math.max(0, signal - previous);
    previous = signal;
    const onset = bass >= 0.10 && rise > Math.max(0.027, noise * 2.5) &&
      signal > Math.max(0.09, average * 1.12) && now - lastBeat >= 240;
    average += (signal - average) * (1 - Math.exp(-elapsed / 430));
    noise += (rise - noise) * (1 - Math.exp(-elapsed / 650));
    if (onset) lastBeat = now;
    return onset;
  };
}
