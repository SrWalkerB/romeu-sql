import { Download, FileJson, FileSpreadsheet, Play, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SqlEditor } from "@/components/ui/SqlEditor";
import type { ExportFormat } from "@/domain/database/types";
import type { AppSettings } from "@/domain/settings/types";
import { cn } from "@/lib/utils";
import { IconButton } from "./buttons";
import { RowsTable } from "./RowsTable";
import type { useSplitPane } from "./useSplitPane";

const noop = () => {};

interface QueryTabProps {
  sql: string;
  rows: Record<string, unknown>[];
  loading: boolean;
  error: string | null;
  completions: string[];
  settings: AppSettings;
  split: ReturnType<typeof useSplitPane>;
  exportState: { exporting: boolean; error: string | null; message: string | null };
  onSqlChange: (value: string) => void;
  onRun: () => void;
  onExport: (format: ExportFormat) => void;
}

export function QueryTab({
  sql,
  rows,
  loading,
  error,
  completions,
  settings,
  split,
  exportState,
  onSqlChange,
  onRun,
  onExport,
}: QueryTabProps) {
  const { t } = useTranslation();

  return (
    <div
      ref={split.containerRef}
      className={cn("grid h-full min-h-0", split.resizing && "select-none")}
      style={{ gridTemplateColumns: `${split.percent}fr 8px ${100 - split.percent}fr` }}
    >
      <div className="flex min-h-0 min-w-0 flex-col rounded-lg border border-border bg-muted/30 p-3">
        <SqlEditor
          value={sql}
          onChange={onSqlChange}
          minHeight="100%"
          className="min-h-0 flex-1"
          completions={completions}
          fontSize={settings.editor.fontSize}
          autocomplete={settings.editor.autocomplete}
        />
        <div className="mt-3 flex justify-end">
          <IconButton title={t("data_preview.run_query")} disabled={loading || !sql.trim()} onClick={() => onRun()}>
            {loading ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
          </IconButton>
        </div>
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        className="group flex cursor-col-resize items-center justify-center"
        onPointerDown={split.startResize}
      >
        <div className="h-16 w-px rounded-full bg-border/50 transition-colors group-hover:bg-primary/70" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-col rounded-lg border border-border bg-muted/30 p-3">
        <div className="mb-2 flex shrink-0 items-center justify-between gap-3">
          <div>
            <div className="text-[12px] font-semibold text-foreground">{t("data_preview.result_preview")}</div>
            {(exportState.error || exportState.message) && (
              <div className={cn("mt-1 text-[11px]", exportState.error ? "text-destructive" : "text-muted-foreground")}>
                {exportState.error || exportState.message}
              </div>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title={t("data_preview.export_result")}
                disabled={exportState.exporting || !rows.length || !settings.security.allowExports}
                className="inline-flex size-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground shadow-xs transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                {exportState.exporting ? <RefreshCw size={13} className="animate-spin" /> : <Download size={13} />}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-36">
              <DropdownMenuItem onClick={() => onExport("csv")}>
                <Download size={13} />
                CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onExport("xls")}>
                <FileSpreadsheet size={13} />
                Excel
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onExport("json")}>
                <FileJson size={13} />
                JSON
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {error ? (
          <p className="text-[12px] text-destructive">{error}</p>
        ) : rows.length ? (
          <div className="min-h-0 min-w-0 flex-1 overflow-auto">
            <RowsTable rows={rows} page={0} pageSize={rows.length} busy={false} settings={settings} readOnly fill onEdit={noop} onDelete={noop} />
          </div>
        ) : (
          <p className="py-10 text-center text-[12px] text-muted-foreground">{t("data_preview.run_select_preview")}</p>
        )}
      </div>
    </div>
  );
}
