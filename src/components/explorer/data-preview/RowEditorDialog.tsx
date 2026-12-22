import { useState } from "react";
import { AlertCircle, Edit3 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { RowDataEditor } from "@/components/explorer/RowDataEditor";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ColumnInfo } from "@/domain/database/types";

export function RowEditorDialog({
  row,
  columns,
  saving,
  onClose,
  onSave,
}: {
  row: Record<string, unknown>;
  columns: ColumnInfo[];
  saving: boolean;
  onClose: () => void;
  onSave: (next: Record<string, unknown>) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);

  async function handleSave(next: Record<string, unknown>) {
    try {
      setError(null);
      await onSave(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent
        showCloseButton={!saving}
        className="flex max-h-[86vh] w-full max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
      >
        <DialogHeader className="shrink-0 gap-1 border-b border-border px-5 py-3.5 pr-12">
          <DialogTitle className="flex items-center gap-2">
            <Edit3 size={14} className="text-primary" />
            {t("data_preview.edit_row")}
          </DialogTitle>
          <DialogDescription className="text-[12px]">{t("data_preview.update_typed_fields")}</DialogDescription>
        </DialogHeader>
        <RowDataEditor
          key={JSON.stringify(row)}
          mode="edit"
          columns={columns.length ? columns : Object.keys(row).map((name) => ({
            name,
            type: typeof row[name],
            nullable: true,
            defaultValue: null,
            isPrimaryKey: name === "id" || name === "_id",
          }))}
          initialValue={row}
          disabled={saving}
          cancelLabel={t("common.cancel")}
          onCancel={onClose}
          submitLabel={saving ? t("data_preview.saving") : t("common.save")}
          onSubmit={handleSave}
        />
        {error && (
          <p className="flex shrink-0 items-start gap-2 border-t border-destructive/20 bg-destructive/[0.06] px-5 py-2.5 text-[12px] text-destructive">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span className="whitespace-pre-wrap break-words">{error}</span>
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
