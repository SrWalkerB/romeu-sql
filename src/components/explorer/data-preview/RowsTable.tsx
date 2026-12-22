import { useMemo } from "react";
import { sortRowKeys } from "@/domain/database/rows";
import type { AppSettings } from "@/domain/settings/types";
import { cn } from "@/lib/utils";
import { FieldValue } from "./FieldValue";
import { RowActions } from "./RowActions";

export function RowsTable({
  rows,
  page,
  pageSize,
  busy,
  settings,
  readOnly,
  fill,
  onEdit,
  onDelete,
}: {
  rows: Record<string, unknown>[];
  page: number;
  pageSize: number;
  busy: boolean;
  settings: AppSettings;
  readOnly?: boolean;
  fill?: boolean;
  onEdit: (row: Record<string, unknown>) => void;
  onDelete: (row: Record<string, unknown>) => void;
}) {
  const columns = useMemo(() => (rows[0] ? sortRowKeys(rows[0]) : []), [rows]);
  return (
    <div className={cn("h-full w-full max-w-full overflow-auto rounded-lg border border-border bg-background shadow-xs", fill && "min-w-0")}>
      <table className="min-w-max border-separate border-spacing-0 text-left text-[12px]">
        <thead>
          <tr>
            <th className="sticky left-0 top-0 z-30 w-10 min-w-10 bg-muted px-2 py-2 text-[11px] font-medium text-muted-foreground shadow-[inset_-1px_-1px_0_var(--border)]">#</th>
            {columns.map((column) => (
              <th key={column} className="sticky top-0 z-20 min-w-[150px] max-w-[260px] bg-muted px-3 py-2 font-medium text-foreground shadow-[inset_0_-1px_0_var(--border)]">
                {column}
              </th>
            ))}
            {!readOnly && <th className="sticky right-0 top-0 z-30 w-[116px] min-w-[116px] bg-muted px-2 py-2 shadow-[inset_1px_-1px_0_var(--border)]" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="group/row hover:bg-primary/[0.05] [&>td]:border-b [&>td]:border-border/60">
              <td className="sticky left-0 z-10 bg-background px-2 py-1.5 font-mono text-[11px] text-muted-foreground shadow-[inset_-1px_0_0_var(--border)] group-hover/row:bg-[color-mix(in_oklab,var(--primary)_5%,var(--background))]">{page * pageSize + rowIndex + 1}</td>
              {columns.map((column) => (
                <td key={column} className="max-w-[260px] truncate px-3 py-1.5 font-mono">
                  <FieldValue value={row[column]} fieldName={column} settings={settings} />
                </td>
              ))}
              {!readOnly && (
                <td className="sticky right-0 z-10 bg-background px-2 py-1.5 shadow-[inset_1px_0_0_var(--border)] group-hover/row:bg-[color-mix(in_oklab,var(--primary)_5%,var(--background))]">
                  <RowActions row={row} busy={busy} allowDelete={settings.security.allowDeleteRows} onEdit={onEdit} onDelete={onDelete} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
