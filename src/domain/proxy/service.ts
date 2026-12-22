import { invoke } from "@tauri-apps/api/core";
import { hydrateConnectionSecrets } from "../connections/repository";
import { getProxyPassword, setProxyPassword } from "../connections/secretsRepository";
import type { Connection } from "../connections/types";

export const DEFAULT_PROXY_PORT = 6543;

export interface ProxyStatus {
  connectionId: string;
  port: number;
  target: string;
  database: string;
  clients: number;
  lastError: string | null;
}

/** 192 random bits, in characters that need no escaping inside a connection URL. */
export function generateProxyPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}

async function run(connection: Connection, localPort: number, password: string) {
  return invoke<ProxyStatus[]>("proxy_start", {
    connectionId: connection.id,
    connection: await hydrateConnectionSecrets(connection),
    localPort,
    password,
  });
}

/** Keeps the password from last time, so programs already set up go on working. */
export async function startProxy(connection: Connection, localPort: number) {
  let password = await getProxyPassword(connection.id);
  if (!password) {
    password = generateProxyPassword();
    await setProxyPassword(connection.id, password);
  }
  return run(connection, localPort, password);
}

/** Restarts the proxy, which also drops whoever is using the old password. */
export async function renewProxyPassword(connection: Connection, proxy: ProxyStatus) {
  const password = generateProxyPassword();
  await setProxyPassword(connection.id, password);
  await stopProxy(connection.id);
  return run({ ...connection, database: proxy.database }, proxy.port, password);
}

export function stopProxy(connectionId: string) {
  return invoke<ProxyStatus[]>("proxy_stop", { connectionId });
}

export function listProxies() {
  return invoke<ProxyStatus[]>("proxy_list");
}

export function proxyUrl(connection: Connection, proxy: ProxyStatus, password: string) {
  const user = encodeURIComponent(connection.username || "postgres");
  // Only the way to the real database is encrypted; this part never leaves the computer.
  return `postgresql://${user}:${password}@127.0.0.1:${proxy.port}/${encodeURIComponent(proxy.database)}?sslmode=disable`;
}
