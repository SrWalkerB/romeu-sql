import { ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

/** `compact` keeps only the icon, for rows without room for the word. */
export function ProductionBadge({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <span
      title={t("production.hint")}
      className="inline-flex shrink-0 items-center gap-1 rounded bg-destructive/10 px-1.5 py-px text-[10.5px] font-semibold text-destructive"
    >
      <ShieldAlert size={10} />
      <span className={compact ? "sr-only" : undefined}>{t("production.badge")}</span>
    </span>
  );
}
