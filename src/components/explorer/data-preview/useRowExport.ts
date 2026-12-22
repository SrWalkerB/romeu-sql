import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "@/components/ui/toast";
import type { ExportFormat } from "@/domain/database/types";
import { pickSaveFile, saveTextFile } from "@/lib/exportFile";
import { toCsv, toExcelHtml } from "@/lib/exportFormats";

interface RowExportOptions {
  tableName: string;
  allowed: boolean;
  onExportQuery: (query: string, path: string, format: ExportFormat) => Promise<{ rows: number }>;
  onStatusChange: (status: string | null) => void;
}

export function useRowExport({ tableName, allowed, onExportQuery, onStatusChange }: RowExportOptions) {
  const { t } = useTranslation();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  /** `write` returns how many rows it saved, or null when the user canceled. */
  async function run(format: ExportFormat, write: () => Promise<number | null>) {
    if (!allowed) {
      setError(t("settings.security.exports_disabled"));
      return;
    }
    setExporting(true);
    setError(null);
    setMessage(null);
    onStatusChange(t("data_preview.exporting_data"));
    try {
      const count = await write();
      if (count === null) {
        setMessage(t("data_preview.export_canceled"));
        return;
      }
      const done = t("data_preview.exported_rows", { count, format: format === "xls" ? "EXCEL" : format.toUpperCase() });
      setMessage(done);
      toast({ title: t("toast.export_done"), description: done, variant: "success" });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setError(reason);
      toast({ title: t("toast.export_failed"), description: reason, variant: "error" });
    } finally {
      setExporting(false);
      onStatusChange(null);
    }
  }

  const exportQuery = (query: string, format: ExportFormat, suffix = "export") =>
    run(format, async () => {
      const path = await pickSaveFile({ defaultPath: `${tableName}-${suffix}.${format}`, format });
      if (!path) return null;
      return (await onExportQuery(query, path, format)).rows;
    });

  const exportRows = (rows: Record<string, unknown>[], format: ExportFormat) =>
    run(format, async () => {
      const contents = format === "json" ? JSON.stringify(rows, null, 2) : format === "xls" ? toExcelHtml(rows) : toCsv(rows);
      const saved = await saveTextFile({ defaultPath: `${tableName}-export.${format}`, contents, format });
      return saved ? rows.length : null;
    });

  return { exporting, error, message, exportQuery, exportRows };
}
