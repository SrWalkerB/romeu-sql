import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Info, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CopyableCode } from "@/components/CopyableCode";
import { Button } from "@/components/ui/button";
import type { Connection } from "@/domain/connections/types";
import { getSlowQueries } from "@/domain/database/service";
import type { SlowQueries as SlowQueriesData, SlowQuery, SlowQueryOrder } from "@/domain/metrics/types";
import { cn } from "@/lib/utils";
import { MetricsCard } from "./MetricsCard";

const ORDERS: SlowQueryOrder[] = ["total", "mean", "calls"];
const HIDDEN_QUERY = "<insufficient privilege>";

export function SlowQueries({ connection }: { connection: Connection }) {
  const { t } = useTranslation();
  const [order, setOrder] = useState<SlowQueryOrder>("total");
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["slowQueries", connection.id, connection.database, order],
    queryFn: () => getSlowQueries(connection, order),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    staleTime: 0,
  });

  return (
    <MetricsCard
      title={t("slow_queries.title")}
      hint={t("slow_queries.hint")}
      aside={(
        <div className="flex shrink-0 items-center gap-2">
          {data?.status === "ready" && (
            <div role="radiogroup" aria-label={t("slow_queries.order")} className="flex rounded-md bg-muted p-0.5">
              {ORDERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={order === value}
                  onClick={() => setOrder(value)}
                  className={cn(
                    "h-6 rounded px-2.5 text-[11.5px] font-medium transition-colors",
                    order === value ? "bg-card text-foreground shadow-sm dark:bg-white/10" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t(`slow_queries.order_${value}`)}
                </button>
              ))}
            </div>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            disabled={isFetching}
            onClick={() => void refetch()}
            aria-label={t("slow_queries.check_again")}
            title={t("slow_queries.check_again")}
          >
            <RefreshCw size={13} className={cn(isFetching && "animate-spin")} />
          </Button>
        </div>
      )}
    >
      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-[12px] text-destructive">{error.message}</p>
      ) : !data ? (
        <p className="py-10 text-center text-[12px] text-muted-foreground">{t("metrics.collecting")}</p>
      ) : data.status !== "ready" ? (
        <ExtensionGuide data={data} database={connection.database} />
      ) : data.rows.length === 0 ? (
        <p className="py-10 text-center text-[12px] text-muted-foreground">{t("metrics.nothing_yet")}</p>
      ) : (
        <QueryTable rows={data.rows} />
      )}
    </MetricsCard>
  );
}

function ExtensionGuide({ data, database }: { data: SlowQueriesData; database: string }) {
  const { t } = useTranslation();
  const steps: Array<{ text: string; code?: string }> = [];
  if (data.status === "unavailable") steps.push({ text: t("slow_queries.step_install") });
  if (!data.preloaded) {
    steps.push({ text: t("slow_queries.step_preload"), code: "shared_preload_libraries = 'pg_stat_statements'" });
  }
  if (data.status !== "notLoaded") {
    steps.push({ text: t("slow_queries.step_create", { database }), code: "CREATE EXTENSION pg_stat_statements;" });
  }

  return (
    <div className="max-w-2xl">
      <p className="flex items-start gap-2 text-[12.5px] leading-5 text-foreground">
        <Info size={15} className="mt-0.5 shrink-0 text-primary" />
        <span>
          <strong className="font-semibold">{t("slow_queries.needs_extension")}</strong>{" "}
          {t(`slow_queries.status_${data.status}`)}
        </span>
      </p>
      <ol className="mt-3 space-y-3 pl-[23px]">
        {steps.map(({ text, code }, index) => (
          <li key={text} className="text-[12px] leading-5 text-muted-foreground">
            {steps.length > 1 && <span className="mr-1 font-semibold text-foreground">{index + 1}.</span>}
            {text}
            {code && <CopyableCode code={code} className="mt-1.5" />}
          </li>
        ))}
      </ol>
      <p className="mt-3 pl-[23px] text-[11.5px] leading-5 text-muted-foreground">{t("slow_queries.guide_note")}</p>
    </div>
  );
}

function QueryTable({ rows }: { rows: SlowQuery[] }) {
  const { t } = useTranslation();
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full table-fixed text-left text-[12px]">
        <thead className="text-[11.5px] text-muted-foreground">
          <tr className="border-b border-border">
            <th className="px-4 py-2 font-medium">{t("slow_queries.query")}</th>
            <th className="w-40 px-3 py-2 font-medium">{t("slow_queries.share")}</th>
            <th className="w-24 px-3 py-2 text-right font-medium">{t("slow_queries.total")}</th>
            <th className="w-24 px-3 py-2 text-right font-medium">{t("slow_queries.mean")}</th>
            <th className="w-24 px-3 py-2 text-right font-medium">{t("slow_queries.calls")}</th>
            <th className="w-28 px-4 py-2 text-right font-medium">{t("slow_queries.cache")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <QueryRow key={`${index}:${row.query}`} row={row} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function QueryRow({ row }: { row: SlowQuery }) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const hidden = !row.query || row.query === HIDDEN_QUERY;
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const duration = (ms: number) => {
    if (ms < 1000) return `${number.format(ms)} ms`;
    if (ms < 60_000) return `${number.format(ms / 1000)} s`;
    if (ms < 3_600_000) return `${number.format(ms / 60_000)} min`;
    return `${number.format(ms / 3_600_000)} h`;
  };
  const numberCell = "px-3 py-2 text-right tabular-nums text-foreground";

  return (
    <>
      <tr className="border-b border-border/60 align-middle hover:bg-primary/[0.04]">
        <td className="px-4 py-2">
          {hidden ? (
            <span className="text-muted-foreground">{t("slow_queries.hidden")}</span>
          ) : (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              className="flex w-full min-w-0 items-center gap-1.5 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <ChevronRight size={12} className={cn("shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} />
              <span className="truncate font-mono text-[11.5px] text-foreground">{row.query.replace(/\s+/g, " ").trim()}</span>
            </button>
          )}
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="h-1.5 flex-1" aria-hidden="true">
              <span className="block h-full min-w-0.5 rounded-r-[4px]" style={{ width: `${row.share ?? 0}%`, background: "var(--chart-1)" }} />
            </span>
            <span className="w-11 text-right tabular-nums text-muted-foreground">{number.format(row.share ?? 0)}%</span>
          </div>
        </td>
        <td className={numberCell}>{duration(row.totalMs)}</td>
        <td className={numberCell}>{duration(row.meanMs)}</td>
        <td className={numberCell}>{new Intl.NumberFormat(i18n.language, { notation: "compact", maximumFractionDigits: 1 }).format(row.calls)}</td>
        <td className="px-4 py-2 text-right tabular-nums text-foreground">{row.cachePercent === null ? "–" : `${number.format(row.cachePercent)}%`}</td>
      </tr>
      {expanded && (
        <tr className="border-b border-border/60">
          <td colSpan={6} className="px-4 pb-3 pt-1">
            <CopyableCode code={row.query} />
          </td>
        </tr>
      )}
    </>
  );
}
