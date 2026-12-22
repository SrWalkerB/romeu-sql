import { Braces, List, Table2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DataViewMode } from "@/domain/workspace/types";
import { cn } from "@/lib/utils";

export function ViewToggle({ value, onChange }: { value: DataViewMode; onChange: (mode: DataViewMode) => void }) {
  const { t } = useTranslation();
  const items: Array<{ value: DataViewMode; title: string; icon: typeof List }> = [
    { value: "list", title: t("data_preview.document_list"), icon: List },
    { value: "json", title: "JSON", icon: Braces },
    { value: "table", title: t("explorer.table_view"), icon: Table2 },
  ];

  return (
    <div className="inline-flex h-7 items-center rounded-md bg-muted p-0.5">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            type="button"
            title={item.title}
            onClick={() => onChange(item.value)}
            className={cn(
              "flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground",
              value === item.value && "bg-card text-foreground shadow-sm dark:bg-white/10"
            )}
          >
            <Icon size={13} />
          </button>
        );
      })}
    </div>
  );
}
