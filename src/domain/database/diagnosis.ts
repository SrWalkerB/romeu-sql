import type { TableDiagnosis } from "./types";

export type DiagnosisSeverity = "critical" | "warning" | "info";

export type DiagnosisFinding = { severity: DiagnosisSeverity; sql?: string } & (
  | { id: "no_index"; rows: number }
  | { id: "seq_scans"; percent: number; rows: number }
  | { id: "dead_rows"; percent: number; rows: number }
  | { id: "stale_stats"; rows: number }
  | { id: "never_analyzed" }
  | { id: "disk_reads"; percent: number }
  | { id: "foreign_keys"; columns: string[] }
  | { id: "unused_indexes"; indexes: Array<{ name: string; bytes: number }> }
);

// Reading a small table in full is faster than using an index.
const LARGE_TABLE_ROWS = 10_000;
const MIN_SCANS = 50;
const MIN_BLOCKS = 10_000;
const MIN_UNUSED_INDEX_BYTES = 1024 * 1024;

const SEVERITY_ORDER: Record<DiagnosisSeverity, number> = { critical: 0, warning: 1, info: 2 };

const percentOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export function hasUsageHistory(table: TableDiagnosis) {
  return table.seqScans + table.indexScans >= MIN_SCANS;
}

export function cacheHitPercent(table: TableDiagnosis) {
  const blocks = table.blocksRead + table.blocksHit;
  return blocks > 0 ? percentOf(table.blocksHit, blocks) : null;
}

export function diagnose(table: TableDiagnosis): DiagnosisFinding[] {
  const findings: DiagnosisFinding[] = [];
  const isLarge = table.liveRows > LARGE_TABLE_ROWS;

  if (isLarge && table.indexCount === 0) {
    findings.push({ id: "no_index", severity: "critical", rows: table.liveRows });
  } else if (isLarge && table.seqScans >= MIN_SCANS) {
    const percent = percentOf(table.seqScans, table.seqScans + table.indexScans);
    // LIMIT queries also count as full scans, but read few rows.
    const rowsPerScan = Math.round(table.seqRowsRead / table.seqScans);
    if (percent >= 10 && rowsPerScan > LARGE_TABLE_ROWS) {
      findings.push({ id: "seq_scans", severity: percent >= 50 ? "critical" : "warning", percent, rows: rowsPerScan });
    }
  }

  const deadPercent = percentOf(table.deadRows, table.liveRows + table.deadRows);
  if (table.deadRows > 1_000 && deadPercent >= 20) {
    findings.push({
      id: "dead_rows",
      severity: deadPercent >= 40 ? "critical" : "warning",
      percent: deadPercent,
      rows: table.deadRows,
      sql: table.vacuumSql,
    });
  }

  if (table.neverAnalyzed && table.tableBytes > 1024 * 1024) {
    findings.push({ id: "never_analyzed", severity: "warning", sql: table.analyzeSql });
  } else if (table.changesSinceAnalyze > Math.max(1_000, table.liveRows * 0.2)) {
    findings.push({ id: "stale_stats", severity: "warning", rows: table.changesSinceAnalyze, sql: table.analyzeSql });
  }

  const cachePercent = cacheHitPercent(table);
  if (cachePercent !== null && table.blocksRead + table.blocksHit >= MIN_BLOCKS && cachePercent < 90) {
    findings.push({ id: "disk_reads", severity: "warning", percent: cachePercent });
  }

  if (isLarge && table.unindexedForeignKeys.length > 0) {
    findings.push({
      id: "foreign_keys",
      severity: "warning",
      columns: table.unindexedForeignKeys.map((key) => key.columns),
      sql: table.unindexedForeignKeys.map((key) => `${key.sql};`).join("\n"),
    });
  }

  const unusedIndexes = table.unusedIndexes.filter((index) => index.bytes >= MIN_UNUSED_INDEX_BYTES);
  if (hasUsageHistory(table) && unusedIndexes.length > 0) {
    findings.push({ id: "unused_indexes", severity: "info", indexes: unusedIndexes });
  }

  return findings.sort((left, right) => SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity]);
}
