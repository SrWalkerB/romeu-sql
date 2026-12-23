import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Connection } from "@/domain/connections/types";
import { getDatabaseActivity, listTableMetrics } from "@/domain/database/service";
import {
  appendSample,
  cacheHitPercent,
  connectionCount,
  lastOf,
  type RateField,
  ratesPerSecond,
  SAMPLE_INTERVAL_MS,
} from "@/domain/metrics/activity";
import type { ActivitySample, TableMetrics } from "@/domain/metrics/types";
import { formatBytes } from "@/lib/format";
import { BlockedProcesses } from "./BlockedProcesses";
import { MetricsCard } from "./MetricsCard";
import { RateChart } from "./RateChart";
import { SlowQueries } from "./SlowQueries";
import { SpaceTreemap } from "./SpaceTreemap";

const TABLES_INTERVAL_MS = 60_000;
const RANKING_SIZE = 7;
const NO_SAMPLES: ActivitySample[] = [];
const NO_TABLES: TableMetrics[] = [];

const RATES: Array<{ field: RateField; color: string }> = [
  { field: "transactions", color: "var(--chart-3)" },
  { field: "rowsRead", color: "var(--chart-1)" },
  { field: "rowsWritten", color: "var(--chart-2)" },
];

const RANKINGS: Array<{ field: "reads" | "writes" | "fullScanRows" | "deadRows"; color: string }> = [
  { field: "reads", color: "var(--chart-1)" },
  { field: "writes", color: "var(--chart-2)" },
  { field: "fullScanRows", color: "var(--chart-1)" },
  { field: "deadRows", color: "var(--chart-2)" },
];

const CONNECTION_STATES: Array<{ field: "active" | "inTransaction" | "blocked" | "idle" | "unknown"; color: string }> = [
  { field: "active", color: "var(--chart-1)" },
  { field: "inTransaction", color: "var(--chart-3)" },
  { field: "blocked", color: "var(--chart-2)" },
  { field: "idle", color: "color-mix(in oklab, var(--muted-foreground) 55%, transparent)" },
  { field: "unknown", color: "color-mix(in oklab, var(--muted-foreground) 30%, transparent)" },
];

interface MetricsViewProps {
  connection: Connection;
  databaseSizeBytes: number | null;
  onOpenTable: (table: string) => void;
}

