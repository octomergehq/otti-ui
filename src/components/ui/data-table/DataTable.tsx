/**
 * Unified `DataTable` component, modeled on `/sessions`:
 *
 * - Bounded `max-height` scrollable viewport with sticky column header (pixel-aligned
 *   across all scrollbar styles) and automatic `@tanstack/react-virtual` virtualization
 *   for large tables (>100 rows).
 * - Shift+click and Shift+Space range multi-select with Select-all / indeterminate header
 *   checkbox and floating pill bulk-action bar.
 * - Clickable sortable column headers with `aria-sort`, natural numeric/text collation,
 *   nulls-last ordering, and narrow-screen order menu.
 * - Multi-word search, quick toggle chips with live counts, and structured `Filter`
 *   popover + cyan `FilterChips` (`and`/`or`).
 * - Full keyboard navigation (`ArrowUp`/`ArrowDown`/`Home`/`End`/`Space`/`Shift+Space`/`Enter`).
 */
import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DataTableCheckbox,
  DataTableFrame,
  DataTableHeaderCell,
  DataTableHeaderRow,
  DataTableQuickChip,
  DataTableSearch,
  DataTableSelectAllCell,
  DataTableSelectionBar,
  DataTableSortHeader,
  DataTableSortMenu,
  type DataTableSortDirection,
} from "./DataTableControls";
import { DataTableAddFilter, DataTableFilterChips } from "./DataTableFilter";
import {
  isFilterChipComplete,
  matchesAllFilters,
  matchesSearchWords,
  splitSearchWords,
  type DataTableFilterChip,
  type DataTableFilterField,
  type DataTableFilterJoin,
} from "./filter-model";
import {
  DATA_TABLE_HEADER_HEIGHT_PX,
  DATA_TABLE_ROW_CLASS,
  DATA_TABLE_SELECT_CELL_CLASS,
  resolveMaxHeight,
  type DataTableMaxHeight,
} from "./styles";
import { useTableSelection } from "./use-table-selection";

export type DataTableSortState<K extends string = string> = {
  column: K;
  direction: DataTableSortDirection;
};

export type DataTableCellContext = {
  selected: boolean;
  searchWords: readonly string[];
};

export type DataTableColumn<T, K extends string = string> = {
  id: K;
  label: string;
  /** Accessible header label when `srOnlyLabel` is set or header is icon-only. */
  ariaLabel?: string;
  /** Shared layout/width/container-query classes for BOTH header cell and row cell. */
  className: string;
  /** Extra classes for the header cell only. */
  headerClassName?: string;
  /** Extra classes for the body cell only. */
  cellClassName?: string;
  align?: "left" | "right" | "center";
  /** Render the label as screen-reader-only text (e.g. Actions column). */
  srOnlyLabel?: boolean;
  /** Whether clicking the column header sorts by this column. */
  sortable?: boolean;
  /** Direction on first click (default `"asc"`). */
  defaultDirection?: DataTableSortDirection;
  /** Value extractor for client-side sorting. Null/undefined/NaN always sort last. */
  sortValue?: (row: T) => string | number | boolean | null | undefined;
  /** Custom ascending comparator. Takes precedence over `sortValue`. */
  sortCompare?: (a: T, b: T) => number;
  /** Extra content rendered inside the header cell after the label. */
  headerExtra?: ReactNode;
  render: (row: T, context: DataTableCellContext) => ReactNode;
};

export type DataTableQuickFilter<T> = {
  id: string;
  label: string;
  icon?: ReactNode;
  title?: string;
  matches: (row: T) => boolean;
};

export type DataTableSelectionContext<T> = {
  selectedRows: T[];
  selectedKeys: ReadonlySet<string>;
  clear: () => void;
};

