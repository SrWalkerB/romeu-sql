import type { Connection } from "./types";

export type WriteAction = "sql" | "insert" | "update" | "delete" | "create_database";

export interface WriteRequest {
  connection: Connection;
  action: WriteAction;
  /** What will run or change, exactly as the user should review it. */
  detail: string;
}

/** Resolves when the user confirms and rejects when they cancel. */
type ConfirmWrite = (request: WriteRequest) => Promise<void>;

let confirmHandler: ConfirmWrite | null = null;

export function registerWriteConfirmation(handler: ConfirmWrite) {
  confirmHandler = handler;
  return () => {
    if (confirmHandler === handler) confirmHandler = null;
  };
}

/** Asks before each write on a production connection. The Rust side refuses unconfirmed ones. */
export async function authorizeWrite(request: WriteRequest): Promise<Connection & { writeConfirmed?: boolean }> {
  if (!request.connection.production) return request.connection;
  if (!confirmHandler) throw new Error("This production write could not be confirmed.");
  await confirmHandler(request);
  return { ...request.connection, writeConfirmed: true };
}

export type DestructiveStatement = "drop" | "truncate" | "delete_all" | "update_all";

const LITERALS_AND_COMMENTS = /'(?:[^']|'')*'|"(?:[^"]|"")*"|\$(\w*)\$[\s\S]*?\$\1\$|--[^\n]*|\/\*[\s\S]*?\*\//g;

/** Finds the statement most likely to be a mistake, so the confirmation can call it out. */
export function findDestructiveStatement(sql: string): DestructiveStatement | null {
  const statements = sql.replace(LITERALS_AND_COMMENTS, " x ").toLowerCase().split(";");
  for (const statement of statements) {
    if (/^\s*drop\b/.test(statement) || /^\s*alter\b[\s\S]*\bdrop\b/.test(statement)) return "drop";
    if (/^\s*truncate\b/.test(statement)) return "truncate";
    if (/\bwhere\b/.test(statement)) continue;
    if (/\bdelete\s+from\b/.test(statement)) return "delete_all";
    if (/^\s*(?:with\b[\s\S]*)?\bupdate\b[\s\S]*\bset\b/.test(statement)) return "update_all";
  }
  return null;
}
