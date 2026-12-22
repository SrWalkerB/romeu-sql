import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadAndInstallUpdate, restartApp } from "@/lib/updates";
import { Titlebar } from "./Titlebar";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en", changeLanguage: vi.fn() },
    t: (key: string) => key,
  }),
}));
vi.mock("../context/ThemeContext", () => ({
  useTheme: () => ({ theme: "light", setTheme: vi.fn() }),
}));
vi.mock("@/domain/settings/repository", () => ({
  loadSettings: vi.fn(async () => ({ updates: { autoCheck: true } })),
  updateSettings: vi.fn(),
}));
vi.mock("@/lib/updates", () => ({
  checkForUpdates: vi.fn(async () => ({
    currentVersion: "0.1.0-alpha.23",
    latestVersion: "0.1.0-alpha.24",
    releaseUrl: "",
    hasUpdate: true,
  })),
  downloadAndInstallUpdate: vi.fn(),
  restartApp: vi.fn(async () => undefined),
}));

const installResult = { version: "v0.1.0-alpha.24", installerPath: "", releaseUrl: "" };

describe("Titlebar update dialog", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("offers a restart when the update was installed in place", async () => {
    vi.mocked(downloadAndInstallUpdate).mockResolvedValue({
      ...installResult,
      restartRequired: true,
    });
    render(<Titlebar onOpenSettings={vi.fn()} />);

    fireEvent.click(await screen.findByText("updates.install"));
    fireEvent.click(await screen.findByText("updates.restart_now"));

    expect(restartApp).toHaveBeenCalledOnce();
    expect(downloadAndInstallUpdate).toHaveBeenCalledOnce();
  });

  it("closes when an external installer takes over", async () => {
    vi.mocked(downloadAndInstallUpdate).mockResolvedValue({
      ...installResult,
      restartRequired: false,
    });
    render(<Titlebar onOpenSettings={vi.fn()} />);

    fireEvent.click(await screen.findByText("updates.install"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the reason when the installation fails", async () => {
    vi.mocked(downloadAndInstallUpdate).mockRejectedValue("Administrator permission was not granted.");
    render(<Titlebar onOpenSettings={vi.fn()} />);

    fireEvent.click(await screen.findByText("updates.install"));

    expect(await screen.findByText("Administrator permission was not granted.")).toBeTruthy();
    expect(screen.getByText("updates.install")).toBeTruthy();
  });
});
