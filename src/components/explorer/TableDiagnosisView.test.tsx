import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { createInstance } from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "@/domain/connections/types";
import { diagnoseTable } from "@/domain/database/service";
import type { TableDiagnosis } from "@/domain/database/types";
import pt from "@/i18n/locales/pt.json";
import { TableDiagnosisView } from "./TableDiagnosisView";

vi.mock("@/domain/database/service", () => ({ diagnoseTable: vi.fn() }));

const everythingWrong: TableDiagnosis = {
  liveRows: 100_000,
  deadRows: 100_000,
  neverAnalyzed: false,
  seqScans: 1_000,
  seqRowsRead: 100_000_000,
  indexScans: 100,
  changesSinceAnalyze: 90_000,
  lastVacuum: null,
  lastAnalyze: "2026-12-01T10:00:00+00:00",
  tableBytes: 50_000_000,
  indexBytes: 5_000_000,
  indexCount: 1,
  blocksRead: 500_000,
  blocksHit: 500_000,
  statsReset: "2026-01-01T00:00:00+00:00",
  vacuumSql: "VACUUM (ANALYZE) public.orders",
  analyzeSql: "ANALYZE public.orders",
  unusedIndexes: [{ name: "old_idx", bytes: 5_242_880 }],
  unindexedForeignKeys: [{ columns: "user_id", sql: "CREATE INDEX CONCURRENTLY ON public.orders (user_id)" }],
};

async function renderView(result: TableDiagnosis | null | Error) {
  if (result instanceof Error) vi.mocked(diagnoseTable).mockRejectedValue(result);
  else vi.mocked(diagnoseTable).mockResolvedValue(result);
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({ lng: "pt", resources: { pt: { translation: pt } } });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TableDiagnosisView connection={{ id: "c", database: "db" } as Connection} tableName="orders" />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

afterEach(cleanup);

describe("TableDiagnosisView", () => {
  it("explains every problem with translated text and suggested SQL", async () => {
    const { container } = await renderView(everythingWrong);

    expect(await screen.findAllByRole("article")).toHaveLength(6);
    expect(screen.getByText("Muitas leituras completas")).toBeTruthy();
    expect(screen.getByText("VACUUM (ANALYZE) public.orders")).toBeTruthy();
    expect(screen.getByText(/old_idx \(5\.0 MB\)/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/diagnosis\.|\{\{/);
  });

  it("does not claim the table is healthy without usage history", async () => {
    await renderView({
      ...everythingWrong, deadRows: 0, seqScans: 0, indexScans: 0, changesSinceAnalyze: 0,
      blocksRead: 0, blocksHit: 0, unusedIndexes: [], unindexedForeignKeys: [],
    });

    expect(await screen.findByText(pt.diagnosis.no_history)).toBeTruthy();
    expect(screen.queryByText(pt.diagnosis.healthy)).toBeNull();
  });

  it("shows the real error and the unsupported state", async () => {
    await renderView(new Error("connection refused"));
    expect(await screen.findByText("connection refused")).toBeTruthy();
    cleanup();
    await renderView(null);
    expect(await screen.findByText(pt.diagnosis.unavailable)).toBeTruthy();
  });
});
