import { useId, useState } from "react";
import { lastOf, niceCeiling, type RatePoint } from "@/domain/metrics/activity";
import { useWidth } from "./useWidth";

const HEIGHT = 132;
const TOP = 10;
const BOTTOM = 20;
const RIGHT = 8;
const MIN_WINDOW_MS = 60_000;

interface RateChartProps {
  title: string;
  points: RatePoint[];
  color: string;
  unit: string;
  waiting: string;
  now: string;
  formatValue: (value: number) => string;
  formatAgo: (ms: number) => string;
}

function linePath(points: Array<{ x: number; y: number | null }>) {
  let drawing = false;
  return points.map(({ x, y }) => {
    if (y === null) {
      drawing = false;
      return "";
    }
    const command = `${drawing ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    drawing = true;
    return command;
  }).join("");
}

function areaPath(points: Array<{ x: number; y: number | null }>, baseline: number) {
  const runs: Array<Array<{ x: number; y: number }>> = [[]];
  for (const { x, y } of points) {
    if (y === null) runs.push([]);
    else runs[runs.length - 1].push({ x, y });
  }
  return runs.filter((run) => run.length > 1)
    .map((run) => `${linePath(run)}L${run[run.length - 1].x.toFixed(1)},${baseline}L${run[0].x.toFixed(1)},${baseline}Z`)
    .join("");
}

export function RateChart({ title, points, color, unit, waiting, now, formatValue, formatAgo }: RateChartProps) {
  const gradientId = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hovered, setHovered] = useState<number | null>(null);

  const values = points.flatMap((point) => (point.value === null ? [] : [point.value]));
  const latest = lastOf(points)?.value ?? null;
  const ceiling = niceCeiling(Math.max(0, ...values));
  const ticks = [ceiling, ceiling / 2, 0];
  const left = Math.max(...ticks.map((tick) => formatValue(tick).length)) * 6 + 10;
  const end = lastOf(points)?.at ?? 0;
  const span = Math.max(MIN_WINDOW_MS, end - (points[0]?.at ?? end));
  const plotWidth = Math.max(0, width - left - RIGHT);
  const baseline = HEIGHT - BOTTOM;
  const yOf = (value: number) => baseline - (value / ceiling) * (baseline - TOP);
  const plotted = points.map((point) => ({
    x: left + plotWidth * (1 - (end - point.at) / span),
    y: point.value === null ? null : yOf(point.value),
  }));

  const selected = hovered === null ? null : points[Math.min(hovered, points.length - 1)];
  const selectedAt = hovered === null ? null : plotted[Math.min(hovered, plotted.length - 1)];
  const last = lastOf(plotted);

  const hoverNearest = (clientX: number, bounds: DOMRect) => {
    const x = clientX - bounds.left;
    let nearest = 0;
    plotted.forEach((point, index) => {
      if (Math.abs(point.x - x) < Math.abs(plotted[nearest].x - x)) nearest = index;
    });
    setHovered(plotted.length > 0 ? nearest : null);
  };

  return (
    <figure className="min-w-0 rounded-lg border border-border bg-card p-4">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[12px] text-muted-foreground">{title}</span>
        <span className="shrink-0 text-[17px] font-semibold tracking-tight text-foreground">
          {latest === null ? "–" : formatValue(latest)}
          <span className="ml-0.5 text-[11.5px] font-normal text-muted-foreground">{unit}</span>
        </span>
      </figcaption>
      <div
        ref={ref}
        role="img"
        aria-label={`${title}: ${latest === null ? waiting : `${formatValue(latest)}${unit}`}`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys move the readout
        tabIndex={0}
        className="relative mt-2 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        style={{ height: HEIGHT }}
        onPointerMove={(event) => hoverNearest(event.clientX, event.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHovered(null)}
        onBlur={() => setHovered(null)}
        onKeyDown={(event) => {
          if (points.length === 0 || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
          event.preventDefault();
          const step = event.key === "ArrowLeft" ? -1 : 1;
          setHovered((current) => Math.max(0, Math.min(points.length - 1, (current ?? points.length - 1) + step)));
        }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity="0.22" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={left} x2={width - RIGHT} y1={yOf(tick)} y2={yOf(tick)} stroke="var(--border)" shapeRendering="crispEdges" />
                <text x={left - 8} y={yOf(tick) + 3.5} textAnchor="end" className="fill-muted-foreground text-[10.5px] tabular-nums">
                  {formatValue(tick)}
                </text>
              </g>
            ))}
            {values.length > 0 && (
              <>
                <text x={left} y={HEIGHT - 4} className="fill-muted-foreground text-[10.5px]">{formatAgo(span)}</text>
                <text x={width - RIGHT} y={HEIGHT - 4} textAnchor="end" className="fill-muted-foreground text-[10.5px]">{now}</text>
                <path d={areaPath(plotted, baseline)} fill={`url(#${gradientId})`} />
                <path d={linePath(plotted)} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              </>
            )}
            {selectedAt && <line x1={selectedAt.x} x2={selectedAt.x} y1={TOP} y2={baseline} stroke="var(--muted-foreground)" strokeOpacity="0.5" />}
            {(selectedAt ?? last) && (selectedAt ?? last)?.y !== null && (
              <circle
                cx={(selectedAt ?? last)?.x}
                cy={(selectedAt ?? last)?.y ?? 0}
                r="4"
                fill={color}
                stroke="var(--card)"
                strokeWidth="2"
              />
            )}
          </svg>
        )}
        {values.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pb-4 text-[12px] text-muted-foreground">{waiting}</div>
        )}
        {selected && selectedAt && (
          <div
            className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-[11.5px] shadow-md"
            style={selectedAt.x > width / 2 ? { right: width - selectedAt.x + 10 } : { left: selectedAt.x + 10 }}
          >
            <strong className="font-semibold text-foreground">{selected.value === null ? "–" : `${formatValue(selected.value)}${unit}`}</strong>
            <span className="ml-1.5 text-muted-foreground">{new Date(selected.at).toLocaleTimeString()}</span>
          </div>
        )}
      </div>
    </figure>
  );
}
