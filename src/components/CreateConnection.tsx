import { useForm, Controller, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import * as z from "zod";
import { cn } from "@/lib/utils";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  Database,
  User,
  Lock,
  RefreshCw,
  Globe,
  FolderOpen,
  Check,
  AlertCircle,
  Copy
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { testConnection as testDatabaseConnection } from "@/domain/database/service";
import { getConnectionString, hydrateConnectionSecrets } from "@/domain/connections/repository";

const SSL_MODES = ["disable", "prefer", "require", "verify-ca", "verify-full"] as const;

const connectionSchema = z.object({
  // General Tab
  name: z.string().trim().optional().default(""),
  group: z.string().optional(),
  comment: z.string().optional(),
  
  // Connection Tab
  connectionUrl: z.string().optional(),
  type: z.enum(["postgres"], {
    error: "modal.validation.postgres_only",
  }),
  host: z.string().min(1, "modal.validation.host_required"),
  port: z.string().regex(/^\d+$/, "modal.validation.port_number"),
  username: z.string().min(1, "modal.validation.username_required"),
  password: z.string().min(1, "modal.validation.password_required"),
  database: z.string().min(1, "modal.validation.database_required"),
  savePassword: z.boolean(),
  role: z.string().optional(),
  sslMode: z.enum(SSL_MODES),
  sslRootCert: z.string().optional(),
  production: z.boolean(),
});

/**
 * Infer form values from the zod schema.
 * Using a partial or mapping specifically if needed, but infer is usually correct.
 */
type ConnectionFormInput = z.input<typeof connectionSchema>;
type ConnectionFormValues = z.output<typeof connectionSchema>;

import { useConnections, type Connection } from "../lib/useConnections";

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string") return error;

  try {
    return JSON.stringify(error);
  } catch {
    return fallback;
  }
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  connectionToEdit?: Connection | null;
}

