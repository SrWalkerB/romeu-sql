import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import type { Connection } from "../connections/types";
import { generateProxyPassword, type ProxyStatus, proxyUrl, renewProxyPassword, startProxy } from "./service";

const saved = vi.hoisted(() => new Map<string, string>());

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));
vi.mock("../connections/repository", () => ({
  hydrateConnectionSecrets: vi.fn(async (connection: Connection) => ({ ...connection, password: "database secret" })),
}));
vi.mock("../connections/secretsRepository", () => ({
  getProxyPassword: vi.fn(async (id: string) => saved.get(id)),
  setProxyPassword: vi.fn(async (id: string, password: string) => {
    saved.set(id, password);
  }),
}));

const connection: Connection = {
  id: "c", name: "c", type: "postgres", host: "db.example.com", port: "5432",
  database: "other", username: "me@corp",
};
const proxy: ProxyStatus = { connectionId: "c", port: 6543, target: "db.example.com:5432", database: "app", clients: 0, lastError: null };

function lastStart() {
  const call = vi.mocked(invoke).mock.calls.filter(([command]) => command === "proxy_start").pop();
  return call?.[1] as { password: string; localPort: number; connection: Connection };
}

describe("proxy password", () => {
  beforeEach(() => {
    saved.clear();
    vi.mocked(invoke).mockClear();
  });

  it("is random and safe to paste in a URL", () => {
    expect(generateProxyPassword()).toMatch(/^[\w-]{32}$/);
    expect(generateProxyPassword()).not.toBe(generateProxyPassword());
  });

  it("stays the same between starts and is never the database password", async () => {
    await startProxy(connection, 6543);
    const first = lastStart().password;
    await startProxy(connection, 6543);
    expect(lastStart().password).toBe(first);
    expect(first).not.toBe("database secret");
  });

  it("changes on renewal, restarting the same port and database", async () => {
    await startProxy(connection, 6543);
    const first = lastStart().password;
    await renewProxyPassword(connection, proxy);
    expect(vi.mocked(invoke).mock.calls.map(([command]) => command)).toEqual(["proxy_start", "proxy_stop", "proxy_start"]);
    expect(lastStart()).toMatchObject({ localPort: 6543, connection: { database: "app" } });
    expect(lastStart().password).not.toBe(first);
    expect(saved.get("c")).toBe(lastStart().password);
  });

  it("goes in the address for the other program", () => {
    expect(proxyUrl(connection, proxy, "abc")).toBe("postgresql://me%40corp:abc@127.0.0.1:6543/app?sslmode=disable");
  });
});
