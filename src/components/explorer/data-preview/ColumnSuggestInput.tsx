import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ColumnInfo } from "@/domain/database/types";
import { cn } from "@/lib/utils";

const LAST_WORD = /[a-zA-Z_][\w.]*$/;

/** SQL fragment input that completes the column name under the cursor. */
export function ColumnSuggestInput({
  label,
  value,
  columns,
  placeholder,
  icon,
  trailing,
  className,
  listClassName,
  onChange,
  onSubmit,
}: {
  label: string;
  value: string;
  columns: ColumnInfo[];
  placeholder: string;
  icon?: ReactNode;
  trailing?: ReactNode;
  className?: string;
  listClassName: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const word = useMemo(() => value.slice(0, cursor).match(LAST_WORD)?.[0] ?? "", [value, cursor]);
  const suggestions = useMemo(() => {
    if (!word) return [];
    const needle = word.toLowerCase();
    return columns.filter((column) => column.name.toLowerCase().includes(needle)).slice(0, 8);
  }, [columns, word]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new word starts from its first suggestion
  useEffect(() => {
    setSelected(0);
  }, [word]);

  function insert(columnName: string) {
    const position = inputRef.current?.selectionStart ?? cursor;
    const match = value.slice(0, position).match(LAST_WORD);
    const start = match ? position - match[0].length : position;
    const nextCursor = start + columnName.length;
    onChange(`${value.slice(0, start)}${columnName}${value.slice(position)}`);
    setCursor(nextCursor);
    setOpen(false);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  }

  return (
    <div
      className={cn(
        "relative flex h-8 items-center rounded-md border border-input bg-card px-2 text-[12px] shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20",
        className,
      )}
    >
      {icon}
      <span className="mr-2 font-semibold text-foreground">{label}</span>
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setCursor(event.target.selectionStart ?? event.target.value.length);
          setOpen(true);
        }}
        onClick={(event) => {
          setCursor(event.currentTarget.selectionStart ?? 0);
          setOpen(true);
        }}
        onKeyUp={(event) => setCursor(event.currentTarget.selectionStart ?? 0)}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && open && suggestions.length > 0) {
            event.preventDefault();
            setSelected((current) => Math.min(suggestions.length - 1, current + 1));
            return;
          }
          if (event.key === "ArrowUp" && open && suggestions.length > 0) {
            event.preventDefault();
            setSelected((current) => Math.max(0, current - 1));
            return;
          }
          if (event.key === "Enter" && open && suggestions[selected]) {
            event.preventDefault();
            insert(suggestions[selected].name);
            return;
          }
          if (event.key === "Enter") onSubmit();
          if (event.key === "Escape") setOpen(false);
          if (event.key === "Tab" && suggestions[0]) {
            event.preventDefault();
            insert(suggestions[selected]?.name ?? suggestions[0].name);
          }
        }}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent font-mono outline-none placeholder:text-muted-foreground/70"
      />
      {trailing}
      {open && suggestions.length > 0 && (
        <div
          className={cn(
            "absolute top-9 z-50 w-[360px] overflow-hidden rounded-md bg-popover p-1 shadow-xl ring-1 ring-border",
            listClassName,
          )}
        >
          {suggestions.map((column, index) => (
            <button
              key={column.name}
              type="button"
              onMouseEnter={() => setSelected(index)}
              onMouseDown={(event) => {
                event.preventDefault();
                insert(column.name);
              }}
              className={cn(
                "flex h-7 w-full items-center justify-between rounded px-2 text-left font-mono text-[12px] hover:bg-muted/45",
                index === selected && "bg-muted/45",
              )}
            >
              <span className="font-semibold text-foreground">{column.name}</span>
              <span className="text-muted-foreground">{column.type}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
