import { useMemo, useState } from "react";
import { Activity, AlertTriangle, ArrowDown, ArrowUp, Loader2, Table, Eye, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BenchmarkAnalyzeResult, BenchmarkProgress, TableInfo } from "@/domain/database/types";
import { formatBytes, formatCount } from "@/lib/format";

interface TableBrowserProps {
  tables: TableInfo[];
  tableStats?: TableInfo[];
  benchmark?: BenchmarkAnalyzeResult;
  benchmarking?: boolean;
  benchmarkProgress?: BenchmarkProgress | null;
  benchmarkError?: string | null;
  onBenchmark?: () => void;
  onSelectTable: (table: string) => void;
}

type SortField = "name" | "type" | "rows" | "size" | "reads" | "writes";
interface SortState {
  field: SortField;
  descending: boolean;
}

const BASE_FIELDS: SortField[] = ["name", "type", "rows", "size"];
const USAGE_FIELDS: SortField[] = ["reads", "writes"];
const NO_STATS: TableInfo[] = [];

function sortValue(table: TableInfo, field: SortField) {
  if (field === "rows") return table.estimatedRows;
  if (field === "size") return table.totalBytes;
  if (field === "reads") return table.reads;
  if (field === "writes") return table.writes;
  return field === "type" ? table.type : table.name;
}

function compareTables(left: TableInfo, right: TableInfo, { field, descending }: SortState) {
  const a = sortValue(left, field);
  const b = sortValue(right, field);
  // Unknown values stay at the bottom in both directions.
  if (a === null || b === null) {
    if (a !== b) return a === null ? 1 : -1;
    return left.name.localeCompare(right.name);
  }
  const order = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
  return (descending ? -order : order) || left.name.localeCompare(right.name);
}

function formatMs(value: number) {
  if (value < 1000) return `${value.toFixed(value >= 100 ? 0 : 1)} ms`;
  return `${(value / 1000).toFixed(2)} s`;
}

function scoreColor(score: number) {
  if (score >= 85) return "bg-primary";
  if (score >= 65) return "bg-blue-400";
  if (score >= 45) return "bg-amber-500";
  return "bg-destructive";
}

