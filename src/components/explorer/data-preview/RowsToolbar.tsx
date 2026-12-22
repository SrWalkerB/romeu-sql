import { ChevronDown, ChevronLeft, ChevronRight, Download, Plus, RefreshCw, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ColumnInfo } from "@/domain/database/types";
import type { DataViewMode, RowQueryDraft } from "@/domain/workspace/types";
import { cn } from "@/lib/utils";
import { ToolbarButton } from "./buttons";
import { ColumnSuggestInput } from "./ColumnSuggestInput";
import { ViewToggle } from "./ViewToggle";

interface RowsToolbarProps {
  columns: ColumnInfo[];
  whereClause: string;
  whereDraft: string;
  options: RowQueryDraft;
  optionsOpen: boolean;
  filterError: string | null;
  message: string | null;
  busy: boolean;
  loading: boolean;
  refreshing: boolean;
  validatingFilter: boolean;
  canExport: boolean;
  page: number;
  pageSize: number;
  totalRows: number;
  viewMode: DataViewMode;
  onWhereDraftChange: (value: string) => void;
  onFilterErrorClear: () => void;
  onOptionsChange: (value: RowQueryDraft) => void;
  onOptionsToggle: () => void;
  onApply: () => void;
  onReset: () => void;
  onInsert: () => void;
  onExport: () => void;
  onRefresh: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onViewModeChange: (mode: DataViewMode) => void;
}

export function RowsToolbar({
  columns,
  whereClause,
  whereDraft,
  options,
  optionsOpen,
  filterError,
  message,
  busy,
  loading,
  refreshing,
  validatingFilter,
  canExport,
  page,
  pageSize,
  totalRows,
  viewMode,
  onWhereDraftChange,
  onFilterErrorClear,
  onOptionsChange,
  onOptionsToggle,
  onApply,
  onReset,
  onInsert,
  onExport,
  onRefresh,
  onPageChange,
  onPageSizeChange,
  onViewModeChange,
}: RowsToolbarProps) {
  const { t } = useTranslation();
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const startRow = totalRows === 0 ? 0 : page * pageSize + 1;
  const endRow = Math.min(totalRows, (page + 1) * pageSize);
  const hasFilters = !!(whereDraft || whereClause || options.project || options.sort || options.skip || options.limit);

  return (
    <>
      <div className="space-y-2 px-5 py-2">
        <div className="flex min-h-8 items-center gap-3">
          <ColumnSuggestInput
            label="WHERE"
            value={whereDraft}
            columns={columns}
            placeholder={t("data_preview.where_placeholder")}
            icon={<Search size={14} className="mr-2 text-muted-foreground" />}
            className="flex-1"
            listClassName="left-20"
            onChange={(value) => {
              onWhereDraftChange(value);
              onFilterErrorClear();
            }}
            onSubmit={onApply}
            trailing={
              hasFilters && (
                <button
                  type="button"
                  title={t("data_preview.reset")}
                  onClick={onReset}
                  className="ml-2 text-muted-foreground/70 hover:text-foreground"
                >
                  <X size={13} />
                </button>
              )
            }
          />
          <ToolbarButton primary disabled={busy || validatingFilter} onClick={() => onApply()}>
            {refreshing || validatingFilter ? (
              <>
                <RefreshCw size={12} className="animate-spin" />
                {validatingFilter ? t("data_preview.validating_where") : t("data_preview.loading")}
              </>
            ) : (
              t("data_preview.find")
            )}
          </ToolbarButton>
          <ToolbarButton disabled={busy} onClick={() => onOptionsToggle()}>
            {t("data_preview.options")}
            <ChevronDown size={12} className={cn("transition-transform", optionsOpen && "rotate-180")} />
          </ToolbarButton>
        </div>
        {filterError && <p className="rounded-md bg-destructive/10 px-2 py-1.5 text-[12px] text-destructive">{filterError}</p>}
        <ColumnSuggestInput
          label="ORDER BY"
          value={options.sort}
          columns={columns}
          placeholder={t("data_preview.order_placeholder")}
          listClassName="left-24"
          onChange={(sort) => onOptionsChange({ ...options, sort })}
          onSubmit={onApply}
        />
        {message && (
          <pre className="max-h-32 overflow-auto rounded-md bg-muted/25 p-2 font-mono text-[11px] leading-4 text-foreground">{message}</pre>
        )}
        {optionsOpen && (
          <div className="grid gap-3 rounded-md border border-border bg-muted/40 p-3 text-[12px] md:grid-cols-2 xl:grid-cols-3">
            <label className="space-y-1">
              <span className="font-medium text-foreground">{t("data_preview.project")}</span>
              <input
                value={options.project}
                onChange={(event) => onOptionsChange({ ...options, project: event.target.value })}
                placeholder={t("data_preview.project_placeholder")}
                className="h-8 w-full rounded border border-input bg-card px-2 font-mono outline-none focus:border-ring"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-foreground">{t("data_preview.skip")}</span>
              <input
                value={options.skip}
                onChange={(event) =>
                  onOptionsChange({
                    ...options,
                    skip: event.target.value.replace(/\D/g, ""),
                  })
                }
                placeholder="0"
                className="h-8 w-full rounded border border-input bg-card px-2 font-mono outline-none focus:border-ring"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-foreground">{t("data_preview.limit")}</span>
              <input
                value={options.limit}
                onChange={(event) =>
                  onOptionsChange({
                    ...options,
                    limit: event.target.value.replace(/\D/g, ""),
                  })
                }
                placeholder="0"
                className="h-8 w-full rounded border border-input bg-card px-2 font-mono outline-none focus:border-ring"
              />
            </label>
          </div>
        )}
      </div>

      <div className="flex h-11 items-center justify-between px-5">
        <div className="flex items-center gap-2">
          <ToolbarButton primary disabled={busy} onClick={onInsert}>
            <Plus size={13} />
            {t("data_preview.add_row")}
            <ChevronDown size={12} />
          </ToolbarButton>
          <ToolbarButton onClick={onExport} disabled={!canExport}>
            <Download size={13} />
            {t("data_preview.export")}
          </ToolbarButton>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="h-7 rounded-md border border-input bg-card px-2 text-[12px] shadow-xs outline-none"
          >
            {[10, 25, 50, 100, 250].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <span className="min-w-[104px] text-right text-[12px] text-foreground">
            {t("data_preview.page_range", {
              start: startRow,
              end: endRow,
              total: totalRows,
            })}
          </span>
          <button type="button" onClick={onRefresh} disabled={refreshing} className="text-muted-foreground disabled:opacity-40">
            <RefreshCw size={14} className={cn(refreshing && "animate-spin")} />
          </button>
          <button
            type="button"
            disabled={page === 0 || loading}
            onClick={() => onPageChange(page - 1)}
            className="text-muted-foreground disabled:opacity-35"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            disabled={page >= totalPages - 1 || loading}
            onClick={() => onPageChange(page + 1)}
            className="text-muted-foreground disabled:opacity-35"
          >
            <ChevronRight size={16} />
          </button>
          <ViewToggle value={viewMode} onChange={onViewModeChange} />
        </div>
      </div>
    </>
  );
}
