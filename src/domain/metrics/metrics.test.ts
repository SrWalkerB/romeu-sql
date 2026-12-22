import { describe, expect, it } from "vitest";
import { appendSample, cacheHitPercent, lastOf, niceCeiling, ratesPerSecond } from "./activity";
import { treemap } from "./treemap";
import type { ActivitySample } from "./types";

const sample = (at: number, transactions: number): ActivitySample => ({
  at, transactions, rowsRead: 0, rowsWritten: 0, blocksHit: 0, blocksRead: 0,
  active: 1, blocked: 0, inTransaction: 0, idle: 0, unknown: 0, maxConnections: 100,
});

describe("activity", () => {
  it("turns running totals into rates per second", () => {
    expect(ratesPerSecond([sample(0, 100), sample(5_000, 150)], "transactions")).toEqual([{ at: 5_000, value: 10 }]);
  });

  it("breaks the line on a statistics reset and on a long pause", () => {
    const rates = ratesPerSecond([sample(0, 100), sample(5_000, 3), sample(300_000, 900)], "transactions");
    expect(rates.map((point) => point.value)).toEqual([null, null]);
  });

  it("ignores samples that are too close and keeps a bounded history", () => {
    const samples = [sample(0, 1)];
    expect(appendSample(samples, sample(500, 2))).toBe(samples);

    let history: ActivitySample[] = [];
    for (let index = 0; index < 200; index += 1) history = appendSample(history, sample(index * 5_000, index));
    expect(history).toHaveLength(121);
    expect(lastOf(history)?.transactions).toBe(199);
  });

  it("does not report a cache rate before anything was read", () => {
    expect(cacheHitPercent(sample(0, 0))).toBeNull();
    expect(cacheHitPercent({ ...sample(0, 0), blocksHit: 99, blocksRead: 1 })).toBe(99);
  });

  it("rounds the axis up to a clean number", () => {
    expect([0, 1, 3, 12, 21, 480, 5_001].map(niceCeiling)).toEqual([1, 1, 5, 20, 25, 500, 10_000]);
  });
});

describe("treemap", () => {
  it("fills the box with areas proportional to the values", () => {
    const tiles = treemap([6, 6, 4, 3, 2, 2, 1, 0], (value) => value, 600, 400);
    expect(tiles).toHaveLength(7);
    for (const tile of tiles) {
      expect(tile.width * tile.height).toBeCloseTo(tile.item * 10_000, 3);
      expect(tile.x + tile.width).toBeLessThanOrEqual(600.001);
      expect(tile.y + tile.height).toBeLessThanOrEqual(400.001);
    }
  });

  it("draws nothing without data or space", () => {
    expect(treemap([0], (value) => value, 10, 10)).toEqual([]);
    expect(treemap([1], (value) => value, 0, 10)).toEqual([]);
  });
});
