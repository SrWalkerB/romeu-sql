import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TableInfo } from "@/domain/database/types";
import { TableBrowser } from "./TableBrowser";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const table = (name: string, estimatedRows: number | null, totalBytes: number | null): TableInfo => ({
  name,
  type: "table",
  estimatedRows,
  totalBytes,
  reads: null,
  writes: null,
});

const stats = [table("accounts", 5, 900), table("orders", 100, 50), table("users", 20, 4000), table("zones", null, null)];
const tables = stats.map((item) => table(item.name, null, null));

const names = () => screen.getAllByRole("row").slice(1).map((row) => row.querySelector("td")?.textContent);

afterEach(cleanup);

describe("TableBrowser", () => {
  it("sorts by the clicked column, reverses on a second click and keeps unknown values last", async () => {
    render(<TableBrowser tables={tables} tableStats={stats} onSelectTable={vi.fn()} />);
    expect(names()).toEqual(["accounts", "orders", "users", "zones"]);

    await userEvent.click(screen.getByRole("button", { name: "table_browser.rows" }));
    expect(names()).toEqual(["orders", "users", "accounts", "zones"]);

    await userEvent.click(screen.getByRole("button", { name: "table_browser.rows" }));
    expect(names()).toEqual(["accounts", "users", "orders", "zones"]);

    await userEvent.click(screen.getByRole("button", { name: "table_browser.size" }));
    expect(names()).toEqual(["users", "accounts", "orders", "zones"]);
  });

  it("shows usage columns only when the engine reports them", async () => {
    const { rerender } = render(<TableBrowser tables={tables} tableStats={stats} onSelectTable={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "table_browser.reads" })).toBeNull();

    const usage = stats.map((item, index) => ({ ...item, reads: index * 10, writes: 100 - index }));
    rerender(<TableBrowser tables={tables} tableStats={usage} onSelectTable={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "table_browser.reads" }));
    expect(names()).toEqual(["zones", "users", "orders", "accounts"]);
    await userEvent.click(screen.getByRole("button", { name: "table_browser.writes" }));
    expect(names()).toEqual(["accounts", "orders", "users", "zones"]);
  });

  it("filters by name", async () => {
    render(<TableBrowser tables={tables} tableStats={stats} onSelectTable={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox"), "ORD");
    expect(names()).toEqual(["orders"]);
  });
});