export function CreateConnectionModal({ isOpen, onClose, connectionToEdit }: Props) {
  const { t } = useTranslation();
  const { addConnection, updateConnection } = useConnections();
  const [activeTab, setActiveTab] = useState("general");
  const [saveError, setSaveError] = useState<string | null>(null);
  const errorText = (message?: string) => (message ? t(message) : null);
  
  const { register, handleSubmit, control, watch, setValue, reset, formState: { isSubmitting, errors } } = useForm<ConnectionFormInput, unknown, ConnectionFormValues>({
    resolver: zodResolver(connectionSchema),
    defaultValues: { 
      type: "postgres", 
      host: "localhost", 
      port: "5432",
      savePassword: true,
      sslMode: "prefer",
      production: false,
    }
  });

  useEffect(() => {
    let cancelled = false;

    async function resetEditForm(connection: Connection) {
      const hydratedConnection = await hydrateConnectionSecrets(connection);
      if (cancelled) return;

      reset({
        name: hydratedConnection.name,
        type: "postgres",
        host: hydratedConnection.host,
        port: hydratedConnection.port,
        database: hydratedConnection.database,
        username: hydratedConnection.username,
        password: hydratedConnection.password || "",
        group: hydratedConnection.group || "Default",
        savePassword: hydratedConnection.savePassword !== false,
        sslMode: SSL_MODES.find((mode) => mode === hydratedConnection.sslMode) ?? "prefer",
        sslRootCert: hydratedConnection.sslRootCert || "",
        production: hydratedConnection.production ?? false,
        connectionUrl: "",
      });
      setActiveTab("connection");
    }

    if (connectionToEdit && isOpen) {
      void resetEditForm(connectionToEdit);
    } else if (isOpen) {
      reset({
        name: "",
        type: "postgres",
        host: "localhost",
        port: "5432",
        database: "",
        username: "",
        password: "",
        savePassword: true,
        sslMode: "prefer",
        sslRootCert: "",
        production: false,
        connectionUrl: "",
      });
      setActiveTab("connection");
    }
    setSaveError(null);

    return () => {
      cancelled = true;
    };
  }, [connectionToEdit, reset, isOpen]);

  const sslMode = watch("sslMode");
  const connectionUrl = watch("connectionUrl");

  // Magic URL Parser
  useEffect(() => {
    if (!connectionUrl) return;

    try {
      const url = new URL(connectionUrl);
      
      // Map protocol to type
      const protocol = url.protocol.replace(':', '');
      if (['postgres', 'postgresql'].includes(protocol)) setValue('type', 'postgres');
      else if (['mysql', 'mariadb', 'sqlite', 'sqlserver', 'mssql'].includes(protocol)) {
        setSaveError(t("modal.connection.postgres_only"));
      }

      if (url.hostname) setValue('host', url.hostname);
      if (url.port) setValue('port', url.port);
      if (url.username) setValue('username', decodeURIComponent(url.username));
      if (url.password) setValue('password', decodeURIComponent(url.password));
      
      // Handle database name (path)
      const dbName = url.pathname.replace('/', '');
      if (dbName) setValue('database', dbName);

      const urlSslMode = SSL_MODES.find((mode) => mode === url.searchParams.get("sslmode"));
      if (urlSslMode) setValue("sslMode", urlSslMode);

    } catch (e) {
      // Not a valid URL yet, skip
    }
  }, [connectionUrl, setValue]);

  const [copied, setCopied] = useState(false);

  const handleCopyConnectionString = () => {
    const data = watch();
    const connectionString = getConnectionString({ ...data, port: data.port || "5432", name: "", id: "" });

    void navigator.clipboard.writeText(connectionString).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const [testingStatus, setTestingStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [testError, setTestError] = useState<string | null>(null);

  const testConnection = async () => {
    const data = watch();
    const connectionName = data.name || `${data.database || "database"}@${data.host || "host"}`;
    setTestingStatus('testing');
    setTestError(null);

    try {
      await testDatabaseConnection({ ...data, name: connectionName, id: connectionToEdit?.id || "test" });
      setTestingStatus('success');
      setTimeout(() => setTestingStatus('idle'), 3000);
    } catch (err: any) {
      console.error("Connection test failed:", err);
      setTestingStatus('error');
      setTestError(err.message || t("modal.connection.failed_connect"));
      setTimeout(() => setTestingStatus('idle'), 5000);
    }
  };

  const chooseRootCert = async () => {
    const path = await open({ filters: [{ name: "PEM", extensions: ["pem", "crt", "cer"] }] });
    if (path) setValue("sslRootCert", path);
  };

  const onInvalid = (formErrors: FieldErrors<ConnectionFormInput>) => {
    const connectionFields: Array<keyof ConnectionFormInput> = [
      "type",
      "host",
      "port",
      "username",
      "password",
      "database",
      "sslMode",
    ];
    setActiveTab(connectionFields.some((field) => formErrors[field]) ? "connection" : "general");
    setSaveError(t("modal.connection.review_fields"));
  };

  const onSubmit = async (data: ConnectionFormValues) => {
    const connectionName = data.name || `${data.database}@${data.host}`;
    const { connectionUrl: _url, ...profile } = data;
    const payload = {
      ...profile,
      name: connectionName,
    };

    try {
      setSaveError(null);
      if (connectionToEdit) {
        await updateConnection(connectionToEdit.id, payload);
      } else {
        await addConnection(payload);
      }
      setTestingStatus("idle");
      onClose();
    } catch (error) {
      console.error("Failed to save connection:", error);
      setSaveError(getErrorMessage(error, t("modal.connection.failed_save")));
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="gap-0 overflow-hidden rounded-lg border-border/60 bg-background p-0 text-foreground shadow-2xl sm:max-w-[720px]">
        <DialogHeader className="border-b border-border/50 px-6 py-5">
          <div className="flex items-center gap-4">
            <div className="flex size-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Database className="size-5" />
            </div>
            <div className="grid gap-0.5">
              <DialogTitle className="text-lg font-semibold tracking-tight">
                {connectionToEdit ? t("modal.connection.edit_connection") : t('modal.new_connection')}
              </DialogTitle>
              <DialogDescription className="text-[12px] text-muted-foreground">{t('modal.init_node')}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit, onInvalid)}>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="px-6 py-4">
              <TabsList className="grid w-full grid-cols-2 border-border/50 bg-muted/35">
                <TabsTrigger value="general">
                  {t('modal.tabs.general')}
                </TabsTrigger>
                <TabsTrigger value="connection">
                  {t('modal.tabs.connection')}
                </TabsTrigger>
              </TabsList>
            </div>

            <ScrollArea className="h-[480px]">
              <div className="p-6 pb-10">
                <TabsContent value="general" className="space-y-6 mt-0">
                  <div className="grid gap-4">
                    <div className="space-y-2">
                      <Label className={cn(errors.name && "text-destructive")}>
                        {t('modal.general.name')}
                      </Label>
                      <Input 
                        {...register("name")} 
                        placeholder={t("modal.placeholders.name")}
                        className={cn(errors.name && "border-red-500/50 focus-visible:ring-red-500/20")}
                      />
                      {errors.name && <p className="text-[11px] font-medium text-destructive">{errorText(errors.name.message)}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>{t('modal.general.group')}</Label>
                      <Input {...register("group")} placeholder={t("modal.placeholders.group")} />
                    </div>
                    <div className="space-y-2">
                      <Label>{t('modal.general.comment')}</Label>
                      <Textarea {...register("comment")} placeholder={t("modal.placeholders.comment")} className="min-h-[140px] bg-muted/20 border-border/10 focus-visible:ring-1" />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="connection" className="space-y-6 mt-0">
                  <div className="grid gap-5">
                    {/* Magic URL Field */}
                    <div className="space-y-2 rounded-md bg-primary/5 p-4">
                      <div className="flex items-center gap-2 mb-1">
                        <RefreshCw size={14} className="text-primary opacity-60" />
                        <Label className="text-primary">{t('modal.connection.magic_url')}</Label>
                      </div>
                      <Input 
                        {...register("connectionUrl")} 
                        placeholder="postgresql://user:password@localhost:5432/database" 
                        className="border-primary/20 bg-background/80 focus-visible:ring-primary/20"
                      />
                      <p className="text-[12px] text-muted-foreground">{t("modal.connection.url_hint")}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>{t('modal.engine')}</Label>
                        <Controller
                          name="type"
                          control={control}
                          render={({ field }) => (
                            <Select onValueChange={field.onChange} value={field.value}>
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="postgres">PostgreSQL</SelectItem>
                                <SelectItem value="mysql" disabled>{t("modal.connection.mysql_soon")}</SelectItem>
                                <SelectItem value="sqlite" disabled>{t("modal.connection.sqlite_soon")}</SelectItem>
                                <SelectItem value="sqlserver" disabled>{t("modal.connection.sqlserver_soon")}</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>{t('modal.connection.ssl_mode')}</Label>
                        <Controller
                          name="sslMode"
                          control={control}
                          render={({ field }) => (
                            <Select onValueChange={field.onChange} value={field.value}>
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="disable">{t("modal.ssl_modes.disable")}</SelectItem>
                                <SelectItem value="prefer">{t("modal.ssl_modes.prefer")}</SelectItem>
                                <SelectItem value="require">{t("modal.ssl_modes.require")}</SelectItem>
                                <SelectItem value="verify-ca">{t("modal.ssl_modes.verify_ca")}</SelectItem>
                                <SelectItem value="verify-full">{t("modal.ssl_modes.verify_full")}</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-4">
                      <div className="col-span-10 space-y-2">
                        <Label className={cn(errors.host && "text-destructive")}>
                          {t('modal.connection.host')}
                        </Label>
                        <div className="relative group">
                          <Globe className={cn("absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground/40 group-focus-within:text-primary transition-colors", errors.host && "text-red-500") } />
                          <Input 
                            {...register("host")} 
                            className={cn("pl-9", errors.host && "border-red-500/50 focus-visible:ring-red-500/20")} 
                          />
                        </div>
                        {errors.host && <p className="text-[12px] font-medium text-destructive">{errorText(errors.host.message)}</p>}
                      </div>
                      <div className="col-span-2 space-y-2">
                        <Label className={cn(errors.port && "text-destructive")}>
                          {t('modal.connection.port')}
                        </Label>
                        <Input 
                          {...register("port")} 
                          className={cn("text-center font-bold", errors.port && "border-red-500/50 focus-visible:ring-red-500/20")} 
                        />
                        {errors.port && <p className="text-[12px] font-medium text-destructive">{errorText(errors.port.message)}</p>}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className={cn(errors.database && "text-destructive")}>
                        {t('modal.connection.database')}
                      </Label>
                      <div className="relative group">
                        <Database className={cn("absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground/40 group-focus-within:text-primary transition-colors", errors.database && "text-red-500")} />
                        <Input 
                          {...register("database")} 
                          className={cn("pl-9", errors.database && "border-red-500/50 focus-visible:ring-red-500/20")} 
                        />
                      </div>
                      {errors.database && <p className="text-[12px] font-medium text-destructive">{errorText(errors.database.message)}</p>}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className={cn(errors.username && "text-destructive")}>
                          {t('modal.connection.user')}
                        </Label>
                        <div className="relative group">
                          <User className={cn("absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground/40 group-focus-within:text-primary transition-colors", errors.username && "text-red-500")} />
                          <Input 
                            {...register("username")} 
                            className={cn("pl-9", errors.username && "border-red-500/50 focus-visible:ring-red-500/20")} 
                          />
                        </div>
                        {errors.username && <p className="text-[12px] font-medium text-destructive">{errorText(errors.username.message)}</p>}
                      </div>
                      <div className="space-y-2">
                        <Label className={cn(errors.password && "text-destructive")}>
                          {t('modal.connection.password')}
                        </Label>
                        <div className="relative group">
                          <Lock className={cn("absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground/40 group-focus-within:text-primary transition-colors", errors.password && "text-red-500")} />
                          <Input 
                            {...register("password")} 
                            type="password" 
                            className={cn("pl-9", errors.password && "border-red-500/50 focus-visible:ring-red-500/20")} 
                          />
                        </div>
                        {errors.password && <p className="text-[12px] font-medium text-destructive">{errorText(errors.password.message)}</p>}
                      </div>
                    </div>

                    {sslMode.startsWith("verify") && (
                      <div className="space-y-2">
                        <Label htmlFor="sslRootCert">{t("modal.connection.ssl_root_cert")}</Label>
                        <div className="flex gap-2">
                          <Input id="sslRootCert" {...register("sslRootCert")} placeholder={t("modal.connection.ssl_root_cert_placeholder")} className="flex-1" />
                          <Button type="button" variant="outline" className="h-9 px-3 text-[12px]" onClick={() => void chooseRootCert()}>
                            <FolderOpen size={14} />
                            {t("common.browse")}
                          </Button>
                        </div>
                        <p className="text-[12px] text-muted-foreground">{t("modal.connection.ssl_root_cert_hint")}</p>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-4 rounded-md border border-border px-4 py-3">
                      <div className="space-y-0.5">
                        <Label htmlFor="production" className="cursor-pointer text-foreground">{t("production.setting")}</Label>
                        <p className="text-[12px] text-muted-foreground">{t("production.setting_desc")}</p>
                      </div>
                      <Controller
                        name="production"
                        control={control}
                        render={({ field }) => (
                          <Switch id="production" checked={field.value} onCheckedChange={field.onChange} />
                        )}
                      />
                    </div>

                    <div className="flex items-center space-x-3 pt-2">
                      <Controller
                        name="savePassword"
                        control={control}
                        render={({ field }) => (
                          <Checkbox 
                            id="savePass" 
                            checked={field.value} 
                            onCheckedChange={field.onChange}
                          />
                        )}
                      />
                      <Label htmlFor="savePass" className="cursor-pointer text-foreground">{t('modal.connection.save_password')}</Label>
                    </div>
                  </div>
                </TabsContent>
              </div>
            </ScrollArea>

            <DialogFooter className="flex w-full items-center justify-between border-t border-border/50 bg-muted/15 px-6 py-4">
              <div className="flex items-center gap-3">
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={testConnection}
                  disabled={testingStatus === 'testing' || isSubmitting}
                  className={cn(
                    "h-10 rounded-md px-4 text-[12px] font-medium transition-all",
                    testingStatus === 'success' && "border-primary/50 text-primary bg-primary/5",
                    testingStatus === 'error' && "border-red-500/50 text-red-500 bg-red-500/5"
                  )}
                >
                  {testingStatus === 'testing' ? (
                    <RefreshCw className="mr-2 size-3 animate-spin" />
                  ) : testingStatus === 'success' ? (
                    <Check className="mr-2 size-3" />
                  ) : testingStatus === 'error' ? (
                    <AlertCircle className="mr-2 size-3" />
                  ) : null}
                  {testingStatus === 'success' ? t('common.success') : testingStatus === 'error' ? t('common.error') : t('modal.test_connection')}
                </Button>
                <Button 
                  type="button" 
                  variant="outline" 
                  onClick={handleCopyConnectionString}
                  className={cn(
                    "h-10 rounded-md px-4 text-[12px] font-medium transition-all",
                    copied && "border-primary/50 text-primary bg-primary/5"
                  )}
                >
                  {copied ? (
                    <Check className="mr-2 size-3 text-green-600" />
                  ) : (
                    <Copy className="mr-2 size-3" />
                  )}
                  {t("modal.connection.copy_string")}
                </Button>
                {testError && (
                  <p className="text-[12px] font-medium text-destructive animate-in fade-in slide-in-from-left-2">
                    {testError}
                  </p>
                )}
                {saveError && !testError && (
                  <p className="text-[12px] font-medium text-destructive animate-in fade-in slide-in-from-left-2">
                    {saveError}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <Button type="button" variant="ghost" onClick={onClose} className="h-10 rounded-md px-5 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={isSubmitting} className="h-10 rounded-md bg-primary px-8 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90">
                  {isSubmitting ? <RefreshCw className="mr-2 size-3 animate-spin" /> : null}
                  {connectionToEdit ? t("modal.connection.save_changes") : t('modal.connect')}
                </Button>
              </div>
            </DialogFooter>
          </Tabs>
        </form>
      </DialogContent>
    </Dialog>
  );
}
