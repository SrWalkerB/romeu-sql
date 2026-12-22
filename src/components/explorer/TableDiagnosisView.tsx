import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Copy, Info, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import type { Connection } from "@/domain/connections/types";
import { cacheHitPercent, diagnose, hasUsageHistory, type DiagnosisFinding } from "@/domain/database/diagnosis";
import { diagnoseTable } from "@/domain/database/service";
import { formatBytes, formatCount } from "@/lib/format";

const SEVERITY_STYLE = {
  critical: "bg-destructive/10 text-destructive",
  warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  info: "bg-primary/10 text-primary",
};

function findingParams(finding: DiagnosisFinding): Record<string, string | number> {
  switch (finding.id) {
    case "never_analyzed":
      return {};
    case "disk_reads":
      return { percent: finding.percent };
    case "foreign_keys":
      return { columns: finding.columns.join("; ") };
    case "unused_indexes":
      return { indexes: finding.indexes.map((index) => `${index.name} (${formatBytes(index.bytes)})`).join(", ") };
    case "seq_scans":
    case "dead_rows":
      return { percent: finding.percent, rows: formatCount(finding.rows) };
    default:
      return { rows: formatCount(finding.rows) };
  }
}

export function TableDiagnosisView({ connection, tableName }: { connection: Connection; tableName: string }) {
  const { t } = useTranslation();
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["tableDiagnosis", connection.id, connection.database, tableName],
    queryFn: () => diagnoseTable(connection, tableName),
    staleTime: 0,
  });

  const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString() : t("diagnosis.never"));

  const copySql = async (sql: string) => {
    try {
      await navigator.clipboard.writeText(sql);
      toast({ title: t("toast.copy_success"), variant: "success" });
    } catch (err) {
      toast({ title: t("common.error"), description: err instanceof Error ? err.message : String(err), variant: "error" });
    }
  };

  const findings = data ? diagnose(data) : [];
  const cachePercent = data ? cacheHitPercent(data) : null;

  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] text-foreground">{t("diagnosis.description")}</p>
          {data && (
            <p className="text-[11px] text-muted-foreground">
              {data.statsReset
                ? t("diagnosis.since", { date: formatDate(data.statsReset) })
                : t("diagnosis.since_unknown")}
            </p>
          )}
        </div>
        <Button type="button" variant="outline" size="sm" className="h-7 text-[12px]" disabled={isFetching} onClick={() => refetch()}>
          <RefreshCw size={13} className={isFetching ? "animate-spin" : undefined} />
          {t("diagnosis.refresh")}
        </Button>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
          <AlertTriangle size={14} className="shrink-0" />
          {error.message}
        </div>
      ) : data === undefined ? (
        <p className="py-16 text-center text-[12px] text-muted-foreground">{t("diagnosis.loading")}</p>
      ) : data === null ? (
        <p className="py-16 text-center text-[12px] text-muted-foreground">{t("diagnosis.unavailable")}</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-4">
            <Stat label={t("diagnosis.live_rows")} value={formatCount(data.liveRows)} />
            <Stat label={t("diagnosis.dead_rows")} value={formatCount(data.deadRows)} />
            <Stat label={t("diagnosis.seq_scans")} value={formatCount(data.seqScans)} />
            <Stat label={t("diagnosis.index_scans")} value={formatCount(data.indexScans)} />
            <Stat label={t("table_browser.size")} value={formatBytes(data.tableBytes + data.indexBytes)} />
            <Stat label={t("diagnosis.cache_hit")} value={cachePercent === null ? "-" : `${cachePercent}%`} />
            <Stat label={t("diagnosis.last_vacuum")} value={formatDate(data.lastVacuum)} />
            <Stat label={t("diagnosis.last_analyze")} value={formatDate(data.lastAnalyze)} />
          </dl>

          {findings.map((finding) => (
            <article key={finding.id} className="rounded-lg border border-border bg-card p-3">
              <div className="flex items-center gap-2">
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${SEVERITY_STYLE[finding.severity]}`}>
                  {t(`diagnosis.severity_${finding.severity}`)}
                </span>
                <h4 className="text-[13px] font-semibold text-foreground">{t(`diagnosis.${finding.id}_title`)}</h4>
              </div>
              <p className="mt-1.5 break-words text-[12px] text-muted-foreground">
                {t(`diagnosis.${finding.id}_detail`, { ...findingParams(finding), interpolation: { escapeValue: false } })}
              </p>
              {finding.sql && (
                <div className="mt-2 flex items-start gap-2 rounded-md bg-muted/50 p-2">
                  <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[11.5px] text-foreground">{finding.sql}</pre>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-6 shrink-0"
                    title={t("diagnosis.copy_sql")}
                    aria-label={t("diagnosis.copy_sql")}
                    onClick={() => copySql(finding.sql ?? "")}
                  >
                    <Copy size={12} />
                  </Button>
                </div>
              )}
            </article>
          ))}

          {!hasUsageHistory(data) ? (
            <Note icon={<Info size={14} className="shrink-0 text-primary" />} text={t("diagnosis.no_history")} />
          ) : findings.length === 0 && (
            <Note icon={<CheckCircle2 size={14} className="shrink-0 text-primary" />} text={t("diagnosis.healthy")} />
          )}
          <p className="text-[11.5px] text-muted-foreground">{t("diagnosis.query_hint")}</p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card px-3 py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-[12.5px] font-medium tabular-nums text-foreground" title={value}>{value}</dd>
    </div>
  );
}

function Note({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-[12px] text-foreground">
      {icon}
      {text}
    </div>
  );
}
