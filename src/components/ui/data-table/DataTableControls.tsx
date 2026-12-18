/**
 * Reusable DataTable toolbar, header, checkbox, quick chip, sort menu, and
 * floating/sticky selection bar primitives — matching `/sessions` visual craft
 * and usable across both `src/app/` and the admin app.
 */
import type { MouseEvent, ReactNode } from "react";
import { ArrowDown, ArrowDownWideNarrow, ArrowUp, ArrowUpDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  DATA_TABLE_CHECKBOX_CLASS,
  DATA_TABLE_FRAME_CLASS,
  DATA_TABLE_HEADER_GROUP_CLASS,
  DATA_TABLE_HEADER_ROW_CLASS,
  DATA_TABLE_SELECT_CELL_CLASS,
} from "./styles";

export type DataTableSortDirection = "asc" | "desc";

/** Bordered table card with `@container/table` query context. */
export function DataTableFrame({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn(DATA_TABLE_FRAME_CLASS, className)}>{children}</div>;
}

/** Sticky glassmorphic header band inside a table or scroll viewport. */
export function DataTableHeaderRow({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="rowgroup" className={DATA_TABLE_HEADER_GROUP_CLASS}>
      <div role="row" className={cn(DATA_TABLE_HEADER_ROW_CLASS, className)}>
        {children}
      </div>
    </div>
  );
}

/** Non-sortable column header cell. */
export function DataTableHeaderCell({
  className,
  align = "left",
  children,
}: {
  className?: string;
  align?: "left" | "right" | "center";
  children: ReactNode;
}) {
  return (
    <div
      role="columnheader"
      className={cn(
        "uppercase tracking-[0.07em]",
        align === "right" && "justify-end text-right",
        align === "center" && "justify-center text-center",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Clickable sortable column header with hover-revealed direction cue and aria-sort. */
export function DataTableSortHeader<K extends string>({
  column,
  label,
  sort,
  direction,
  onSort,
  align = "left",
  className,
  children,
}: {
  column: K;
  label: string;
  sort: K | null | undefined;
  direction: DataTableSortDirection;
  onSort: (column: K) => void;
  align?: "left" | "right" | "center";
  className?: string;
  children?: ReactNode;
}) {
  const active = sort === column;
  const Arrow = !active ? ArrowUpDown : direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <div
      role="columnheader"
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
      className={cn(
        align === "right" && "justify-end",
        align === "center" && "justify-center",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        title={`Order by ${label.toLowerCase()}`}
        className={cn(
          "group/sort -mx-1 inline-flex min-w-0 cursor-pointer items-center gap-0.5 rounded px-1 py-0.5 uppercase tracking-[0.07em] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
          active && "text-foreground",
        )}
      >
        <span className="truncate">{label}</span>
        <Arrow
          className={cn(
            "size-3 shrink-0",
            !active && "opacity-0 group-hover/sort:opacity-70 group-focus-visible/sort:opacity-70",
          )}
          aria-hidden="true"
        />
      </button>
      {children}
    </div>
  );
}

/** Crisp 14px table checkbox with Shift-click range support and text-selection suppression. */
export function DataTableCheckbox({
  checked,
  disabled,
  ariaLabel,
  title,
  tabIndex,
  onToggle,
  className,
}: {
  checked: boolean | "indeterminate";
  disabled?: boolean;
  ariaLabel: string;
  title?: string;
  tabIndex?: number;
  onToggle: (range: boolean) => void;
  className?: string;
}) {
  return (
    <Checkbox
      tabIndex={tabIndex}
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
      onMouseDown={(event) => {
        if (event.shiftKey) event.preventDefault();
      }}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (disabled) return;
        onToggle(event.shiftKey);
      }}
      className={cn(DATA_TABLE_CHECKBOX_CLASS, className)}
    />
  );
}

/** Header select-all cell wrapper. */
export function DataTableSelectAllCell({
  allSelected,
  someSelected,
  count,
  noun,
  narrowed,
  onToggleAll,
  className,
}: {
  allSelected: boolean;
  someSelected: boolean;
  count: number;
  noun?: readonly [string, string];
  narrowed?: boolean;
  onToggleAll: () => void;
  className?: string;
}) {
  const pluralNoun = noun ? (count === 1 ? noun[0] : noun[1]) : count === 1 ? "row" : "rows";
  const label = allSelected
    ? "Deselect all"
    : `Select all ${count.toLocaleString()} ${pluralNoun}${narrowed ? " matching" : ""}`;
  return (
    <div role="columnheader" className={cn(DATA_TABLE_SELECT_CELL_CLASS, className)}>
      <DataTableCheckbox
        checked={allSelected ? true : someSelected ? "indeterminate" : false}
        disabled={count === 0}
        ariaLabel={label}
        title={allSelected ? "Deselect all" : `${label} (Shift-click rows to select a range)`}
        onToggle={() => onToggleAll()}
      />
    </div>
  );
}

/** Compact toolbar search field matching `/sessions` (`SearchField`). Escape clears it. */
export function DataTableSearch({
  value,
  onChange,
  placeholder = "Search…",
  ariaLabel,
  phone = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  phone?: boolean;
  className?: string;
}) {
  const label = ariaLabel ?? placeholder;
  return (
    <div
      className={cn(
        "relative flex min-w-0 items-center",
        phone ? "w-full" : "max-w-full flex-[1_1_13rem] sm:max-w-72",
        className,
      )}
    >
      <Search
        className={cn("pointer-events-none absolute text-muted-foreground", phone ? "left-3 size-4" : "left-2 size-3.5")}
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        title={label}
        maxLength={200}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn(
          "w-full min-w-0 rounded-md border border-input bg-transparent text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 [&::-webkit-search-cancel-button]:hidden",
          phone ? "h-10 rounded-[10px] pr-10 pl-9" : "h-7 pr-7 pl-7 max-md:h-8 md:text-xs",
        )}
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className={cn(
            "absolute cursor-pointer rounded text-muted-foreground hover:bg-muted hover:text-foreground",
            phone ? "right-1 flex size-8 items-center justify-center" : "right-1 p-1",
          )}
        >
          <X className={phone ? "size-4" : "size-3"} />
        </button>
      ) : null}
    </div>
  );
}