export function TableBrowser({
  tables,
  tableStats = NO_STATS,
  benchmark,
  benchmarking = false,
  benchmarkProgress,
  benchmarkError,
  onBenchmark,
  onSelectTable,
}: TableBrowserProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState>({ field: "name", descending: false });
  const visibleTables = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const statsByName = new Map(tableStats.map((item) => [item.name, item]));
    return tables
      .filter((table) => table.name.toLocaleLowerCase().includes(query))
      .map((table): TableInfo => {
        const stats = statsByName.get(table.name);
        return {
          name: table.name,
          type: table.type || stats?.type || "table",
          estimatedRows: stats?.estimatedRows ?? null,
          totalBytes: stats?.totalBytes ?? null,
          reads: stats?.reads ?? null,
          writes: stats?.writes ?? null,
        };
      })
      .sort((left, right) => compareTables(left, right, sort));
  }, [search, sort, tables, tableStats]);

  // Only engines that track table usage report these counters.
  const hasUsage = tableStats.some((table) => table.reads !== null || table.writes !== null);
  // The row icon already tells tables from views, so the column only earns its space when types are mixed.
  const hasMixedTypes = new Set(tables.map((table) => table.type)).size > 1;
  const fields = [...BASE_FIELDS.filter((field) => field !== "type" || hasMixedTypes), ...(hasUsage ? USAGE_FIELDS : [])];
  const largestBytes = Math.max(1, ...tableStats.map((table) => table.totalBytes ?? 0));

  const toggleSort = (field: SortField) => {
    setSort((current) => ({
      field,
      // Largest first is the useful starting point for numbers.
      descending: current.field === field ? !current.descending : field !== "name" && field !== "type",
    }));
  };

  if (tables.length === 0) {
    return (
      <div className="py-20 text-center text-[13px] text-muted-foreground">
        {t("table_browser.no_tables")}
      </div>
    );
  }

  return (
    <section className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-5 py-2">
        <div className="relative w-72 min-w-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/60" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("shell.search_tables")}
            aria-label={t("shell.search_tables")}
            className="h-8 pl-8 text-[12px] md:text-[12px]"
          />
        </div>
        {search.trim() && (
          <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
            {t("table_browser.match_count", { shown: visibleTables.length, total: tables.length })}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto h-8 text-[12px]"
          onClick={onBenchmark}
          disabled={benchmarking}
        >
          {benchmarking ? <Loader2 size={14} className="animate-spin" /> : <Activity size={14} />}
          {t("table_browser.benchmark")}
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {(benchmark || benchmarking || benchmarkError) && (
          <BenchmarkPanel
            benchmark={benchmark}
            benchmarking={benchmarking}
            progress={benchmarkProgress}
            error={benchmarkError}
            onSelectTable={onSelectTable}
          />
        )}

        <table className="w-full text-left text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-background text-[11.5px] text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]">
            <tr>
              {fields.map((field) => {
                const active = sort.field === field;
                const numeric = field !== "name" && field !== "type";
                const SortIcon = sort.descending ? ArrowDown : ArrowUp;
                return (
                  <th
                    key={field}
                    className={`h-8 px-3 font-medium first:pl-5 last:pr-5 ${field === "name" ? "w-[36%]" : ""} ${numeric ? "text-right" : ""}`}
                    aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}
                  >
                    <button
                      type="button"
                      className={`inline-flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 ${numeric ? "flex-row-reverse" : ""} ${active ? "text-foreground" : ""}`}
                      onClick={() => toggleSort(field)}
                      title={USAGE_FIELDS.includes(field) ? t(`table_browser.${field}_desc`) : undefined}
                    >
                      {t(`table_browser.${field}`)}
                      {active && <SortIcon size={12} />}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleTables.map((table) => (
              <tr
                key={table.name}
                className="group cursor-pointer border-b border-border/50 transition-colors hover:bg-primary/[0.07]"
                onClick={() => onSelectTable(table.name)}
              >
                <td className="h-8 px-3 pl-5">
                  <button
                    type="button"
                    className="flex items-center gap-2.5 rounded-sm text-left text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {table.type.includes("view")
                      ? <Eye size={14} className="shrink-0 text-muted-foreground/70 group-hover:text-primary" />
                      : <Table size={14} className="shrink-0 text-muted-foreground/70 group-hover:text-primary" />}
                    {table.name}
                  </button>
                </td>
                {hasMixedTypes && <td className="px-3 text-muted-foreground">{table.type}</td>}
                <NumberCell value={table.estimatedRows} text={formatCount(table.estimatedRows)} />
                <NumberCell
                  value={table.totalBytes}
                  text={formatBytes(table.totalBytes)}
                  share={(table.totalBytes ?? 0) / largestBytes}
                />
                {hasUsage && (
                  <>
                    <NumberCell value={table.reads} text={formatCount(table.reads)} />
                    <NumberCell value={table.writes} text={formatCount(table.writes)} />
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {visibleTables.length === 0 && (
          <div className="py-12 text-center text-[13px] text-muted-foreground">
            {t("table_browser.no_matching_tables")}
          </div>
        )}
      </div>
    </section>
  );
}

function NumberCell({ value, text, share }: { value: number | null; text: string; share?: number }) {
  return (
    <td className={`whitespace-nowrap px-3 text-right tabular-nums last:pr-5 ${value ? "text-foreground/80" : "text-muted-foreground/50"}`}>
      {share !== undefined && value !== null && (
        <span className="mr-3 hidden h-1 w-20 align-middle lg:inline-block" aria-hidden="true">
          <span className="block h-full rounded-full bg-primary/70" style={{ width: `${share * 100}%` }} />
        </span>
      )}
      <span className="inline-block min-w-14">{text}</span>
    </td>
  );
}

function BenchmarkPanel({
  benchmark,
  benchmarking,
  progress,
  error,
  onSelectTable,
}: {
  benchmark?: BenchmarkAnalyzeResult;
  benchmarking: boolean;
  progress?: BenchmarkProgress | null;
  error?: string | null;
  onSelectTable: (table: string) => void;
}) {
  const { t } = useTranslation();
  const lowestScores = benchmark?.tables.slice(0, 6) ?? [];

  return (
    <div className="border-b border-border bg-muted/30 px-5 py-3 text-[12px]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="font-semibold text-foreground" title={t("table_browser.benchmark_desc")}>{t("table_browser.benchmark")}</span>
        {benchmarking && (
          <span className="inline-flex items-center gap-1.5 tabular-nums text-primary">
            <Loader2 size={13} className="animate-spin" />
            {t("table_browser.running")}
            {progress && ` ${progress.done}/${progress.total}`}
          </span>
        )}
        {benchmark && (
          <>
            <Metric label={t("table_browser.average_score")} value={`${benchmark.averageScore}/100`} />
            <Metric label={t("table_browser.tables_tested")} value={String(benchmark.tableCount)} />
            <Metric label={t("table_browser.slowest_table")} value={benchmark.slowestTable || "-"} />
            <Metric label={t("table_browser.latency")} value={formatMs(benchmark.latencyMs)} title={t("table_browser.latency_desc")} />
            <Metric label={t("table_browser.total_time")} value={formatMs(benchmark.totalMs)} />
          </>
        )}
      </div>

      {error && (
        <div className="mt-2 flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-destructive">
          <AlertTriangle size={14} className="shrink-0" />
          {error}
        </div>
      )}

      {lowestScores.length > 0 && (
        <div className="mt-2">
          <div className="mb-1 text-[11.5px] text-muted-foreground">{t("table_browser.lowest_scores")}</div>
          {lowestScores.map((table) => (
            <button
              key={table.tableName}
              type="button"
              className="-mx-2 flex h-7 w-[calc(100%+1rem)] items-center gap-4 rounded-md px-2 text-left outline-none hover:bg-primary/[0.07] focus-visible:ring-2 focus-visible:ring-ring/40"
              onClick={() => onSelectTable(table.tableName)}
            >
              <span className="w-64 shrink-0 truncate text-foreground">{table.tableName}</span>
              <span className="h-1 w-24 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span className={`block h-full rounded-full ${scoreColor(table.score)}`} style={{ width: `${table.score}%` }} />
              </span>
              <span className="w-8 shrink-0 text-right font-medium tabular-nums text-foreground">{table.score}</span>
              <span className="w-20 shrink-0 text-right tabular-nums text-muted-foreground">{formatMs(table.totalMs)}</span>
              <span className="min-w-0 truncate text-muted-foreground">
                {table.notes.slice(0, 2).map((note) => t(`table_browser.notes.${note.code}`, { detail: note.detail })).join(" · ")}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <span className="text-muted-foreground" title={title}>
      {label} <strong className="font-medium tabular-nums text-foreground">{value}</strong>
    </span>
  );
}
