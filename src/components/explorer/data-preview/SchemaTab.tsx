import { useState } from "react";
import { Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ColumnInfo, IndexInfo } from "@/domain/database/types";
import { copyText } from "@/lib/clipboard";
import { ToolbarButton } from "./buttons";

export function SchemaTab({ tableName, columns, indexes }: { tableName: string; columns: ColumnInfo[]; indexes: IndexInfo[] }) {
  const { t } = useTranslation();
  const [schemaMessage, setSchemaMessage] = useState<string | null>(null);

  async function copySchemaJson() {
    const schema = {
      table: tableName,
      columns: columns.map((column) => ({
        name: column.name,
        type: column.type,
        nullable: column.nullable,
        defaultValue: column.defaultValue,
        primaryKey: column.isPrimaryKey,
        enumValues: column.enumValues ?? [],
      })),
      indexes: indexes.map((index) => ({
        name: index.name,
        columns: index.columns,
        unique: index.unique,
        type: index.type,
      })),
    };
    await copyText(JSON.stringify(schema, null, 2));
    setSchemaMessage(t("data_preview.schema_copied"));
    window.setTimeout(() => setSchemaMessage(null), 1800);
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center justify-end gap-2 border-b border-border px-2 py-1.5">
        {schemaMessage && <span className="text-[11px] text-muted-foreground">{schemaMessage}</span>}
        <ToolbarButton onClick={() => void copySchemaJson()}>
          <Copy size={13} />
          {t("data_preview.copy_schema")}
        </ToolbarButton>
      </div>
      <table className="w-full text-left text-[12px]">
        <thead className="border-b border-border bg-muted/50">
          <tr className="text-[11.5px] text-muted-foreground">
            <th className="px-3 py-2 font-medium">{t("data_preview.column")}</th>
            <th className="px-3 py-2 font-medium">{t("data_preview.type")}</th>
            <th className="px-3 py-2 font-medium">{t("data_preview.nullable")}</th>
            <th className="px-3 py-2 font-medium">{t("data_preview.default")}</th>
            <th className="px-3 py-2 font-medium">{t("data_preview.key")}</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column.name} className="border-t border-border/60 hover:bg-primary/[0.04]">
              <td className="px-3 py-2 font-mono font-semibold text-foreground">{column.name}</td>
              <td className="px-3 py-2 font-mono text-muted-foreground">{column.type}</td>
              <td className="px-3 py-2 text-muted-foreground">{column.nullable ? t("data_preview.yes") : t("data_preview.no")}</td>
              <td className="px-3 py-2 font-mono text-muted-foreground">{column.defaultValue == null ? "-" : String(column.defaultValue)}</td>
              <td className="px-3 py-2 text-muted-foreground">{column.isPrimaryKey ? t("data_preview.primary") : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
