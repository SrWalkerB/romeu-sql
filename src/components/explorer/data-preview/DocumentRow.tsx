import { useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { sortRowEntries } from "@/domain/database/rows";
import type { ForeignKeyInfo } from "@/domain/database/types";
import type { AppSettings } from "@/domain/settings/types";
import { cn } from "@/lib/utils";
import { IconButton } from "./buttons";
import { FieldValue } from "./FieldValue";
import { RowActions } from "./RowActions";

const CARD_FIELD_LIMIT = 8;

export function DocumentRow({
  row,
  busy,
  settings,
  onEdit,
  onDelete,
  foreignKeys,
  onNavigateForeignKey,
}: {
  row: Record<string, unknown>;
  busy: boolean;
  settings: AppSettings;
  onEdit: (row: Record<string, unknown>) => void;
  onDelete: (row: Record<string, unknown>) => void;
  foreignKeys: ForeignKeyInfo[];
  onNavigateForeignKey: (foreignKey: ForeignKeyInfo, value: unknown) => void;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const entries = sortRowEntries(row);
  const cardLimit = settings.dataView.maxCardFields || CARD_FIELD_LIMIT;
  const hiddenCount = Math.max(0, entries.length - cardLimit);
  const visibleEntries = expanded ? entries : entries.slice(0, cardLimit);

  return (
    <article className="group/row relative overflow-hidden rounded-lg border border-border bg-card shadow-xs transition-colors hover:border-primary/30">
      <div className="absolute left-3 top-3 z-10">
        <IconButton
          title={expanded
            ? t("data_preview.collapse_row")
            : hiddenCount > 0
              ? t("data_preview.show_more_fields", { count: hiddenCount })
              : t("data_preview.expand_row")}
          active={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <ChevronDown size={12} className={cn("transition-transform", expanded ? "rotate-180" : "-rotate-90")} />
        </IconButton>
      </div>
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
        <RowActions row={row} busy={busy} allowDelete={settings.security.allowDeleteRows} onEdit={onEdit} onDelete={onDelete} />
      </div>

      <div className="overflow-auto px-3 py-2 pl-10 font-mono text-[12px] leading-[1.45]">
        <div className="min-w-0 pr-36">
            {visibleEntries.map(([key, value], index) => {
              const foreignKey = foreignKeys.find((item) => item.sourceColumn === key);
              return (
                <div key={key} className={cn("group/field flex min-w-0 gap-1 rounded px-1", expanded && "items-start", index === 2 && "bg-muted/45")}>
                  <span className="shrink-0 font-semibold text-foreground">{key}</span>
                  <span className="shrink-0 text-muted-foreground">:</span>
                  <span className={cn("min-w-0", expanded ? "break-all" : "truncate")}>
                    <FieldValue value={value} fieldName={key} settings={settings} expanded={expanded} />
                  </span>
                  {foreignKey && value != null && (
                    <button
                      type="button"
                      title={t("data_preview.open_related")}
                      aria-label={t("data_preview.open_related")}
                      onClick={() => onNavigateForeignKey(foreignKey, value)}
                      className="ml-1 inline-flex size-5 shrink-0 items-center justify-center rounded text-primary opacity-0 transition-colors hover:bg-primary/10 focus:opacity-100 group-hover/field:opacity-100"
                    >
                      <ExternalLink size={12} />
                    </button>
                  )}
                </div>
              );
            })}
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                className="mt-1 px-1 text-[12px] font-medium text-primary hover:underline"
              >
                {expanded ? t("data_preview.hide_fields", { count: hiddenCount }) : t("data_preview.show_more_fields", { count: hiddenCount })}
              </button>
            )}
        </div>
      </div>
    </article>
  );
}
