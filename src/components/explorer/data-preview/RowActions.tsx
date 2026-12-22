import { Copy, Edit3, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "@/components/ui/toast";
import { sortRowObject } from "@/domain/database/rows";
import { copyText } from "@/lib/clipboard";
import { IconButton } from "./buttons";

export function RowActions({
  row,
  busy,
  allowDelete,
  onEdit,
  onDelete,
}: {
  row: Record<string, unknown>;
  busy: boolean;
  allowDelete: boolean;
  onEdit: (row: Record<string, unknown>) => void;
  onDelete: (row: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();

  async function handleCopyJson() {
    try {
      await copyText(JSON.stringify(sortRowObject(row), null, 2));
      toast({ title: t("data_preview.json_copied"), variant: "success", compact: true, duration: 1800 });
    } catch {
      toast({ title: t("data_preview.copy_failed"), variant: "error", compact: true, duration: 2500 });
    }
  }

  return (
    <div className="flex items-center gap-1.5 opacity-0 transition-opacity group-hover/row:opacity-100">
      <IconButton title={t("data_preview.edit_row")} disabled={busy} onClick={() => onEdit(row)}>
        <Edit3 size={12} />
      </IconButton>
      <IconButton title={t("data_preview.copy_json")} onClick={() => void handleCopyJson()}>
        <Copy size={12} />
      </IconButton>
      {allowDelete && (
        <IconButton title={t("data_preview.delete_row")} disabled={busy} onClick={() => onDelete(row)}>
          <Trash2 size={12} />
        </IconButton>
      )}
    </div>
  );
}
