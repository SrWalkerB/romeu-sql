export type DbEngine = "postgres" | "mysql" | "sqlite" | "sqlserver";

export interface Connection {
  id: string;
  name: string;
  type: DbEngine;
  host: string;
  port: string;
  database: string;
  username: string;
  password?: string;
  group?: string;
  color?: string;
  comment?: string;
  savePassword?: boolean;
  sslMode?: string;
  /** Certificate file for the `verify-*` modes, when the server uses its own authority. */
  sslRootCert?: string;
  /** Profiles saved before the SSL mode reached the driver do not have this. */
  sslModeApplied?: boolean;
  /** Every write asks for confirmation. */
  production?: boolean;
  /** Last port the local proxy used for this connection. */
  proxyPort?: number;
  hasSavedPassword?: boolean;
}

export type NewConnection = Omit<Connection, "id">;

export type StoredConnection = Omit<Connection, "password"> & {
  hasSavedPassword?: boolean;
};