export function MetricsView({ connection, databaseSizeBytes, onOpenTable }: MetricsViewProps) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const activityKey = ["databaseActivity", connection.id, connection.database];

  const activity = useQuery({
    queryKey: activityKey,
    // The cache holds the history, so it survives leaving the tab for a moment.
    queryFn: async () => {
      const sample = await getDatabaseActivity(connection);
      return appendSample(queryClient.getQueryData<ActivitySample[]>(activityKey) ?? NO_SAMPLES, sample);
    },
    refetchInterval: SAMPLE_INTERVAL_MS,
    staleTime: 0,
  });
  const tableMetrics = useQuery({
    queryKey: ["tableMetrics", connection.id, connection.database],
    queryFn: () => listTableMetrics(connection),
    refetchInterval: TABLES_INTERVAL_MS,
    staleTime: 0,
  });

  const samples = activity.data ?? NO_SAMPLES;
  const tables = tableMetrics.data ?? NO_TABLES;
  const latest = lastOf(samples);
  const rates = useMemo(() => RATES.map(({ field, color }) => ({ field, color, points: ratesPerSecond(samples, field) })), [samples]);

  const compact = useMemo(() => new Intl.NumberFormat(i18n.language, { notation: "compact", maximumFractionDigits: 1 }), [i18n.language]);
  const formatNumber = (value: number) => compact.format(value);
  const formatAgo = (ms: number) => t("metrics.minutes_ago", { count: Math.round(ms / 60_000) });

  const connections = latest ? connectionCount(latest) : null;
  const cachePercent = latest ? cacheHitPercent(latest) : null;
  const transactions = lastOf(rates[0].points)?.value ?? null;
  const error = activity.error ?? tableMetrics.error;

  return (
    <div className="h-full overflow-auto">
      <div className="space-y-4 p-5">
        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
            <AlertTriangle size={14} className="shrink-0" />
            {error.message}
          </div>
        )}

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border xl:grid-cols-4">
          <Tile
            label={t("metrics.connections")}
            value={connections === null ? "–" : String(connections)}
            detail={latest && t("metrics.of_limit", { limit: latest.maxConnections })}
          />
          <Tile
            label={t("metrics.cache")}
            value={cachePercent === null ? "–" : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(cachePercent)}%`}
            detail={t("metrics.cache_detail")}
          />
          <Tile label={t("metrics.transactions")} value={transactions === null ? "–" : formatNumber(transactions)} detail={t("metrics.per_second")} />
          <Tile
            label={t("metrics.database_size")}
            value={databaseSizeBytes === null ? "–" : formatBytes(databaseSizeBytes)}
            detail={tableMetrics.data && t("metrics.table_count", { count: tables.length })}
          />
        </dl>

        <BlockedProcesses connection={connection} />

        <section className="grid gap-4 lg:grid-cols-3" aria-label={t("metrics.live")}>
          {rates.map(({ field, color, points }) => (
            <RateChart
              key={field}
              title={t(`metrics.${field}`)}
              points={points}
              color={color}
              unit="/s"
              waiting={t("metrics.collecting")}
              now={t("metrics.now")}
              formatValue={formatNumber}
              formatAgo={formatAgo}
            />
          ))}
        </section>

        <div className="grid gap-4 xl:grid-cols-3">
          <MetricsCard
            title={t("metrics.space")}
            className="xl:col-span-2"
            aside={(
              <div className="flex gap-3 text-[11.5px] text-muted-foreground">
                <Legend color="var(--chart-1-deep)" label={t("metrics.data")} />
                <Legend color="var(--chart-1-soft)" label={t("metrics.indexes")} />
              </div>
            )}
          >
            <SpaceTreemap tables={tables} onOpenTable={onOpenTable} />
          </MetricsCard>
          <MetricsCard title={t("metrics.server_connections")}>
            {latest && connections !== null && <Connections sample={latest} total={connections} />}
          </MetricsCard>
        </div>

        <SlowQueries connection={connection} />

        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
          {RANKINGS.map(({ field, color }) => (
            <MetricsCard key={field} title={t(`metrics.ranking_${field}`)} hint={t(`metrics.ranking_${field}_hint`)}>
              <Ranking
                items={tables}
                value={(table) => table[field]}
                color={color}
                empty={tableMetrics.data ? t("metrics.nothing_yet") : t("metrics.collecting")}
                formatValue={formatNumber}
                onOpenTable={onOpenTable}
              />
            </MetricsCard>
          ))}
        </div>
      </div>
    </div>
  );
}

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="bg-card px-4 py-3">
      <dt className="text-[12px] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-[24px] font-semibold leading-tight tracking-tight text-foreground">{value}</dd>
      <dd className="mt-0.5 min-h-4 text-[11.5px] text-muted-foreground">{detail}</dd>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-[3px]" style={{ background: color }} />
      {label}
    </span>
  );
}

function Connections({ sample, total }: { sample: ActivitySample; total: number }) {
  const { t } = useTranslation();
  const states = CONNECTION_STATES.filter(({ field }) => field !== "unknown" || sample.unknown > 0);
  const free = Math.max(0, sample.maxConnections - total);

  return (
    <>
      <div className="text-[28px] font-semibold leading-none tracking-tight text-foreground">
        {total}
        <span className="ml-1.5 text-[12px] font-normal tracking-normal text-muted-foreground">
          {t("metrics.of_limit", { limit: sample.maxConnections })}
        </span>
      </div>
      <div className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {states.map(({ field, color }) => sample[field] > 0 && (
          <span key={field} className="min-w-1 transition-[flex-grow] duration-300" style={{ flexGrow: sample[field], background: color }} />
        ))}
        {free > 0 && <span className="bg-muted transition-[flex-grow] duration-300" style={{ flexGrow: free }} />}
      </div>
      <ul className="mt-4 divide-y divide-border/60 text-[12px]">
        {states.map(({ field, color }) => (
          <li key={field} className="flex items-center gap-2 py-2">
            <span className="size-2.5 rounded-[3px]" style={{ background: color }} />
            <span className="text-muted-foreground">{t(`metrics.state_${field}`)}</span>
            <strong className="ml-auto font-medium tabular-nums text-foreground">{sample[field]}</strong>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11.5px] text-muted-foreground">{t("metrics.server_connections_hint")}</p>
    </>
  );
}

function Ranking({ items, value, color, empty, formatValue, onOpenTable }: {
  items: TableMetrics[];
  value: (table: TableMetrics) => number;
  color: string;
  empty: string;
  formatValue: (value: number) => string;
  onOpenTable: (table: string) => void;
}) {
  const top = items.filter((item) => value(item) > 0).sort((left, right) => value(right) - value(left)).slice(0, RANKING_SIZE);
  if (top.length === 0) return <p className="py-10 text-center text-[12px] text-muted-foreground">{empty}</p>;
  const largest = value(top[0]);

  return (
    <ol className="-mx-2">
      {top.map((item) => (
        <li key={item.name}>
          <button
            type="button"
            className="w-full rounded-md px-2 py-1.5 text-left outline-none hover:bg-primary/[0.07] focus-visible:ring-2 focus-visible:ring-ring/40"
            title={`${item.name}: ${new Intl.NumberFormat().format(value(item))}`}
            onClick={() => onOpenTable(item.name)}
          >
            <span className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="truncate text-foreground">{item.name}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{formatValue(value(item))}</span>
            </span>
            <span
              className="mt-1 block h-1.5 min-w-0.5 rounded-r-[4px] transition-[width] duration-300"
              style={{ width: `${(value(item) / largest) * 100}%`, background: color }}
              aria-hidden="true"
            />
          </button>
        </li>
      ))}
    </ol>
  );
}
