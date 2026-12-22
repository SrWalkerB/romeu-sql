import type { AppSettings } from "@/domain/settings/types";
import { cn } from "@/lib/utils";

function looksLikeDate(value: string, fieldName?: string) {
  const nameHint = fieldName ? /(date|time|created|updated|deleted|at)$/i.test(fieldName) : false;
  return nameHint && !Number.isNaN(Date.parse(value)) && /^\d{4}-\d{2}-\d{2}/.test(value);
}

function looksLikeUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function stringKind(value: string, fieldName?: string) {
  if (looksLikeDate(value, fieldName)) return "date";
  if (looksLikeUuid(value)) return "id";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "email";
  if (/^https?:\/\//i.test(value)) return "url";
  if (fieldName && /(status|state|type|method)$/i.test(fieldName)) return "enum";
  if (fieldName && /(amount|price|cost|total|subtotal|tax|discount|shipping|unitprice)$/i.test(fieldName)) return "money";
  return "text";
}

function truncateText(value: string, length: number) {
  return value.length > length ? `${value.slice(0, Math.max(1, length - 3))}...` : value;
}

function compactJson(value: unknown) {
  return JSON.stringify(value);
}

const valueTone = {
  string: "text-amber-800 dark:text-amber-300",
  id: "font-medium text-violet-800 dark:text-violet-300",
  number: "font-semibold tabular-nums text-blue-900 dark:text-sky-300",
  money: "font-semibold tabular-nums text-emerald-950 dark:text-emerald-300",
  booleanTrue: "font-semibold text-emerald-800 dark:text-emerald-300",
  booleanFalse: "font-semibold text-rose-800 dark:text-rose-300",
  date: "font-semibold text-cyan-800 dark:text-cyan-300",
  link: "font-medium text-sky-800 dark:text-blue-300",
  json: "font-medium text-violet-950 dark:text-fuchsia-300",
  nullish: "text-slate-500 dark:text-slate-500",
};

export function FieldValue({
  value,
  fieldName,
  settings,
  expanded,
}: {
  value: unknown;
  fieldName?: string;
  settings: AppSettings;
  expanded?: boolean;
}) {
  const truncateLength = expanded ? 1000 : settings.dataView.truncateLength;

  if (value === null) return <span className={valueTone.nullish}>null</span>;
  if (value === undefined) return <span className={valueTone.nullish}>undefined</span>;
  if (typeof value === "boolean") {
    return (
      <span className={value ? valueTone.booleanTrue : valueTone.booleanFalse}>
        {String(value)}
      </span>
    );
  }
  if (typeof value === "number") {
    const isMoney = fieldName && /(amount|price|cost|total|subtotal|tax|discount|shipping|unitprice)$/i.test(fieldName);
    return (
      <span className={isMoney ? valueTone.money : valueTone.number}>
        {isMoney ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : value}
      </span>
    );
  }
  if (typeof value === "string") {
    const kind = stringKind(value, fieldName);
    const displayValue = kind === "date" && settings.dataView.dateDisplay === "local"
      ? new Date(value).toLocaleString()
      : truncateText(value, truncateLength);
    if (kind === "date") return <span className={valueTone.date}>{displayValue}</span>;
    if (kind === "id") return <span className={valueTone.id}>"{displayValue}"</span>;
    if (kind === "email") return <span className={valueTone.link}>"{displayValue}"</span>;
    if (kind === "url") return <span className={valueTone.link}>"{displayValue}"</span>;
    if (kind === "enum") return <span className="rounded bg-primary/10 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-primary">{value}</span>;
    if (kind === "money") return <span className={valueTone.money}>"{displayValue}"</span>;
    return <span className={valueTone.string}>"{displayValue}"</span>;
  }
  if (Array.isArray(value)) {
    if (expanded) {
      return (
        <pre className={cn("whitespace-pre-wrap break-words", valueTone.json)}>
          {JSON.stringify(value, null, 2)}
        </pre>
      );
    }
    const preview = value
      .slice(0, 3)
      .map((item) => compactJson(item))
      .join(", ");
    const suffix = value.length > 3 ? ", ..." : "";
    return (
      <span className={valueTone.json}>
        Array({value.length}) [{truncateText(`${preview}${suffix}`, truncateLength)}]
      </span>
    );
  }
  if (expanded && typeof value === "object") {
    return (
      <pre className={cn("whitespace-pre-wrap break-words", valueTone.json)}>
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  }
  return <span className={valueTone.json}>{compactJson(value)}</span>;
}
