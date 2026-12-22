import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkspaceTab } from "@/domain/workspace/types";
import { WorkspaceTabs } from "./WorkspaceTabs";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => ({
      "workspace_tabs.open_tables": "Open tables",
      "workspace_tabs.context_menu": "Tab actions",
      "workspace_tabs.close_others": "Close others",
      "workspace_tabs.close_right": "Close to the right",
      "workspace_tabs.close_all": "Close all tabs",
      "common.close": "Close",
    }[key] ?? key),
  }),
}));

afterEach(cleanup);

describe("WorkspaceTabs table list", () => {
  it("stays pinned beside open tables and goes back to the list", () => {
    const onSelect = vi.fn();
    const tabs = [createWorkspaceTab("users")];
    const actions = { onSelect, onClose: vi.fn(), onCloseAll: vi.fn(), onCloseOthers: vi.fn(), onCloseToRight: vi.fn() };
    const { rerender } = render(<WorkspaceTabs tabs={tabs} activeTabId={tabs[0].id} {...actions} />);

    const list = screen.getByRole("tab", { name: "table_browser.title" });
    expect(list).toHaveAttribute("aria-selected", "false");
    fireEvent.click(list);
    expect(onSelect).toHaveBeenCalledWith(null);

    rerender(<WorkspaceTabs tabs={[]} activeTabId={null} {...actions} />);
    expect(screen.getByRole("tab", { name: "table_browser.title" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("WorkspaceTabs context menu", () => {
  it("targets the tab that opened the menu", () => {
    const onCloseOthers = vi.fn();
    const onCloseToRight = vi.fn();
    const tabs = [createWorkspaceTab("users"), createWorkspaceTab("orders")];

    render(
      <WorkspaceTabs
        tabs={tabs}
        activeTabId={tabs[0].id}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onCloseOthers={onCloseOthers}
        onCloseToRight={onCloseToRight}
        onCloseAll={vi.fn()}
      />,
    );

    fireEvent.contextMenu(screen.getByRole("tab", { name: "users" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Close to the right" }));

    expect(onCloseToRight).toHaveBeenCalledWith(tabs[0].id);
    expect(onCloseOthers).not.toHaveBeenCalled();
  });

  it("disables actions that cannot affect another tab", () => {
    const tabs = [createWorkspaceTab("users")];

    render(
      <WorkspaceTabs
        tabs={tabs}
        activeTabId={tabs[0].id}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onCloseOthers={vi.fn()}
        onCloseToRight={vi.fn()}
        onCloseAll={vi.fn()}
      />,
    );

    fireEvent.contextMenu(screen.getByRole("tab", { name: "users" }));

    expect(screen.getByRole("menuitem", { name: "Close others" })).toBeDisabled();
    expect(screen.getByRole("menuitem", { name: "Close to the right" })).toBeDisabled();
  });
});

