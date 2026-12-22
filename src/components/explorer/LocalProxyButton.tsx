import { useState } from "react";
import { AlertTriangle, Cable, Eye, EyeOff, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CopyableCode } from "@/components/CopyableCode";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Connection } from "@/domain/connections/types";
import { useConnections } from "@/domain/connections/useConnections";
import { DEFAULT_PROXY_PORT, proxyUrl } from "@/domain/proxy/service";
import { useProxies, useProxyControls } from "@/domain/proxy/useProxies";

export function LocalProxyButton({ connection }: { connection: Connection }) {
  const { t } = useTranslation();
  const { updateConnection } = useConnections();
  const proxies = useProxies();
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);

  const proxy = proxies.find((item) => item.connectionId === connection.id);
  const port = Number(draft ?? connection.proxyPort ?? DEFAULT_PROXY_PORT);
  const validPort = Number.isInteger(port) && port >= 1024 && port <= 65535;
  const { password, start, stop, renew } = useProxyControls(connection, open && !!proxy);
  const error = start.error ?? stop.error ?? renew.error ?? password.error;
  const busy = start.isPending || stop.isPending || renew.isPending;

  const changeOpen = (next: boolean) => {
    setOpen(next);
    setRevealed(false);
    for (const mutation of [start, stop, renew]) mutation.reset();
  };

  const startProxy = async () => {
    try {
      await start.mutateAsync(port);
    } catch {
      return; // Shown from the mutation.
    }
    if (port !== connection.proxyPort) await updateConnection(connection.id, { proxyPort: port });
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={proxy ? "h-8 border-primary/40 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary" : "h-8"}
        onClick={() => changeOpen(true)}
      >
        <Cable size={14} />
        {proxy ? t("proxy.button_running", { port: proxy.port }) : t("proxy.button")}
      </Button>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="gap-0 overflow-hidden rounded-lg p-0 sm:max-w-lg">
          <DialogHeader className="gap-1 border-b border-border px-5 py-4 pr-12">
            <DialogTitle className="text-[15px]">{t("proxy.title")}</DialogTitle>
            <DialogDescription className="text-[12px] leading-5">{t("proxy.description")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-5 py-4">
            {proxy ? (
              <>
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0 text-[12px]">
                    <p className="truncate font-mono text-foreground">127.0.0.1:{proxy.port} → {proxy.target}</p>
                    <p className="mt-0.5 text-muted-foreground">{t("proxy.clients", { count: proxy.clients })}</p>
                  </div>
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => stop.mutate()}>
                    {t("proxy.stop")}
                  </Button>
                </div>
                {password.data && (
                  <div className="space-y-2">
                    <div className="space-y-1.5">
                      <Label>{t("proxy.address")}</Label>
                      <CopyableCode
                        code={proxyUrl(connection, proxy, password.data)}
                        shown={proxyUrl(connection, proxy, revealed ? password.data : "••••••••")}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-[11.5px]" onClick={() => setRevealed((value) => !value)}>
                        {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
                        {revealed ? t("proxy.hide_password") : t("proxy.show_password")}
                      </Button>
                      <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-[11.5px]" disabled={busy} onClick={() => renew.mutate(proxy)}>
                        <RefreshCw size={12} className={renew.isPending ? "animate-spin" : undefined} />
                        {t("proxy.renew_password")}
                      </Button>
                    </div>
                    <p className="text-[12px] leading-5 text-muted-foreground">{t("proxy.password_hint")}</p>
                  </div>
                )}
              </>
            ) : (
              <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (validPort) void startProxy();
                }}
              >
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="proxy-port">{t("proxy.port")}</Label>
                  <Input
                    id="proxy-port"
                    inputMode="numeric"
                    value={draft ?? String(connection.proxyPort ?? DEFAULT_PROXY_PORT)}
                    onChange={(event) => setDraft(event.target.value.replace(/\D/g, ""))}
                    aria-invalid={!validPort}
                  />
                </div>
                <Button type="submit" disabled={!validPort || busy}>{t("proxy.start")}</Button>
              </form>
            )}
            {!proxy && !validPort && <p className="text-[12px] text-destructive">{t("proxy.port_invalid")}</p>}
            {(error || proxy?.lastError) && (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-[12px] leading-5 text-destructive">
                {error ? (error instanceof Error ? error.message : String(error)) : proxy?.lastError}
              </p>
            )}
            {connection.production && (
              <p className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[12px] leading-5 text-destructive">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                {t("proxy.production_warning")}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
