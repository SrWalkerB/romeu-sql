/** Running totals since the server's last statistics reset. */
export interface ActivitySample {
  /** Server clock, in ms. */
  at: number;
  transactions: number;
  rowsRead: number;
  rowsWritten: number;
  blocksHit: number;
  blocksRead: number;
  active: number;
  /** Running a query that waits for another session's lock. */
  blocked: number;
  inTransaction: number;
  idle: number;
  /** Sessions whose state this user is not allowed to see. */
  unknown: number;
  maxConnections: number;
}

/** A session that waits for a lock or makes another one wait. */
export interface BlockedSession {
  pid: number;
  blockedBy: number[];
  user: string | null;
  application: string | null;
  client: string | null;
  backendType: string | null;
  state: string | null;
  query: string | null;
  stateMs: number | null;
  transactionMs: number | null;
  /** Null when the session is not waiting. */
  waitMs: number | null;
  lockType: string | null;
  lockMode: string | null;
  lockTable: string | null;
}

export type SlowQueryOrder = "total" | "mean" | "calls";

export interface SlowQuery {
  query: string;
  calls: number;
  totalMs: number;
  meanMs: number;
  rows: number;
  cachePercent: number | null;
  /** Percentage of the time spent by every query of this database. */
  share: number | null;
}

export interface SlowQueries {
  status: "ready" | "unavailable" | "notInstalled" | "notLoaded";
  /** Null when this user may not see the server's preload setting. */
  preloaded: boolean | null;
  rows: SlowQuery[];
}

export interface TableMetrics {
  name: string;
  deadRows: number;
  fullScanRows: number;
  reads: number;
  writes: number;
  tableBytes: number;
  indexBytes: number;
}
