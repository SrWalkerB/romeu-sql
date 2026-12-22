import { useEffect, useState } from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { findDestructiveStatement, registerWriteConfirmation, type WriteRequest } from "@/domain/connections/writeGuard";

interface PendingWrite {
  request: WriteRequest;
  confirm: () => void;
  cancel: () => void;
}

export function ProductionWriteDialog() {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<PendingWrite[]>([]);
  const current = queue[0];

  useEffect(
    () =>
      registerWriteConfirmation(
        (request) =>
          new Promise((resolve, reject) => {
            setQueue((pending) => [
              ...pending,
              { request, confirm: resolve, cancel: () => reject(new Error(t("production.canceled"))) },
            ]);
          })
      ),
    [t]
  );

  if (!current) return null;

  const { connection, action, detail } = current.request;
  const danger = action === "sql" ? findDestructiveStatement(detail) : null;
  const finish = (settle: () => void) => {
    settle();
    setQueue((pending) => pending.slice(1));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && finish(current.cancel)}>
      <DialogContent className="gap-0 overflow-hidden rounded-lg p-0 sm:max-w-lg">
        <DialogHeader className="gap-1 border-b border-border px-5 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-[15px]">
            <ShieldAlert size={16} className="shrink-0 text-destructive" />
            {t("production.confirm_title", { name: connection.name })}
          </DialogTitle>
          <DialogDescription className="text-[12px] leading-5">
            {t(`production.action_${action}`, { database: connection.database })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 px-5 py-4">
          {danger && (
            <p role="alert" className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[12px] leading-5 text-destructive">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {t(`production.danger_${danger}`)}
            </p>
          )}
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-[12px] leading-5 text-foreground">
            {detail}
          </pre>
        </div>
        <DialogFooter className="mx-0 mb-0 border-t border-border bg-muted/15 px-5 py-3">
          <Button autoFocus variant="ghost" size="sm" onClick={() => finish(current.cancel)}>
            {t("common.cancel")}
          </Button>
          <Button variant="destructive" size="sm" onClick={() => finish(current.confirm)}>
            {t("production.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
