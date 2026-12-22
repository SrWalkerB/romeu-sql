import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

/** `shown` replaces what is on screen when `code` holds a secret; copying still gives the real one. */
export function CopyableCode({ code, shown = code, className }: { code: string; shown?: string; className?: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await copyText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch (error) {
      toast({ title: t("common.error"), description: error instanceof Error ? error.message : String(error), variant: "error" });
    }
  };

  return (
    <div className={cn("flex items-start gap-2 rounded-md border border-border bg-muted/40 py-1.5 pl-3 pr-1.5", className)}>
      <pre className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] py-1 font-mono text-[11.5px] leading-5 text-foreground">{shown}</pre>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="shrink-0 text-muted-foreground"
        onClick={() => void copy()}
        aria-label={t("common.copy")}
        title={t("common.copy")}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </Button>
    </div>
  );
}