export type DataTableProps<T, K extends string = string> = {
  rows: readonly T[];
  getRowKey: (row: T) => string;
  columns: readonly DataTableColumn<T, K>[];
  ariaLabel: string;

  /** Vertical max-height scroll preset or Tailwind class (default `"default"`). Pass `"none"` to disable internal scroll. */
  maxHeight?: DataTableMaxHeight;
  /** Optional minimum width inside the scroll area (e.g. `"min-w-[46rem]"`) for wide multi-column tables. */
  minTableWidth?: string;
  /** Virtualize rows with `@tanstack/react-virtual` once bounded visible rows exceed this threshold (default `100`). */
  virtualizeThreshold?: number;
  /** Estimated row height in pixels for virtualization (default `40`). */
  estimateRowHeight?: number;

  /** Sorting */
  defaultSort?: DataTableSortState<K> | null;
  sort?: DataTableSortState<K> | null;
  onSortChange?: (next: DataTableSortState<K>) => void;
  /** When true, skips client-side sorting (caller sorts server-side). */
  manualSort?: boolean;
  /** Show compact Order menu in toolbar: `"auto"` shows on narrow screens when sortable, `"always"`, or `"never"`. */
  showSortMenu?: "auto" | "always" | "never";
  /** Optional localStorage key to persist sort column and direction. */
  storageKey?: string;

  /** Search */
  searchable?: boolean;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  /** Extracts searchable text for client-side multi-word search. */
  searchText?: (row: T) => string;
  search?: string;
  onSearchChange?: (value: string) => void;

  /** Filters */
  filters?: readonly DataTableFilterField<T>[];
  quickFilters?: readonly DataTableQuickFilter<T>[];
  /** How multiple active quick filters combine: `"or"` (default, like `/sessions`) or `"and"`. */
  quickFilterJoin?: "or" | "and";

  /** Selection (Shift+click & Shift+Space range multi-select) */
  selectable?: boolean | ((row: T) => boolean);
  /** Hide checkbox cell content on unselectable rows instead of showing a disabled checkbox (default `true`). */
  hideUnselectableCheckbox?: boolean;
  getRowSelectLabel?: (row: T) => string;
  getRowDisabledReason?: (row: T) => string | undefined;
  selectedKeys?: ReadonlySet<string>;
  onSelectedKeysChange?: (keys: ReadonlySet<string>) => void;
  selectionActions?: (context: DataTableSelectionContext<T>) => ReactNode;
  selectionLabel?: string;

  /** Status & nouns */
  itemNoun?: readonly [string, string];
  statusText?: ReactNode;
  hideStatusCount?: boolean;

  /** Toolbar slots */
  toolbarStart?: ReactNode;
  toolbarMiddle?: ReactNode;
  toolbarEnd?: ReactNode;
  hideToolbar?: boolean;

  /** Row customization */
  rowClassName?: string | ((row: T, context: { selected: boolean }) => string | undefined);
  rowMinHeight?: string;
  onRowClick?: (row: T, event: MouseEvent<HTMLDivElement>) => void;
  getRowAriaLabel?: (row: T) => string;
  prependRows?: ReactNode;
  renderExpandedRow?: (row: T) => ReactNode;

  /** States & chrome */
  footer?: ReactNode;
  loading?: boolean;
  loadingLabel?: string;
  error?: ReactNode;
  emptyState?: ReactNode;
  filteredEmptyState?: (clearFilters: () => void) => ReactNode;
  isPlaceholderData?: boolean;
  className?: string;
  frameClassName?: string;
};

const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, [role="checkbox"], [role="menuitem"], [role="button"], [data-stop-row-click]';

/**
 * Container-query hide class for the compact `Order` menu, keyed to the highest
 * `@min-[Nrem]/table` breakpoint used by any sortable column so the menu stays
 * available whenever ANY sortable header is collapsed (regardless of sidebar width).
 */
function sortMenuAutoHideClass<T, K extends string>(sortableColumns: readonly DataTableColumn<T, K>[]): string {
  let maxRem = 0;
  let hasHidden = false;
  for (const col of sortableColumns) {
    if (/\bhidden\b/.test(col.className)) hasHidden = true;
    const matches = col.className.matchAll(/@min-\[(\d+(?:\.\d+)?)rem\]\/table:/g);
    for (const m of matches) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > maxRem) maxRem = val;
    }
  }
  if (maxRem >= 62) return "@min-[62rem]/datatable:hidden";
  if (maxRem >= 58) return "@min-[58rem]/datatable:hidden";
  if (maxRem >= 56) return "@min-[56rem]/datatable:hidden";
  if (maxRem >= 54) return "@min-[54rem]/datatable:hidden";
  if (maxRem >= 52) return "@min-[52rem]/datatable:hidden";
  if (maxRem >= 50) return "@min-[50rem]/datatable:hidden";
  if (maxRem >= 48) return "@min-[48rem]/datatable:hidden";
  if (maxRem >= 44) return "@min-[44rem]/datatable:hidden";
  if (maxRem >= 40) return "@min-[40rem]/datatable:hidden";
  if (hasHidden) return "@min-[48rem]/datatable:hidden";
  return "@min-[36rem]/datatable:hidden";
}

