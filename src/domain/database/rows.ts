import type { ColumnInfo } from "./types";

const FIELD_PRIORITY = [
  "_id",
  "id",
  "uuid",
  "key",
  "code",
  "orderNumber",
  "name",
  "title",
  "email",
  "username",
  "status",
  "state",
  "type",
  "createdAt",
  "updatedAt",
  "deletedAt",
];

function fieldRank(key: string) {
  const exact = FIELD_PRIORITY.findIndex((field) => field.toLowerCase() === key.toLowerCase());
  if (exact >= 0) return exact;
  if (/(^|_)id$/i.test(key) || /id$/i.test(key)) return 20;
  if (/(name|title|label)$/i.test(key)) return 30;
  if (/(status|state|type)$/i.test(key)) return 40;
  if (/(created|updated|deleted|date|time|at)$/i.test(key)) return 50;
  return 100;
}

export function sortRowEntries(row: Record<string, unknown>) {
  return Object.entries(row).sort(([left], [right]) => {
    const rankDiff = fieldRank(left) - fieldRank(right);
    if (rankDiff !== 0) return rankDiff;
    return left.localeCompare(right);
  });
}

export function sortRowKeys(row: Record<string, unknown>) {
  return Object.keys(row).sort((left, right) => {
    const rankDiff = fieldRank(left) - fieldRank(right);
    if (rankDiff !== 0) return rankDiff;
    return left.localeCompare(right);
  });
}

export function sortRowObject(row: Record<string, unknown>) {
  return Object.fromEntries(sortRowKeys(row).map((key) => [key, row[key]]));
}

function unwrapTypedValue(value: unknown) {
  if (value && typeof value === "object" && "value" in value && ("__romeuSqlType" in value || "__romeuSqlEnum" in value)) {
    return (value as { value: unknown }).value;
  }
  return value;
}

function valuesEqual(original: unknown, next: unknown) {
  const unwrapped = unwrapTypedValue(next);
  if (typeof original === "string" && typeof unwrapped === "string") return original === unwrapped;
  return JSON.stringify(original) === JSON.stringify(unwrapped);
}

export function changedRowValues(original: Record<string, unknown>, next: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => !valuesEqual(original[key], value))
  );
}

export function rowIdentityWhere(row: Record<string, unknown>, columns: ColumnInfo[]) {
  const primaryKeys = columns.filter(
    (column) => column.isPrimaryKey && Object.prototype.hasOwnProperty.call(row, column.name),
  );
  if (primaryKeys.length > 0) {
    return Object.fromEntries(primaryKeys.map((column) => [column.name, row[column.name]]));
  }

  const fallbackKey = ["id", "_id", "uuid"].find((key) =>
    Object.prototype.hasOwnProperty.call(row, key),
  );
  if (fallbackKey) return { [fallbackKey]: row[fallbackKey] };

  return row;
}
