import { afterEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "./types";
import { authorizeWrite, findDestructiveStatement, registerWriteConfirmation } from "./writeGuard";

const connection: Connection = {
  id: "c", name: "c", type: "postgres", host: "h", port: "5432", database: "d", username: "u",
};
const request = (production: boolean) => ({
  connection: { ...connection, production },
  action: "sql" as const,
  detail: "DELETE FROM t",
});

describe("authorizeWrite", () => {
  let unregister = () => {};
  afterEach(() => unregister());

  it("does not interrupt writes outside production", async () => {
    const confirm = vi.fn();
    unregister = registerWriteConfirmation(confirm);
    expect(await authorizeWrite(request(false))).not.toHaveProperty("writeConfirmed");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("marks only the confirmed call and never the connection itself", async () => {
    unregister = registerWriteConfirmation(async () => {});
    const write = request(true);
    expect(await authorizeWrite(write)).toMatchObject({ writeConfirmed: true });
    expect(write.connection).not.toHaveProperty("writeConfirmed");
  });

  it("stops when the user cancels or nobody can ask", async () => {
    unregister = registerWriteConfirmation(async () => {
      throw new Error("canceled");
    });
    await expect(authorizeWrite(request(true))).rejects.toThrow("canceled");
    unregister();
    await expect(authorizeWrite(request(true))).rejects.toThrow();
  });
});

describe("findDestructiveStatement", () => {
  it.each([
    ["DELETE FROM users", "delete_all"],
    ["select 1; update users set name = 'where'", "update_all"],
    ["DELETE FROM users -- where id = 1", "delete_all"],
    ["DROP TABLE users", "drop"],
    ["ALTER TABLE users DROP COLUMN name", "drop"],
    ["truncate users", "truncate"],
    ["DELETE FROM users WHERE id = 1", null],
    ["UPDATE users SET name = 'x' WHERE id = 1", null],
    ["INSERT INTO log VALUES ('drop table x; delete from y')", null],
    ["CREATE TABLE updates (id int)", null],
  ])("reads %s", (sql, expected) => {
    expect(findDestructiveStatement(sql)).toBe(expected);
  });
});
