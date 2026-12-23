import { describe, expect, it } from "vitest";
import { culpritState, lockChains, lockModeName, waitReason } from "./locks";
import type { BlockedSession } from "./types";

const session = (pid: number, blockedBy: number[] = [], extra: Partial<BlockedSession> = {}): BlockedSession => ({
  pid, blockedBy, user: "app", application: null, client: null, backendType: "client backend",
  state: "active", query: "SELECT 1", stateMs: 0, transactionMs: 0, waitMs: blockedBy.length ? 100 : null,
  lockType: null, lockMode: null, lockTable: null, ...extra,
});

const shape = (sessions: BlockedSession[]) =>
  lockChains(sessions).map(({ culprit, waiting }) => [culprit.pid, waiting.map((item) => [item.session.pid, item.depth])]);

describe("lockChains", () => {
  it("puts everyone stuck behind a migration under the session that blocks it", () => {
    expect(shape([session(4, [2]), session(3, [2]), session(2, [1]), session(1)])).toEqual([
      [1, [[2, 1], [4, 2], [3, 2]]],
    ]);
  });

  it("shows a session under each culprit and names the others", () => {
    const chains = lockChains([session(1), session(2), session(3, [1, 2])]);
    expect(chains.map((chain) => chain.waiting[0].alsoBlockedBy)).toEqual([[2], [1]]);
  });

  it("puts the culprit that blocks more sessions first", () => {
    expect(shape([session(1), session(2, [1]), session(5), session(6, [5]), session(7, [6])]).map(([pid]) => pid)).toEqual([5, 1]);
  });

  it("still shows a deadlock and ignores a blocker that is already gone", () => {
    expect(shape([session(1, [2]), session(2, [1])])).toEqual([[1, [[2, 1]]]]);
    expect(shape([session(3, [99])])).toEqual([]);
    expect(shape([])).toEqual([]);
  });
});

describe("lock descriptions", () => {
  it("explains the wait and the culprit", () => {
    expect(waitReason(session(1, [2], { lockType: "relation", lockTable: "orders" }))).toBe("table");
    expect(waitReason(session(1, [2], { lockType: "transactionid" }))).toBe("someRow");
    expect(waitReason(session(1, [2], { lockType: "virtualxid" }))).toBe("transactions");
    expect(culpritState(session(0, [], { state: null }))).toBe("prepared");
    expect(culpritState(session(1, [], { state: "idle in transaction (aborted)" }))).toBe("openTransaction");
    expect(culpritState(session(1, [], { state: null }))).toBe("hidden");
    expect(lockModeName("AccessExclusiveLock")).toBe("ACCESS EXCLUSIVE");
  });
});