function compareValues(
  a: string | number | boolean | null | undefined,
  b: string | number | boolean | null | undefined,
  direction: DataTableSortDirection,
): number {
  const aMissing = a === null || a === undefined || (typeof a === "number" && !Number.isFinite(a)) || a === "";
  const bMissing = b === null || b === undefined || (typeof b === "number" && !Number.isFinite(b)) || b === "";
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;

  let diff = 0;
  if (typeof a === "number" && typeof b === "number") {
    diff = a - b;
  } else if (typeof a === "boolean" && typeof b === "boolean") {
    diff = Number(a) - Number(b);
  } else {
    diff = String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  }
  return direction === "asc" ? diff : -diff;
}

function readStoredSort<K extends string>(
  storageKey: string | undefined,
  sortableIds: ReadonlySet<string>,
  fallback: DataTableSortState<K> | null,
): DataTableSortState<K> | null {
  if (!storageKey) return fallback;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { column?: unknown; direction?: unknown } | null;
    if (
      parsed &&
      typeof parsed.column === "string" &&
      sortableIds.has(parsed.column) &&
      (parsed.direction === "asc" || parsed.direction === "desc")
    ) {
      return { column: parsed.column as K, direction: parsed.direction };
    }
  } catch {
    /* localStorage unavailable */
  }
  return fallback;
}

function writeStoredSort(storageKey: string | undefined, sort: DataTableSortState | null) {
  if (!storageKey || !sort) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(sort));
  } catch {
    /* localStorage unavailable */
  }
}

function scrollRowIntoBox(rowEl: HTMLElement, scrollEl: HTMLElement | null, headerOffset: number) {
  let scroller = scrollEl;
  if (!scroller) {
    let parent = rowEl.parentElement;
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) {
      parent = parent.parentElement;
    }
    scroller = parent;
  }
  if (!scroller) return;
  const box = rowEl.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const top = view.top + scroller.clientTop + headerOffset;
  const bottom = view.top + scroller.clientTop + scroller.clientHeight;
  if (box.top < top) scroller.scrollTop += box.top - top;
  else if (box.bottom > bottom) scroller.scrollTop += box.bottom - bottom;
}

