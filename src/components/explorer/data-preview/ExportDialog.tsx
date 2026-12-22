import { useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SqlEditor } from "@/components/ui/SqlEditor";
import type { ExportFormat } from "@/domain/database/types";
import type { AppSettings } from "@/domain/settings/types";
import { IconButton, ToolbarButton } from "./buttons";

export function ExportDialog({
  tableName,
  defaultQuery,
  completions,
  editorSettings,
  defaultFormat,
  exporting,
  error,
  message,
  onClose,
  onExport,
}: {
  tableName: string;
  defaultQuery: string;
  completions: string[];
  editorSettings: AppSettings["editor"];
  defaultFormat: ExportFormat;
  exporting: boolean;
  error: string | null;
  message: string | null;
  onClose: () => void;
  onExport: (query: string, format: ExportFormat) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(defaultQuery);
  const [format, setFormat] = useState<ExportFormat>(defaultFormat);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-6">
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-popover shadow-xl">
        <div className="flex h-12 items-center justify-between px-4">
          <div>
            <h2 className="text-[14px] font-semibold text-foreground">{t("data_preview.export_title", { tableName })}</h2>
            <p className="text-[12px] text-muted-foreground">{t("data_preview.export_desc")}</p>
          </div>
          <IconButton title={t("common.close")} disabled={exporting} onClick={onClose}>
            <X size={14} />
          </IconButton>
        </div>
        <div className="space-y-3 p-4">
          <SqlEditor
            value={query}
            onChange={setQuery}
            placeholder={t("data_preview.export_query_placeholder")}
            minHeight="176px"
            completions={completions}
            fontSize={editorSettings.fontSize}
            autocomplete={editorSettings.autocomplete}
          />
          <label className="flex items-center gap-2 text-[12px] font-medium text-foreground">
            {t("data_preview.format")}
            <select
              value={format}
              onChange={(event) => setFormat(event.target.value as ExportFormat)}
              className="h-8 rounded-md border border-input bg-card px-2 text-[12px] shadow-xs outline-none"
            >
              <option value="csv">CSV</option>
              <option value="xls">Excel</option>
              <option value="json">JSON</option>
            </select>
          </label>
          {error && <p className="text-[12px] text-destructive">{error}</p>}
          {message && <p className="text-[12px] text-primary">{message}</p>}
        </div>
        <div className="flex h-14 items-center justify-end gap-2 px-4">
          <ToolbarButton disabled={exporting} onClick={onClose}>{t("common.cancel")}</ToolbarButton>
          <ToolbarButton primary disabled={exporting} onClick={() => onExport(query, format)}>
            {exporting ? t("data_preview.exporting") : t("data_preview.export")}
          </ToolbarButton>
        </div>
      </div>
    </div>
  );
}
