import type { BlockedSession } from "./types";

/** PostgreSQL reports pid 0 when a prepared transaction holds the lock. */
export const PREPARED_TRANSACTION_PID = 0;

export interface WaitingSession {
  session: BlockedSession;
  /** 1 waits directly for the culprit, 2 waits for someone who is waiting, and so on. */
  depth: number;
  /** Other sessions that also have to finish, outside this chain. */
  alsoBlockedBy: number[];
}

export interface LockChain {
  culprit: BlockedSession;
  waiting: WaitingSession[];
}

function followers(culprit: BlockedSession, sessions: BlockedSession[]) {
  // Breadth first, so each session hangs from the closest one that blocks it.
  const children = new Map<number, BlockedSession[]>();
  const seen = new Set([culprit.pid]);
  const queue = [culprit];
  for (let blocker = queue.shift(); blocker; blocker = queue.shift()) {
    const { pid } = blocker;
    const direct = sessions
      .filter((session) => !seen.has(session.pid) && session.blockedBy.includes(pid))
      .sort((left, right) => (right.waitMs ?? 0) - (left.waitMs ?? 0));
    children.set(pid, direct);
    for (const session of direct) {
      seen.add(session.pid);
      queue.push(session);
    }
  }
  return { children, seen };
}

function chainOf(culprit: BlockedSession, sessions: BlockedSession[]): LockChain {
  const { children, seen } = followers(culprit, sessions);
  const waiting: WaitingSession[] = [];
  const visit = (pid: number, depth: number) => {
    for (const session of children.get(pid) ?? []) {
      waiting.push({ session, depth, alsoBlockedBy: session.blockedBy.filter((blocker) => !seen.has(blocker)) });
      visit(session.pid, depth + 1);
    }
  };
  visit(culprit.pid, 1);
  return { culprit, waiting };
}

/** One chain per session that blocks others without waiting for anyone, the most harmful first. */
export function lockChains(sessions: BlockedSession[]): LockChain[] {
  const known = new Set(sessions.map((session) => session.pid));
  const chains = sessions
    .filter((session) => !session.blockedBy.some((pid) => known.has(pid)))
    .map((session) => chainOf(session, sessions))
    .filter((chain) => chain.waiting.length > 0);

  // A deadlock has no free session. PostgreSQL breaks it within about a second.
  if (chains.length === 0 && sessions.length > 1) {
    const oldest = [...sessions].sort((left, right) => (right.waitMs ?? 0) - (left.waitMs ?? 0))[0];
    return [chainOf(oldest, sessions)].filter((chain) => chain.waiting.length > 0);
  }
  return chains.sort((left, right) =>
    right.waiting.length - left.waiting.length || (right.culprit.transactionMs ?? 0) - (left.culprit.transactionMs ?? 0));
}

export type WaitReason = "table" | "row" | "someRow" | "transactions" | "advisory" | "other";

export function waitReason({ lockType, lockTable }: BlockedSession): WaitReason {
  switch (lockType) {
    case "relation":
      return lockTable ? "table" : "other";
    case "transactionid":
    case "tuple":
      return lockTable ? "row" : "someRow";
    case "virtualxid":
      return "transactions";
    case "advisory":
      return "advisory";
    default:
      return "other";
  }
}

export type CulpritState = "prepared" | "openTransaction" | "running" | "sessionLock" | "hidden";

export function culpritState({ pid, state }: BlockedSession): CulpritState {
  if (pid === PREPARED_TRANSACTION_PID) return "prepared";
  if (state?.startsWith("idle in transaction")) return "openTransaction";
  if (state === "idle") return "sessionLock";
  return state && state !== "disabled" ? "running" : "hidden";
}

/** "AccessExclusiveLock" is written ACCESS EXCLUSIVE everywhere else in PostgreSQL. */
export function lockModeName(mode: string | null) {
  return (mode ?? "").replace(/Lock$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase();
}
