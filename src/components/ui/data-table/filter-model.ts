/**
 * Generic typed filter model for `DataTable`: structured conditions (select,
 * boolean, period, text) that combine with `and` / `or` and render as editable
 * chips matching `/sessions` (`FilterBar.tsx`).
 */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type DataTableFilterJoin = "and" | "or";

export const DATA_TABLE_PERIODS = ["1h", "1d", "7d", "30d", "90d"] as const;
export type DataTablePeriod = (typeof DATA_TABLE_PERIODS)[number];

export const DATA_TABLE_PERIOD_LABELS: Record<DataTablePeriod, string> = {
  "1h": "the last hour",
  "1d": "the last 24 hours",
  "7d": "the last 7 days",
  "30d": "the last 30 days",
  "90d": "the last 90 days",
};

export const DATA_TABLE_PERIOD_MS: Record<DataTablePeriod, number> = {
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000,
};

export type DataTableFilterOption = {
  value: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
};

type BaseField = {
  id: string;
  label: string;
  icon: LucideIcon;
};

export type DataTableSelectFilterField<T> = BaseField & {
  type: "select";
  options: readonly DataTableFilterOption[];
  notWords?: readonly [string, string];
  /** Row value(s) matched against `options[i].value`. */
  getValue: (row: T) => string | readonly string[] | null | undefined;
};

export type DataTableBooleanFilterField<T> = BaseField & {
  type: "boolean";
  /** Words for positive (`not = false`) and negative (`not = true`), e.g. `["Has sessions", "No sessions"]`. */
  notWords: readonly [string, string];
  getValue: (row: T) => boolean;
};

export type DataTablePeriodFilterField<T> = BaseField & {
  type: "period";
  notWords?: readonly [string, string];
  /** Timestamp as epoch milliseconds or ISO date string. */
  getTimestamp: (row: T) => number | string | null | undefined;
};

export type DataTableTextFilterField<T> = BaseField & {
  type: "text";
  placeholder?: string;
  notWords?: readonly [string, string];
  getValue: (row: T) => string | null | undefined;
};

export type DataTableFilterField<T> =
  | DataTableSelectFilterField<T>
  | DataTableBooleanFilterField<T>
  | DataTablePeriodFilterField<T>
  | DataTableTextFilterField<T>;

export type DataTableFilterChip = {
  id: string;
  fieldId: string;
  not?: boolean;
  values?: string[];
  within?: DataTablePeriod | null;
};

let nextChipSeq = 0;

export function createFilterChip<T>(field: DataTableFilterField<T>): DataTableFilterChip {
  const id = `dt-chip-${Date.now().toString(36)}-${(nextChipSeq++).toString(36)}`;
  switch (field.type) {
    case "boolean":
      return { id, fieldId: field.id };
    case "period":
      return { id, fieldId: field.id, within: null };
    case "select":
    case "text":
      return { id, fieldId: field.id, values: [] };
  }
}

export function isFilterChipComplete<T>(chip: DataTableFilterChip, field: DataTableFilterField<T> | undefined): boolean {
  if (!field) return false;
  switch (field.type) {
    case "boolean":
      return true;
    case "period":
      return !!chip.within;
    case "select":
    case "text":
      return (chip.values?.length ?? 0) > 0;
  }
}

export function fieldNotWords<T>(field: DataTableFilterField<T>): readonly [string, string] {
  if (field.notWords) return field.notWords;
  switch (field.type) {
    case "select":
      return ["is", "is not"];
    case "text":
      return ["contains", "doesn't contain"];
    case "period":
      return ["in", "not in"];
    case "boolean":
      return field.notWords;
  }
}

function listWords(values: readonly string[], joiner: string): string {
  return values.length <= 2 ? values.join(` ${joiner} `) : `${values.slice(0, -1).join(", ")} ${joiner} ${values.at(-1)}`;
}