/** Pill quick-filter toggle chip with optional icon and count (matching `/sessions` `HeadChip`). */
export function DataTableQuickChip({
  label,
  icon,
  count,
  pressed,
  onClick,
  title,
  className,
}: {
  label: string;
  icon?: ReactNode;
  count?: number;
  pressed: boolean;
  onClick: () => void;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title ?? (count !== undefined ? `${label} (${count.toLocaleString()})` : label)}
      onClick={onClick}
      className={cn(
        "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-medium text-slate-600 transition-colors max-md:h-8 max-md:px-2.5 max-md:text-xs dark:text-slate-300",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        pressed
          ? "border-cyan-600/50 bg-cyan-600/10 text-foreground dark:border-cyan-400/50 dark:bg-cyan-400/10"
          : "border-border hover:bg-muted",
        "[&_svg]:size-3 [&_svg]:shrink-0 max-md:[&_svg]:size-3.5",
        className,
      )}
    >
      {icon}
      <span>{label}</span>
      {count !== undefined ? (
        <span className={cn("tabular-nums", count ? "font-semibold text-foreground" : "text-muted-foreground")}>
          {count.toLocaleString()}
        </span>
      ) : null}
    </button>
  );
}

/** Compact order dropdown for narrow viewports where some column headers collapse. */
export function DataTableSortMenu<K extends string>({
  options,
  sort,
  direction,
  onChange,
  className,
}: {
  options: ReadonlyArray<{ id: K; label: string; defaultDirection?: DataTableSortDirection }>;
  sort: K | null;
  direction: DataTableSortDirection;
  onChange: (column: K, direction: DataTableSortDirection) => void;
  className?: string;
}) {
  if (!options.length) return null;
  const active = sort ? (options.find((opt) => opt.id === sort) ?? null) : null;
  const Arrow = direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={
            active
              ? `Order by ${active.label.toLowerCase()} (${direction === "asc" ? "ascending" : "descending"})`
              : "Order rows"
          }
          className={cn(
            "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border px-2 text-xs text-slate-600 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:h-8 dark:text-slate-300",
            className,
          )}
        >
          <ArrowDownWideNarrow className="size-3.5" aria-hidden="true" />
          <span className="truncate">{active ? active.label : "Order"}</span>
          {active ? <Arrow className="size-3 text-muted-foreground" aria-hidden="true" /> : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
          Order by
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={active?.id ?? ""}
          onValueChange={(value) => {
            const picked = options.find((opt) => opt.id === value);
            if (!picked) return;
            onChange(picked.id, picked.id === sort ? direction : (picked.defaultDirection ?? "asc"));
          }}
        >
          {options.map((opt) => (
            <DropdownMenuRadioItem key={opt.id} value={opt.id} className="text-xs">
              {opt.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {active ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={direction}
              onValueChange={(value) => onChange(active.id, value as DataTableSortDirection)}
            >
              <DropdownMenuRadioItem value="desc" className="text-xs">
                Descending
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="asc" className="text-xs">
                Ascending
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Floating bulk-action bar shown while 1+ rows are selected.
 * - `mode="floating"` pins cleanly over the bottom center of a bounded scrollable table frame.
 * - `mode="sticky"` sticks to the bottom of the outer page scroller (matching `/sessions`).
 */
export function DataTableSelectionBar({
  count,
  ariaLabel = "Selected rows",
  onClear,
  mode = "floating",
  className,
  children,
}: {
  count: number;
  ariaLabel?: string;
  onClear: () => void;
  mode?: "floating" | "sticky";
  className?: string;
  children: ReactNode;
}) {
  if (count <= 0) return null;
  const pill = (
    <div
      role="region"
      aria-label={ariaLabel}
      className={cn(
        "pointer-events-auto flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-background/95 py-1 pr-1 pl-3 shadow-lg backdrop-blur",
        mode === "sticky" && "sticky bottom-3 z-[4] mx-auto",
        className,
      )}
    >
      <span role="status" className="mr-1 text-xs font-medium tabular-nums">
        {count.toLocaleString()} selected
      </span>
      {children}
      <Button variant="ghost" size="xs" onClick={onClear} title="Deselect all" className="px-1.5">
        Deselect all
      </Button>
    </div>
  );
  if (mode === "sticky") return pill;
  return (
    <div className="pointer-events-none absolute inset-x-2 bottom-2.5 z-[4] flex justify-center">
      {pill}
    </div>
  );
}
