export interface TreemapTile<T> {
  item: T;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Squarified treemap: areas are proportional to `value` and tiles stay close to squares. */
export function treemap<T>(items: T[], value: (item: T) => number, width: number, height: number): TreemapTile<T>[] {
  const sorted = items.filter((item) => value(item) > 0).sort((left, right) => value(right) - value(left));
  const total = sorted.reduce((sum, item) => sum + value(item), 0);
  if (total === 0 || width <= 0 || height <= 0) return [];

  const scale = (width * height) / total;
  const tiles: TreemapTile<T>[] = [];
  let x = 0;
  let y = 0;
  let start = 0;

  while (start < sorted.length) {
    const freeWidth = width - x;
    const freeHeight = height - y;
    const side = Math.min(freeWidth, freeHeight);
    let end = start;
    let area = 0;
    let worst = Number.POSITIVE_INFINITY;

    while (end < sorted.length) {
      const nextArea = area + value(sorted[end]) * scale;
      const thickness = nextArea / side;
      const largest = (value(sorted[start]) * scale) / thickness;
      const smallest = (value(sorted[end]) * scale) / thickness;
      const nextWorst = Math.max(largest / thickness, thickness / smallest);
      if (nextWorst > worst) break;
      worst = nextWorst;
      area = nextArea;
      end += 1;
    }

    const thickness = area / side;
    const vertical = freeWidth >= freeHeight;
    let offset = 0;
    for (const item of sorted.slice(start, end)) {
      const length = (value(item) * scale) / thickness;
      tiles.push(vertical
        ? { item, x, y: y + offset, width: thickness, height: length }
        : { item, x: x + offset, y, width: length, height: thickness });
      offset += length;
    }
    if (vertical) x += thickness;
    else y += thickness;
    start = end;
  }

  return tiles;
}