export function DataTable<T, K extends string = string>({
  rows,
  getRowKey,
  columns,
  ariaLabel,
  maxHeight = "default",
  minTableWidth,
  virtualizeThreshold = 100,
  estimateRowHeight = 40,
  defaultSort = null,
  sort: controlledSort,
  onSortChange,
  manualSort = false,
  showSortMenu = "auto",
  storageKey,
  searchable,
  searchPlaceholder = "Search…",
  searchAriaLabel,
  searchText,
  search: controlledSearch,
  onSearchChange,
  filters,
  quickFilters,
  quickFilterJoin = "or",
  selectable = false,
  hideUnselectableCheckbox = true,
  getRowSelectLabel,
  getRowDisabledReason,
  selectedKeys: controlledSelectedKeys,
  onSelectedKeysChange,
  selectionActions,
  selectionLabel,
  itemNoun = ["row", "rows"],
  statusText,
  hideStatusCount = false,
  toolbarStart,
  toolbarMiddle,
  toolbarEnd,
  hideToolbar = false,
  rowClassName,
  rowMinHeight = "min-h-9",
  onRowClick,
  getRowAriaLabel,
  prependRows,
  renderExpandedRow,
  footer,
  loading = false,
  loadingLabel = "Loading…",
  error,
  emptyState,
  filteredEmptyState,
  isPlaceholderData = false,
  className,
  frameClassName,
}: DataTableProps<T, K>) {
  const { bounded, className: maxHeightClass } = resolveMaxHeight(maxHeight);
  const scrollRef = useRef<HTMLDivElement>(null);

  const sortableColumns = useMemo(
    () => columns.filter((col) => col.sortable || col.sortValue || col.sortCompare),
    [columns],
  );
  const sortableIds = useMemo(() => new Set<string>(sortableColumns.map((col) => col.id)), [sortableColumns]);

  // Sort state
  const [internalSort, setInternalSort] = useState<DataTableSortState<K> | null>(() =>
    readStoredSort(storageKey, sortableIds, defaultSort),
  );
  const activeSort = controlledSort !== undefined ? controlledSort : internalSort;

  const setSort = useCallback(
    (column: K, direction: DataTableSortDirection) => {
      const next: DataTableSortState<K> = { column, direction };
      if (controlledSort === undefined) {
        setInternalSort(next);
        writeStoredSort(storageKey, next);
      }
      onSortChange?.(next);
    },
    [controlledSort, onSortChange, storageKey],
  );

  const handleSortHeaderClick = useCallback(
    (column: K) => {
      const def = columns.find((col) => col.id === column);
      if (activeSort?.column === column) {
        setSort(column, activeSort.direction === "asc" ? "desc" : "asc");
      } else {
        setSort(column, def?.defaultDirection ?? "asc");
      }
    },
    [activeSort, columns, setSort],
  );

  // Search state
  const [internalSearch, setInternalSearch] = useState("");
  const searchValue = controlledSearch !== undefined ? controlledSearch : internalSearch;
  const setSearchValue = useCallback(
    (next: string) => {
      if (controlledSearch === undefined) setInternalSearch(next);
      onSearchChange?.(next);
    },
    [controlledSearch, onSearchChange],
  );
  const deferredSearch = useDeferredValue(searchValue);
  const searchWords = useMemo(() => splitSearchWords(deferredSearch), [deferredSearch]);
  const showSearch = searchable ?? (!!searchText || onSearchChange !== undefined);

  // Structured filter chips + quick filters
  const [chips, setChips] = useState<DataTableFilterChip[]>([]);
  const [join, setJoin] = useState<DataTableFilterJoin>("and");
  const [editingChipId, setEditingChipId] = useState<string | null>(null);
  const [activeQuickIds, setActiveQuickIds] = useState<ReadonlySet<string>>(() => new Set());

  const fieldsById = useMemo(
    () => new Map((filters ?? []).map((field) => [field.id, field])),
    [filters],
  );
  const hasCompleteChips = useMemo(
    () => chips.some((chip) => isFilterChipComplete(chip, fieldsById.get(chip.fieldId))),
    [chips, fieldsById],
  );
  const hasClientFilter =
    (searchWords.length > 0 && !!searchText) || hasCompleteChips || activeQuickIds.size > 0;

  const clearAllFilters = useCallback(() => {
    setSearchValue("");
    setChips([]);
    setActiveQuickIds(new Set());
  }, [setSearchValue]);

  const toggleQuickFilter = useCallback((id: string) => {
    setActiveQuickIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Quick filter counts computed over all input rows
  const quickCounts = useMemo(() => {
    if (!quickFilters?.length) return new Map<string, number>();
    const map = new Map<string, number>();
    for (const qf of quickFilters) {
      let count = 0;
      for (const row of rows) if (qf.matches(row)) count++;
      map.set(qf.id, count);
    }
    return map;
  }, [quickFilters, rows]);

  // Filter & sort pipeline
  const processedRows = useMemo(() => {
    const now = Date.now();
    const activeQuicks = quickFilters?.filter((qf) => activeQuickIds.has(qf.id)) ?? [];

    let list: readonly T[] = rows;
    if ((searchWords.length > 0 && searchText) || hasCompleteChips || activeQuicks.length > 0) {
      list = rows.filter((row) => {
        if (searchWords.length > 0 && searchText && !matchesSearchWords(searchText(row), searchWords)) {
          return false;
        }
        if (hasCompleteChips && !matchesAllFilters(row, chips, join, fieldsById, now)) {
          return false;
        }
        if (activeQuicks.length > 0) {
          const matched =
            quickFilterJoin === "and"
              ? activeQuicks.every((qf) => qf.matches(row))
              : activeQuicks.some((qf) => qf.matches(row));
          if (!matched) return false;
        }
        return true;
      });
    }

    if (!manualSort && activeSort) {
      const col = columns.find((candidate) => candidate.id === activeSort.column);
      if (col && (col.sortCompare || col.sortValue)) {
        const sorted = [...list];
        sorted.sort((a, b) => {
          if (col.sortCompare) {
            const cmp = col.sortCompare(a, b);
            return activeSort.direction === "asc" ? cmp : -cmp;
          }
          return compareValues(col.sortValue!(a), col.sortValue!(b), activeSort.direction);
        });
        return sorted;
      }
    }

    return list;
  }, [
    rows,
    searchWords,
    searchText,
    hasCompleteChips,
    chips,
    join,
    fieldsById,
    quickFilters,
    activeQuickIds,
    quickFilterJoin,
    manualSort,
    activeSort,
    columns,
  ]);

  // Selection
  const selectionEnabled = selectable !== false;
  const isRowSelectable = useCallback(
    (row: T) => (typeof selectable === "function" ? selectable(row) : Boolean(selectable)),
    [selectable],
  );

  const rowKeys = useMemo(() => processedRows.map(getRowKey), [processedRows, getRowKey]);
  const selectableKeys = useMemo(
    () => (selectionEnabled ? processedRows.filter(isRowSelectable).map(getRowKey) : []),
    [selectionEnabled, processedRows, isRowSelectable, getRowKey],
  );

  const selection = useTableSelection(selectableKeys, {
    pruneEnabled: !isPlaceholderData && !loading,
    controlledKeys: controlledSelectedKeys,
    onChange: onSelectedKeysChange,
  });

  const selectedRows = useMemo(
    () => (selection.selectedCount > 0 ? processedRows.filter((row) => selection.keys.has(getRowKey(row))) : []),
    [selection.selectedCount, selection.keys, processedRows, getRowKey],
  );

  // Keyboard navigation (roving tabIndex + ArrowUp/ArrowDown/Home/End)
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const tabStopKey =
    focusedKey !== null && rowKeys.includes(focusedKey) ? focusedKey : (rowKeys[0] ?? null);

  // Virtualizer for large bounded tables
  const shouldVirtualize = bounded && !renderExpandedRow && processedRows.length > virtualizeThreshold;
  const virtualizer = useVirtualizer({
    count: shouldVirtualize ? processedRows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateRowHeight,
    overscan: 12,
    scrollPaddingStart: DATA_TABLE_HEADER_HEIGHT_PX,
    scrollPaddingEnd: selection.selectedCount > 0 ? 56 : 8,
  });

  const focusRowByIndex = useCallback(
    (index: number) => {
      const targetKey = rowKeys[index];
      if (!targetKey) return;
      setFocusedKey(targetKey);
      if (shouldVirtualize) {
        virtualizer.scrollToIndex(index, { align: "auto" });
        requestAnimationFrame(() => {
          const el = scrollRef.current?.querySelector<HTMLElement>(
            `[data-row-key="${CSS.escape(targetKey)}"]`,
          );
          el?.focus({ preventScroll: true });
        });
      } else {
        const container = scrollRef.current;
        const el = container?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(targetKey)}"]`);
        if (el) {
          el.focus({ preventScroll: true });
          scrollRowIntoBox(el, bounded ? container : null, DATA_TABLE_HEADER_HEIGHT_PX);
        }
      }
    },
    [rowKeys, shouldVirtualize, virtualizer, bounded],
  );

  const handleGridKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement;
      const rowEl = target.closest<HTMLElement>("[data-list-row]");
      if (
        !rowEl ||
        !event.currentTarget.contains(rowEl) ||
        (target !== rowEl && !target.matches('[role="checkbox"], input[type="checkbox"]'))
      ) {
        return;
      }
      const key = rowEl.dataset.rowKey;
      const index = key ? rowKeys.indexOf(key) : -1;
      if (index === -1) return;

      let nextIndex = -1;
      switch (event.key) {
        case "ArrowDown":
          nextIndex = Math.min(rowKeys.length - 1, index + 1);
          break;
        case "ArrowUp":
          nextIndex = Math.max(0, index - 1);
          break;
        case "Home":
          nextIndex = 0;
          break;
        case "End":
          nextIndex = rowKeys.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      if (nextIndex !== index) focusRowByIndex(nextIndex);
    },
    [rowKeys, focusRowByIndex],
  );

  // Status summary
  const pluralNoun = (count: number) => `${count.toLocaleString()} ${count === 1 ? itemNoun[0] : itemNoun[1]}`;
  const computedStatus =
    statusText !== undefined
      ? statusText
      : hideStatusCount
        ? null
        : hasClientFilter
          ? `${processedRows.length.toLocaleString()} of ${pluralNoun(rows.length)}`
          : pluralNoun(rows.length);

  const showSelectionBar = selectionEnabled && selection.selectedCount > 0 && !!selectionActions;
  const hasToolbarContent =
    !hideToolbar &&
    Boolean(
      toolbarStart ||
        showSearch ||
        quickFilters?.length ||
        toolbarMiddle ||
        filters?.length ||
        (showSortMenu !== "never" && sortableColumns.length > 0) ||
        computedStatus ||
        toolbarEnd,
    );

  const renderRowItem = (row: T) => {
    const key = getRowKey(row);
    const selected = selection.keys.has(key);
    const canSelect = selectionEnabled && isRowSelectable(row);
    const disabledReason = !canSelect && selectionEnabled ? getRowDisabledReason?.(row) : undefined;
    const extraRowClass = typeof rowClassName === "function" ? rowClassName(row, { selected }) : rowClassName;
    const expanded = renderExpandedRow?.(row);

    const handleRowKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === " " && canSelect) {
        event.preventDefault();
        selection.toggle(key, event.shiftKey);
      } else if (event.key === "Enter") {
        if (onRowClick) {
          event.preventDefault();
          onRowClick(row, event as unknown as MouseEvent<HTMLDivElement>);
        } else {
          const link = event.currentTarget.querySelector<HTMLAnchorElement>("a[data-row-primary-link], a[href]");
          if (link) {
            event.preventDefault();
            link.click();
          }
        }
      }
    };

    const handleRowMouseDown = (event: MouseEvent<HTMLDivElement>) => {
      if (!event.shiftKey || !canSelect) return;
      const target = event.target as HTMLElement;
      if (target.closest(INTERACTIVE_SELECTOR)) return;
      if (window.getSelection()?.toString()) return;
      event.preventDefault();
    };

    const handleRowClick = (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement;
      if (target.closest(INTERACTIVE_SELECTOR)) return;
      if (event.shiftKey && canSelect && !window.getSelection()?.toString()) {
        event.preventDefault();
        selection.toggle(key, true);
        return;
      }
      onRowClick?.(row, event);
    };

    const rowNode = (
      <div
        role="row"
        aria-label={getRowAriaLabel?.(row)}
        aria-selected={canSelect ? selected : undefined}
        tabIndex={tabStopKey === key ? 0 : -1}
        data-list-row=""
        data-row-key={key}
        data-selected={selected || undefined}
        onFocus={() => setFocusedKey(key)}
        onKeyDown={handleRowKeyDown}
        onMouseDown={canSelect ? handleRowMouseDown : undefined}
        onClick={onRowClick || canSelect ? handleRowClick : undefined}
        className={cn(
          DATA_TABLE_ROW_CLASS,
          "border-t-0",
          rowMinHeight,
          onRowClick && "cursor-pointer",
          extraRowClass,
        )}
      >
        {selectionEnabled ? (
          <div
            role="gridcell"
            className={cn(DATA_TABLE_SELECT_CELL_CLASS, "relative z-[1] self-stretch", canSelect && "cursor-pointer")}
            onMouseDown={(event) => {
              if (event.shiftKey) event.preventDefault();
            }}
            onClick={(event) => {
              if (!canSelect) return;
              event.stopPropagation();
              selection.toggle(key, event.shiftKey);
            }}
          >
            {canSelect || !hideUnselectableCheckbox ? (
              <DataTableCheckbox
                tabIndex={-1}
                checked={selected}
                disabled={!canSelect}
                ariaLabel={getRowSelectLabel ? getRowSelectLabel(row) : `Select ${key}`}
                title={disabledReason}
                onToggle={(range) => selection.toggle(key, range)}
              />
            ) : null}
          </div>
        ) : null}
        {columns.map((col) => (
          <div
            key={col.id}
            role="gridcell"
            className={cn(
              col.className,
              col.align === "right" && "justify-end text-right",
              col.align === "center" && "justify-center text-center",
              col.cellClassName,
            )}
          >
            {col.render(row, { selected, searchWords })}
          </div>
        ))}
      </div>
    );

    if (!expanded) return rowNode;
    return (
      <div key={key} className="border-t border-border first:border-t-0">
        {rowNode}
        <div className="border-t border-border/60 bg-muted/25 px-3 py-2">{expanded}</div>
      </div>
    );
  };

  return (
    <div className={cn("@container/datatable space-y-2", className)}>
      {hasToolbarContent ? (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="toolbar"
          aria-label={`${ariaLabel} controls`}
        >
          {toolbarStart}
          {showSearch ? (
            <DataTableSearch
              value={searchValue}
              onChange={setSearchValue}
              placeholder={searchPlaceholder}
              ariaLabel={searchAriaLabel}
            />
          ) : null}
          {quickFilters?.map((qf) => (
            <DataTableQuickChip
              key={qf.id}
              label={qf.label}
              icon={qf.icon}
              count={quickCounts.get(qf.id) ?? 0}
              pressed={activeQuickIds.has(qf.id)}
              title={qf.title}
              onClick={() => toggleQuickFilter(qf.id)}
            />
          ))}
          {toolbarMiddle}
          {filters?.length ? (
            <DataTableAddFilter
              fields={filters}
              rows={rows}
              chips={chips}
              onAdd={(chip) => setChips((current) => [...current, chip])}
              onChange={(updated) =>
                setChips((current) => current.map((other) => (other.id === updated.id ? updated : other)))
              }
              onRemove={(id) => setChips((current) => current.filter((chip) => chip.id !== id))}
            />
          ) : null}
          {showSortMenu !== "never" && sortableColumns.length > 0 ? (
            <DataTableSortMenu
              options={sortableColumns.map((col) => ({
                id: col.id,
                label: col.label,
                defaultDirection: col.defaultDirection,
              }))}
              sort={activeSort?.column ?? null}
              direction={activeSort?.direction ?? "asc"}
              onChange={setSort}
              className={showSortMenu === "auto" ? sortMenuAutoHideClass(sortableColumns) : undefined}
            />
          ) : null}
          {computedStatus || toolbarEnd ? (
            <span className="ml-auto flex flex-wrap items-center gap-1.5 pl-1">
              {computedStatus ? (
                <span className="text-xs tabular-nums text-muted-foreground" role="status">
                  {computedStatus}
                </span>
              ) : null}
              {toolbarEnd}
            </span>
          ) : null}
        </div>
      ) : null}

      {filters?.length ? (
        <DataTableFilterChips
          fields={filters}
          rows={rows}
          join={join}
          chips={chips}
          editing={editingChipId}
          onEditing={setEditingChipId}
          onJoin={setJoin}
          onChange={(updated) =>
            setChips((current) => current.map((other) => (other.id === updated.id ? updated : other)))
          }
          onRemove={(id) => setChips((current) => current.filter((chip) => chip.id !== id))}
          onClear={() => setChips([])}
        />
      ) : null}

      {error ? (
        error
      ) : loading ? (
        <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {loadingLabel}
        </div>
      ) : rows.length === 0 && !prependRows && emptyState && typeof emptyState !== "string" ? (
        emptyState
      ) : (
        <>
          <DataTableFrame className={frameClassName}>
            <div
              ref={scrollRef}
              className={cn(
                bounded && "overflow-auto overscroll-contain",
                !bounded && minTableWidth && "overflow-x-auto",
                maxHeightClass,
              )}
            >
              <div
                role="grid"
                aria-label={ariaLabel}
                aria-rowcount={processedRows.length + 1}
                aria-multiselectable={selectionEnabled ? "true" : undefined}
                onKeyDown={handleGridKeyDown}
                className={cn(minTableWidth, bounded && showSelectionBar && "pb-14")}
              >
                <DataTableHeaderRow>
                  {selectionEnabled ? (
                    <DataTableSelectAllCell
                      allSelected={selection.allSelected}
                      someSelected={selection.someSelected}
                      count={selectableKeys.length}
                      noun={itemNoun}
                      narrowed={hasClientFilter}
                      onToggleAll={selection.toggleAll}
                    />
                  ) : null}
                  {columns.map((col) => {
                    const isSortable = Boolean(col.sortable || col.sortValue || col.sortCompare);
                    if (isSortable) {
                      return (
                        <DataTableSortHeader
                          key={col.id}
                          column={col.id}
                          label={col.label}
                          sort={activeSort?.column}
                          direction={activeSort?.direction ?? col.defaultDirection ?? "asc"}
                          onSort={handleSortHeaderClick}
                          align={col.align}
                          className={cn(col.className, col.headerClassName)}
                        >
                          {col.headerExtra}
                        </DataTableSortHeader>
                      );
                    }
                    return (
                      <DataTableHeaderCell
                        key={col.id}
                        align={col.align}
                        className={cn(col.className, col.headerClassName)}
                      >
                        {col.srOnlyLabel ? (
                          <span className="sr-only">{col.ariaLabel ?? col.label}</span>
                        ) : (
                          <span className="truncate">{col.label}</span>
                        )}
                        {col.headerExtra}
                      </DataTableHeaderCell>
                    );
                  })}
                </DataTableHeaderRow>

                <div
                  role="rowgroup"
                  className={cn(isPlaceholderData && "opacity-70 transition-opacity")}
                >
                  {prependRows ? (
                    <div className={cn(processedRows.length > 0 && "border-b border-border")}>{prependRows}</div>
                  ) : null}
                  {processedRows.length === 0 && !prependRows ? (
                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                      {hasClientFilter ? (
                        filteredEmptyState ? (
                          filteredEmptyState(clearAllFilters)
                        ) : (
                          <>
                            No {itemNoun[0]} matches the current{" "}
                            {hasCompleteChips || activeQuickIds.size > 0
                              ? searchWords.length
                                ? "search and filters"
                                : "filters"
                              : "search"}
                            .{" "}
                            <Button
                              variant="link"
                              size="sm"
                              className="h-auto p-0 text-sm"
                              onClick={clearAllFilters}
                            >
                              Clear{" "}
                              {hasCompleteChips || activeQuickIds.size > 0
                                ? searchWords.length
                                  ? "search and filters"
                                  : "filters"
                                : "search"}
                            </Button>
                          </>
                        )
                      ) : (
                        emptyState ?? `No ${itemNoun[1]} yet.`
                      )}
                    </div>
                  ) : shouldVirtualize ? (
                    <div
                      style={{
                        height: `${virtualizer.getTotalSize()}px`,
                        width: "100%",
                        position: "relative",
                      }}
                    >
                      {virtualizer.getVirtualItems().map((virtualItem) => {
                        const row = processedRows[virtualItem.index]!;
                        const key = getRowKey(row);
                        return (
                          <div
                            key={key}
                            data-index={virtualItem.index}
                            ref={virtualizer.measureElement}
                            style={{
                              position: "absolute",
                              top: 0,
                              left: 0,
                              width: "100%",
                              transform: `translateY(${virtualItem.start}px)`,
                            }}
                            className={virtualItem.index > 0 ? "border-t border-border" : undefined}
                          >
                            {renderRowItem(row)}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    processedRows.map((row) => (
                      <div key={getRowKey(row)} className="border-t border-border first:border-t-0">
                        {renderRowItem(row)}
                      </div>
                    ))
                  )}
                </div>
                {footer}
              </div>
            </div>

            {bounded && showSelectionBar ? (
              <DataTableSelectionBar
                mode="floating"
                count={selection.selectedCount}
                ariaLabel={selectionLabel ?? `Selected ${itemNoun[1]}`}
                onClear={selection.clear}
              >
                {selectionActions({
                  selectedRows,
                  selectedKeys: selection.keys,
                  clear: selection.clear,
                })}
              </DataTableSelectionBar>
            ) : null}
          </DataTableFrame>

          {!bounded && showSelectionBar ? (
            <DataTableSelectionBar
              mode="sticky"
              count={selection.selectedCount}
              ariaLabel={selectionLabel ?? `Selected ${itemNoun[1]}`}
              onClear={selection.clear}
            >
              {selectionActions({
                selectedRows,
                selectedKeys: selection.keys,
                clear: selection.clear,
              })}
            </DataTableSelectionBar>
          ) : null}
        </>
      )}
    </div>
  );
}
