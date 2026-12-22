import { useTranslation } from "react-i18next";
import type { IndexInfo } from "@/domain/database/types";

export function IndexesTab({ indexes }: { indexes: IndexInfo[] }) {
  const { t } = useTranslation();

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      {indexes.length ? (
        <table className="w-full text-left text-[12px]">
          <thead className="border-b border-border bg-muted/50">
            <tr className="text-[11.5px] text-muted-foreground">
              <th className="px-3 py-2 font-medium">{t("data_preview.index")}</th>
              <th className="px-3 py-2 font-medium">{t("data_preview.column")}</th>
              <th className="px-3 py-2 font-medium">{t("data_preview.unique")}</th>
              <th className="px-3 py-2 font-medium">{t("data_preview.type")}</th>
            </tr>
          </thead>
          <tbody>
            {indexes.map((index) => (
              <tr key={`${index.name}-${index.columns}`} className="border-t border-border/60 hover:bg-primary/[0.04]">
                <td className="px-3 py-2 font-mono font-semibold">{index.name}</td>
                <td className="px-3 py-2 font-mono text-muted-foreground">{index.columns || "-"}</td>
                <td className="px-3 py-2 text-muted-foreground">{index.unique ? t("data_preview.yes") : t("data_preview.no")}</td>
                <td className="px-3 py-2 text-muted-foreground">{index.type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="py-16 text-center text-[12px] text-muted-foreground">{t("data_preview.no_indexes")}</p>
      )}
    </div>
  );
}
