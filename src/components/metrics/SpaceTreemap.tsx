import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { treemap } from "@/domain/metrics/treemap";
import type { TableMetrics } from "@/domain/metrics/types";
import { formatBytes } from "@/lib/format";
import { useWidth } from "./useWidth";

const HEIGHT = 300;
const GAP = 2;
const MAX_TILES = 18;
const CHARACTER_WIDTH = 6.6;
const LINE_HEIGHT = 15;
const PADDING = 6;

interface Tile {
  name: string;
  table: string | null;
  tableBytes: number;
  indexBytes: number;
}

/** Breaks a table name after its underscores; `null` when it does not fit the width. */
function nameLines(name: string, width: number) {
  const limit = Math.floor((width - 16) / CHARACTER_WIDTH);
  const lines: string[] = [];
  for (const part of name.split(/(?<=[_ ])/)) {
    if (part.length > limit) return null;
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + part.length <= limit) lines[last] += part;
    else lines.push(part);
  }
  return lines;
}

const totalBytes = (tile: Tile) => tile.tableBytes + tile.indexBytes;

export function SpaceTreemap({ tables, onOpenTable }: { tables: TableMetrics[]; onOpenTable: (table: string) => void }) {
  const { t } = useTranslation();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hovered, setHovered] = useState<string | null>(null);

  const tiles = useMemo(() => {
    const items: Tile[] = tables
      .map(({ name, tableBytes, indexBytes }) => ({ name, table: name, tableBytes, indexBytes }))
      .sort((left, right) => totalBytes(right) - totalBytes(left));
    const rest = items.slice(MAX_TILES);
    const shown = items.slice(0, MAX_TILES);
    if (rest.length > 0) {
      shown.push({
        name: t("metrics.other_tables", { count: rest.length }),
        table: null,
        tableBytes: rest.reduce((sum, item) => sum + item.tableBytes, 0),
        indexBytes: rest.reduce((sum, item) => sum + item.indexBytes, 0),
      });
    }
    return treemap(shown, totalBytes, width, HEIGHT);
  }, [tables, t, width]);

  const active = tiles.find((tile) => tile.item.name === hovered);

  return (
    <div ref={ref} className="relative" style={{ height: HEIGHT }}>
      {tiles.map(({ item, x, y, width: tileWidth, height: tileHeight }) => {
        const innerWidth = Math.max(1, tileWidth - GAP);
        const innerHeight = Math.max(1, tileHeight - GAP);
        const dataHeight = innerHeight * (item.tableBytes / totalBytes(item));
        const size = formatBytes(totalBytes(item));
        const lines = nameLines(item.name, innerWidth);
        const nameHeight = (lines?.length ?? 0) * LINE_HEIGHT + PADDING * 2;
        const fitsName = lines !== null && dataHeight >= nameHeight;
        const fitsSize = fitsName && dataHeight >= nameHeight + LINE_HEIGHT;
        return (
          <button
            key={item.name}
            type="button"
            disabled={item.table === null}
            aria-label={`${item.name}: ${size}. ${t("metrics.data")} ${formatBytes(item.tableBytes)}, ${t("metrics.indexes")} ${formatBytes(item.indexBytes)}`}
            className="absolute overflow-hidden rounded-[4px] bg-[var(--chart-1-soft)] text-left outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
            style={{ left: x, top: y, width: innerWidth, height: innerHeight }}
            onPointerEnter={() => setHovered(item.name)}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => setHovered(item.name)}
            onBlur={() => setHovered(null)}
            onClick={() => item.table && onOpenTable(item.table)}
          >
            <span className="absolute inset-x-0 top-0 block bg-[var(--chart-1-deep)] px-2 py-1.5 text-white" style={{ height: dataHeight }}>
              {fitsName && lines.map((line) => <span key={line} className="block whitespace-nowrap text-[11.5px] font-medium leading-[15px]">{line}</span>)}
              {fitsSize && <span className="block whitespace-nowrap text-[11px] leading-[15px] text-white/85">{size}</span>}
            </span>
          </button>
        );
      })}
      {active && (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-2 text-[11.5px] shadow-md"
          style={{
            ...(active.x + active.width / 2 > width / 2 ? { right: width - active.x - active.width / 2 } : { left: active.x + active.width / 2 }),
            ...(active.y + active.height / 2 > HEIGHT / 2 ? { bottom: HEIGHT - active.y - active.height / 2 } : { top: active.y + active.height / 2 }),
          }}
        >
          <div className="mb-1 text-muted-foreground">{active.item.name}</div>
          <TooltipRow color="var(--chart-1-deep)" label={t("metrics.data")} value={formatBytes(active.item.tableBytes)} />
          <TooltipRow color="var(--chart-1-soft)" label={t("metrics.indexes")} value={formatBytes(active.item.indexBytes)} />
        </div>
      )}
    </div>
  );
}

function TooltipRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="h-0.5 w-3 rounded-full" style={{ background: color }} />
      <strong className="font-semibold text-foreground">{value}</strong>
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}
