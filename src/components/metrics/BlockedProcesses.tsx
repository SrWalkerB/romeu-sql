import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, CornerDownRight, LockKeyhole } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CopyableCode } from "@/components/CopyableCode";
import { Button } from "@/components/ui/button";
import type { Connection } from "@/domain/connections/types";
import { listBlockedSessions } from "@/domain/database/service";
import {
  culpritState,
  type LockChain,
  lockChains,
  lockModeName,
  PREPARED_TRANSACTION_PID,
  type WaitingSession,
  waitReason,
} from "@/domain/metrics/locks";
import type { BlockedSession } from "@/domain/metrics/types";
import { formatDuration, HIDDEN_QUERY } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MetricsCard } from "./MetricsCard";

const REFRESH_INTERVAL_MS = 5_000;
const NO_SESSIONS: BlockedSession[] = [];
const MAX_INDENT = 4;

export function BlockedProcesses({ connection }: { connection: Connection }) {
  const { t } = useTranslation();
  const { data = NO_SESSIONS, error, isPending } = useQuery({
    queryKey: ["blockedSessions", connection.id, connection.database],
    queryFn: () => listBlockedSessions(connection),
    refetchInterval: REFRESH_INTERVAL_MS,
    staleTime: 0,
  });
  const chains = useMemo(() => lockChains(data), [data]);
  const waitingCount = new Set(chains.flatMap((chain) => chain.waiting.map(({ session }) => session.pid))).size;

  return (
    <MetricsCard
      title={t("locks.title")}
      hint={t("locks.hint")}
      aside={waitingCount > 0 && (
        <span className="shrink-0 rounded-md bg-destructive/10 px-2 py-1 text-[11.5px] font-medium text-destructive">
          {t("locks.waiting_count", { count: waitingCount })}
        </span>
      )}
    >
      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-[12px] text-destructive">{error.message}</p>
      ) : isPending ? (
        <p className="text-[12px] text-muted-foreground">{t("metrics.collecting")}</p>
      ) : chains.length === 0 ? (
        <p className="flex items-center gap-2 text-[12px] text-foreground">
          <CheckCircle2 size={14} className="shrink-0 text-primary" />
          {t("locks.none")}
        </p>
      ) : (
        <div className="space-y-3">
          {chains.map((chain) => <Chain key={chain.culprit.pid} chain={chain} />)}
        </div>
      )}
    </MetricsCard>
  );
}

function Chain({ chain: { culprit, waiting } }: { chain: LockChain }) {
  const { t, i18n } = useTranslation();
  const [showRelease, setShowRelease] = useState(false);
  const state = culpritState(culprit);
  const prepared = culprit.pid === PREPARED_TRANSACTION_PID;

  return (
    <article className="overflow-hidden rounded-md border border-border">
      <div className="bg-destructive/[0.06] px-3 py-3">
        <div className="flex items-start gap-2.5">
          <LockKeyhole size={15} className="mt-0.5 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <h4 className="text-[13px] font-semibold text-foreground">
              {prepared
                ? t("locks.prepared_blocks", { count: waiting.length })
                : t("locks.blocks", { pid: culprit.pid, count: waiting.length })}
            </h4>
            <p className="mt-0.5 text-[12px] leading-5 text-foreground">
              {t(`locks.state_${state}`, { time: formatDuration(culprit.stateMs ?? 0, i18n.language) })}
            </p>
            <Origin session={culprit} />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 shrink-0 px-2.5 text-[12px]"
            aria-expanded={showRelease}
            onClick={() => setShowRelease((value) => !value)}
          >
            {t("locks.release")}
          </Button>
        </div>
        {!prepared && <Query session={culprit} label={t(state === "running" ? "locks.query" : "locks.last_query")} className="mt-2 pl-[25px]" />}
        {showRelease && <Release session={culprit} />}
      </div>
      <ul className="divide-y divide-border/60">
        {waiting.map((item) => <Waiting key={item.session.pid} item={item} />)}
      </ul>
    </article>
  );
}

function Origin({ session }: { session: BlockedSession }) {
  // Background workers, such as autovacuum, have no user or application.
  const parts = [session.user ?? session.backendType, session.application, session.client].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="truncate text-[11.5px] text-muted-foreground" title={parts.join(" · ")}>{parts.join(" · ")}</p>;
}

function Release({ session }: { session: BlockedSession }) {
  const { t } = useTranslation();
  const steps = session.pid === PREPARED_TRANSACTION_PID
    ? [
        { text: t("locks.release_find_prepared"), code: "SELECT gid, owner, prepared FROM pg_prepared_xacts;" },
        { text: t("locks.release_prepared"), code: "ROLLBACK PREPARED 'gid';" },
      ]
    : [
        ...(culpritState(session) === "running"
          ? [{ text: t("locks.release_cancel"), code: `SELECT pg_cancel_backend(${session.pid});` }]
          : []),
        { text: t("locks.release_terminate"), code: `SELECT pg_terminate_backend(${session.pid});` },
      ];

  return (
    <div className="mt-3 max-w-2xl space-y-2.5 pl-[25px] text-[12px] leading-5 text-muted-foreground">
      {steps.map(({ text, code }) => (
        <div key={code}>
          {text}
          <CopyableCode code={code} className="mt-1 bg-card" />
        </div>
      ))}
      <p>{t("locks.release_note")}</p>
    </div>
  );
}

function Waiting({ item: { session, depth, alsoBlockedBy } }: { item: WaitingSession }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="py-2.5 pr-3" style={{ paddingLeft: 12 + (Math.min(depth, MAX_INDENT) - 1) * 24 }}>
      <div className="flex items-start gap-2.5">
        <CornerDownRight size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] leading-5 text-foreground">
            <strong className="font-semibold tabular-nums">PID {session.pid}</strong>{" "}
            {t(`locks.wait_${waitReason(session)}`, {
              table: session.lockTable,
              mode: lockModeName(session.lockMode),
              interpolation: { escapeValue: false },
            })}
          </p>
          <Origin session={session} />
          {alsoBlockedBy.length > 0 && (
            <p className="text-[11.5px] text-muted-foreground">
              {t("locks.also_waits", { pids: alsoBlockedBy.map((pid) => `PID ${pid}`).join(", ") })}
            </p>
          )}
        </div>
        {session.waitMs !== null && (
          <span className="shrink-0 text-[12px] font-medium tabular-nums text-foreground">
            {t("locks.waiting_for", { time: formatDuration(session.waitMs, i18n.language) })}
          </span>
        )}
      </div>
      <Query session={session} label={t("locks.query")} className="mt-1 pl-[25px]" />
    </li>
  );
}

function Query({ session, label, className }: { session: BlockedSession; label: string; className?: string }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const query = session.query?.trim();
  if (query === HIDDEN_QUERY) {
    return <p className={cn("text-[11.5px] text-muted-foreground", className)}>{t("slow_queries.hidden")}</p>;
  }
  if (!query) return null;

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full min-w-0 items-center gap-1.5 rounded text-left text-[11.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <ChevronRight size={12} className={cn("shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} />
        <span className="shrink-0 text-muted-foreground">{label}</span>
        {!expanded && <span className="truncate font-mono text-foreground">{query.replace(/\s+/g, " ")}</span>}
      </button>
      {expanded && <CopyableCode code={query} className="mt-1.5 bg-card" />}
    </div>
  );
}
