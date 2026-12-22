import type { ActivitySample } from "./types";

export const SAMPLE_INTERVAL_MS = 5_000;
const MAX_SAMPLES = 121;
const MIN_SAMPLE_GAP_MS = 2_000;
const MAX_SAMPLE_GAP_MS = SAMPLE_INTERVAL_MS * 4;

export type RateField = "transactions" | "rowsRead" | "rowsWritten";

export interface RatePoint {
  at: number;
  /** `null` breaks the line: the change cannot be spread over this interval. */
  value: number | null;
}

export function lastOf<T>(items: T[]): T | undefined {
  return items[items.length - 1];
}

export function appendSample(samples: ActivitySample[], next: ActivitySample) {
  const last = lastOf(samples);
  // Leaving and reopening the tab can sample twice in a row, too close for a fair rate.
  if (last && next.at - last.at < MIN_SAMPLE_GAP_MS) return samples;
  return [...samples, next].slice(-MAX_SAMPLES);
}

export function ratesPerSecond(samples: ActivitySample[], field: RateField): RatePoint[] {
  return samples.slice(1).map((sample, index) => {
    const previous = samples[index];
    const elapsed = sample.at - previous.at;
    const change = sample[field] - previous[field];
    // A negative change means the statistics were reset.
    const usable = elapsed > 0 && elapsed <= MAX_SAMPLE_GAP_MS && change >= 0;
    return { at: sample.at, value: usable ? change / (elapsed / 1000) : null };
  });
}

export function cacheHitPercent({ blocksHit, blocksRead }: ActivitySample) {
  const total = blocksHit + blocksRead;
  return total === 0 ? null : (blocksHit / total) * 100;
}

export function connectionCount(sample: ActivitySample) {
  return sample.active + sample.blocked + sample.inTransaction + sample.idle + sample.unknown;
}

/** Smallest 1, 2, 2.5 or 5 times a power of ten that fits the value. */
export function niceCeiling(value: number) {
  if (value <= 1) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * power >= value) ?? 10;
  return step * power;
}
