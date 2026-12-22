import { describe, expect, it } from "vitest";
import { diagnose } from "./diagnosis";
import type { TableDiagnosis } from "./types";

const healthy: TableDiagnosis = {
  liveRows: 500_000,
  deadRows: 100,
  neverAnalyzed: false,
  seqScans: 10,
  seqRowsRead: 5_000_000,
  indexScans: 100_000,
  changesSinceAnalyze: 50,
  lastVacuum: null,
  lastAnalyze: null,
  tableBytes: 100_000_000,
  indexBytes: 10_000_000,
  indexCount: 2,
  blocksRead: 100,
  blocksHit: 1_000_000,
  statsReset: null,
  vacuumSql: "VACUUM",
  analyzeSql: "ANALYZE",
  unusedIndexes: [],
  unindexedForeignKeys: [],
};

const ids = (patch: Partial<TableDiagnosis>) => diagnose({ ...healthy, ...patch }).map((finding) => finding.id);

describe("table diagnosis", () => {
  it("reports nothing for a healthy table", () => {
    expect(ids({})).toEqual([]);
  });

  it("flags full scans of large tables only", () => {
    const scans = { seqScans: 1_000, seqRowsRead: 500_000_000, indexScans: 500 };
    expect(diagnose({ ...healthy, ...scans })).toEqual([
      { id: "seq_scans", severity: "critical", percent: 67, rows: 500_000 },
    ]);
    expect(ids({ ...scans, liveRows: 200 })).toEqual([]);
    expect(ids({ ...scans, seqRowsRead: 25_000 })).toEqual([]);
  });

  it("flags a large table without any index", () => {
    expect(ids({ indexCount: 0 })).toEqual(["no_index"]);
  });

  it("orders findings by severity", () => {
    expect(ids({
      deadRows: 400_000,
      changesSinceAnalyze: 200_000,
      unusedIndexes: [{ name: "big_idx", bytes: 5_000_000 }, { name: "tiny_idx", bytes: 8_192 }],
    })).toEqual(["dead_rows", "stale_stats", "unused_indexes"]);
  });

  it("does not call indexes unused without usage history", () => {
    expect(ids({ seqScans: 0, indexScans: 0, unusedIndexes: [{ name: "big_idx", bytes: 5_000_000 }] })).toEqual([]);
  });

  it("suggests an index for each uncovered foreign key", () => {
    const [finding] = diagnose({
      ...healthy,
      unindexedForeignKeys: [{ columns: "a_id", sql: "CREATE A" }, { columns: "b_id", sql: "CREATE B" }],
    });
    expect(finding).toMatchObject({ id: "foreign_keys", columns: ["a_id", "b_id"], sql: "CREATE A;\nCREATE B;" });
  });

  it("flags low cache usage and tables never analyzed", () => {
    expect(ids({ blocksRead: 500_000, blocksHit: 500_000, neverAnalyzed: true })).toEqual(["never_analyzed", "disk_reads"]);
  });
});