/** Human-readable chip phrasing, matching `/sessions` (`FilterBar.tsx`). */
export function formatFilterChipWords<T>(chip: DataTableFilterChip, field: DataTableFilterField<T>): { lead: string; values: string } {
  const not = !!chip.not;
  const words = fieldNotWords(field);
  switch (field.type) {
    case "boolean":
      return { lead: "", values: not ? words[1] : words[0] };
    case "period":
      return {
        lead: `${field.label} ${not ? words[1] : words[0]}`,
        values: chip.within ? DATA_TABLE_PERIOD_LABELS[chip.within] : "",
      };
    case "select": {
      const labelByValue = new Map(field.options.map((opt) => [opt.value, opt.label]));
      const chosen = (chip.values ?? []).map((val) => labelByValue.get(val) ?? val);
      return {
        lead: `${field.label} ${not ? words[1] : words[0]}`,
        values: listWords(chosen, not ? "nor" : "or"),
      };
    }
    case "text": {
      const chosen = chip.values ?? [];
      return {
        lead: `${field.label} ${not ? words[1] : words[0]}`,
        values: listWords(chosen, not ? "nor" : "or"),
      };
    }
  }
}

function toEpochMs(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function matchesFilterChip<T>(
  row: T,
  chip: DataTableFilterChip,
  field: DataTableFilterField<T>,
  now: number,
): boolean {
  const not = !!chip.not;
  switch (field.type) {
    case "boolean": {
      const truthy = field.getValue(row);
      return not ? !truthy : truthy;
    }
    case "period": {
      if (!chip.within) return true;
      const ts = toEpochMs(field.getTimestamp(row));
      if (ts === null) return not;
      const withinWindow = now - ts <= DATA_TABLE_PERIOD_MS[chip.within];
      return not ? !withinWindow : withinWindow;
    }
    case "select": {
      const targets = chip.values ?? [];
      if (!targets.length) return true;
      const raw = field.getValue(row);
      let matched = false;
      if (Array.isArray(raw)) {
        matched = raw.some((item) => targets.includes(item));
      } else if (typeof raw === "string") {
        matched = targets.includes(raw);
      }
      return not ? !matched : matched;
    }
    case "text": {
      const targets = chip.values ?? [];
      if (!targets.length) return true;
      const haystack = (field.getValue(row) ?? "").toLowerCase();
      const matched = targets.some((needle) => haystack.includes(needle.toLowerCase()));
      return not ? !matched : matched;
    }
  }
}

export function matchesAllFilters<T>(
  row: T,
  chips: readonly DataTableFilterChip[],
  join: DataTableFilterJoin,
  fieldsById: ReadonlyMap<string, DataTableFilterField<T>>,
  now: number,
): boolean {
  const active = chips.filter((chip) => isFilterChipComplete(chip, fieldsById.get(chip.fieldId)));
  if (!active.length) return true;
  if (join === "or") {
    return active.some((chip) => matchesFilterChip(row, chip, fieldsById.get(chip.fieldId)!, now));
  }
  return active.every((chip) => matchesFilterChip(row, chip, fieldsById.get(chip.fieldId)!, now));
}

export function splitSearchWords(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function matchesSearchWords(haystack: string, words: readonly string[]): boolean {
  if (!words.length) return true;
  const lower = haystack.toLowerCase();
  return words.every((word) => lower.includes(word));
}

export function computeSelectOptionCounts<T>(
  rows: readonly T[],
  field: DataTableSelectFilterField<T>,
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const raw = field.getValue(row);
    if (Array.isArray(raw)) {
      const seen = new Set<string>();
      for (const item of raw) {
        if (typeof item === "string" && !seen.has(item)) {
          seen.add(item);
          counts.set(item, (counts.get(item) ?? 0) + 1);
        }
      }
    } else if (typeof raw === "string") {
      counts.set(raw, (counts.get(raw) ?? 0) + 1);
    }
  }
  return counts;
}
