import { RefreshCw, Trash2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DeleteCascadeImpact } from "@/domain/database/types";
import { serializeValue } from "@/lib/exportFormats";
import { IconButton, ToolbarButton } from "./buttons";

export function DeleteRowDialog({
  row,
  busy,
  error,
  cascadeImpacts,
  loadingCascadeImpacts,
  onCancel,
  onConfirm,
}: {
  row: Record<string, unknown>;
  busy: boolean;
  error: string | null;
  cascadeImpacts: DeleteCascadeImpact[];
  loadingCascadeImpacts: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const identity = ["id", "_id", "uuid", "name", "email"].find((key) =>
    Object.prototype.hasOwnProperty.call(row, key),
  );
  const identityValue = identity ? `${identity}: ${serializeValue(row[identity])}` : serializeValue(Object.values(row)[0]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-6">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-border bg-popover shadow-xl">
        <div className="flex items-start justify-between gap-4 px-5 py-4">
          <div className="flex gap-3">
            <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-destructive/10 text-destructive">
              <Trash2 size={17} />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-foreground">{t("data_preview.confirm_delete")}</h2>
              <p className="mt-1 text-[12px] leading-5 text-muted-foreground">{t("data_preview.confirm_delete_desc")}</p>
            </div>
          </div>
          <IconButton title={t("common.close")} disabled={busy} onClick={onCancel}>
            <X size={14} />
          </IconButton>
        </div>
        <div className="mx-5 rounded-md bg-muted/25 px-3 py-2 font-mono text-[12px] text-muted-foreground">
          {identityValue}
        </div>
        <div className="mx-5 mt-3 rounded-md bg-muted/20 px-3 py-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] font-semibold text-foreground">{t("data_preview.cascade_impact")}</p>
            {loadingCascadeImpacts && <RefreshCw size={12} className="animate-spin text-muted-foreground" />}
          </div>
          {loadingCascadeImpacts ? (
            <p className="mt-1 text-[12px] text-muted-foreground">{t("data_preview.cascade_loading")}</p>
          ) : cascadeImpacts.length ? (
            <div className="mt-2 max-h-32 space-y-1 overflow-auto pr-1 custom-scrollbar">
              {cascadeImpacts.map((impact) => (
                <div key={impact.constraintName} className="rounded bg-background/70 px-2 py-1.5 text-[12px]">
                  <div className="font-mono font-semibold text-foreground">{impact.sourceTable}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    {impact.sourceColumns} {"->"} {impact.targetTable}.{impact.targetColumns}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[12px] text-muted-foreground">{t("data_preview.cascade_none")}</p>
          )}
        </div>
        {error && (
          <div className="mx-5 mt-3 max-h-28 overflow-auto rounded-md bg-destructive/10 px-3 py-2 font-mono text-[12px] leading-5 text-destructive custom-scrollbar">
            {error}
          </div>
        )}
        <div className="flex h-14 items-center justify-end gap-2 px-5">
          <ToolbarButton disabled={busy} onClick={onCancel}>{t("common.cancel")}</ToolbarButton>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-destructive px-3 text-[12px] font-medium text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <RefreshCw size={12} className="animate-spin" /> : <Trash2 size={12} />}
            {t("common.delete")}
          </button>
        </div>
      </div>
    </div>
  );
}
