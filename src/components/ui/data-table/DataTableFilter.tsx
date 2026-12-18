/**
 * Generic `Filter` popover + editable `FilterChips` bar for `DataTable`,
 * matching `/sessions`'s `FilterBar.tsx` visual and interaction design.
 * Uses Popover on desktop and Drawer on mobile (<768px).
 */
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft, Check, ListFilter, Trash2, X } from "lucide-react";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  DATA_TABLE_PERIODS,
  DATA_TABLE_PERIOD_LABELS,
  computeSelectOptionCounts,
  createFilterChip,
  fieldNotWords,
  formatFilterChipWords,
  isFilterChipComplete,
  type DataTableFilterChip,
  type DataTableFilterField,
  type DataTableFilterJoin,
  type DataTablePeriod,
  type DataTableSelectFilterField,
} from "./filter-model";

const MAX_CHIPS = 8;

const PHONE_QUERY = "(max-width: 767px)";
let mediaQuery: MediaQueryList | null = null;
function getPhoneMedia(): MediaQueryList | null {
  if (typeof window === "undefined" || !window.matchMedia) return null;
  mediaQuery ??= window.matchMedia(PHONE_QUERY);
  return mediaQuery;
}
function subscribePhone(onChange: () => void) {
  const mql = getPhoneMedia();
  if (!mql) return () => {};
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}
function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => getPhoneMedia()?.matches ?? false,
    () => false,
  );
}

const OPTION_CLASS =
  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none max-md:min-h-10 max-md:text-sm [&_svg]:size-3.5 [&_svg]:shrink-0";

function FilterPopover({
  open,
  onOpenChange,
  trigger,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const phone = useIsPhone();
  if (phone) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent>
          <DrawerTitle className="px-4 pt-2 text-base">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">Filter the table rows</DrawerDescription>
          <div className="max-h-[70dvh] overflow-y-auto px-2 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        {children}
      </PopoverContent>
    </Popover>
  );
}

function CheckOption({
  checked,
  onToggle,
  icon,
  label,
  hint,
  count,
}: {
  checked: boolean;
  onToggle: () => void;
  icon?: ReactNode;
  label: ReactNode;
  hint?: string;
  count?: number;
}) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={onToggle} title={hint} className={OPTION_CLASS}>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border",
          checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50",
        )}
      >
        {checked ? <Check className="!size-3" /> : null}
      </span>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined ? (
        <span className={cn("tabular-nums", count ? "text-slate-600 dark:text-slate-300" : "text-muted-foreground")}>
          {count.toLocaleString()}
        </span>
      ) : null}
    </button>
  );
}

function RadioOption({ checked, onSelect, label }: { checked: boolean; onSelect: () => void; label: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onSelect} className={OPTION_CLASS}>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-3.5 shrink-0 items-center justify-center rounded-full border",
          checked ? "border-primary" : "border-muted-foreground/50",
        )}
      >
        {checked ? <span className="size-1.5 rounded-full bg-primary" /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

function NotToggle({
  not,
  onChange,
  words,
}: {
  not: boolean;
  onChange: (not: boolean) => void;
  words: readonly [string, string];
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Match"
      className="inline-flex h-6 shrink-0 overflow-hidden rounded-md border border-border text-[11px] max-md:h-8 max-md:text-xs"
    >
      {words.map((word, index) => {
        const on = (index === 1) === not;
        return (
          <button
            key={word}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(index === 1)}
            className={cn(
              "cursor-pointer px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 [&+button]:border-l [&+button]:border-border",
              on ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {word}
          </button>
        );
      })}
    </div>
  );
}

function toggledItem(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((other) => other !== item) : [...list, item];
}

function SelectChoices<T>({
  field,
  rows,
  values,
  onChange,
}: {
  field: DataTableSelectFilterField<T>;
  rows: readonly T[];
  values: readonly string[];
  onChange: (values: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const counts = useMemo(() => computeSelectOptionCounts(rows, field), [rows, field]);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? field.options.filter((opt) => opt.label.toLowerCase().includes(needle)) : field.options;
  }, [field.options, query]);

  if (!field.options.length) {
    return <p className="px-2 py-1.5 text-xs text-muted-foreground">No options available.</p>;
  }
  return (
    <>
      {field.options.length > 7 ? (
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find…"
          aria-label={`Find ${field.label.toLowerCase()}`}
          autoComplete="off"
          spellCheck={false}
          className="mb-1 h-7 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-xs dark:bg-input/30"
        />
      ) : null}
      {shown.map((opt) => (
        <CheckOption
          key={opt.value}
          checked={values.includes(opt.value)}
          onToggle={() => onChange(toggledItem(values, opt.value))}
          icon={opt.icon}
          label={opt.label}
          hint={opt.hint}
          count={counts.get(opt.value) ?? 0}
        />
      ))}
      {!shown.length ? <p className="px-2 py-1.5 text-xs text-muted-foreground">No matches.</p> : null}
    </>
  );
}

function TextChoices({
  values,
  onChange,
  placeholder,
}: {
  values: readonly string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const value = text.trim();
    if (value && !values.includes(value)) onChange([...values, value]);
    setText("");
  };
  return (
    <div className="space-y-1.5 px-2 py-1">
      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={placeholder ?? "Type a value…"}
          autoComplete="off"
          spellCheck={false}
          className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-xs dark:bg-input/30"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="h-7 shrink-0 cursor-pointer rounded-md border border-border px-2 text-xs font-medium hover:bg-muted disabled:cursor-default disabled:opacity-40"
        >
          Add
        </button>
      </form>
      {values.length ? (
        <div className="flex flex-wrap gap-1">
          {values.map((val) => (
            <span key={val} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px]">
              <span className="max-w-44 truncate">{val}</span>
              <button
                type="button"
                aria-label={`Remove ${val}`}
                onClick={() => onChange(values.filter((other) => other !== val))}
                className="cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ChipEditor<T>({
  chip,
  field,
  rows,
  onChange,
  onRemove,
  onBack,
}: {
  chip: DataTableFilterChip;
  field: DataTableFilterField<T>;
  rows: readonly T[];
  onChange: (chip: DataTableFilterChip) => void;
  onRemove: () => void;
  onBack?: () => void;
}) {
  const Icon = field.icon;
  return (
    <div className="p-1.5">
      <div className="mb-1.5 flex items-center gap-1.5 border-b border-border px-1 pb-1.5">
        {onBack ? (
          <button
            type="button"
            aria-label="Back to fields"
            onClick={onBack}
            className="flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
          </button>
        ) : null}
        <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-xs font-medium">{field.label}</span>
        <button
          type="button"
          aria-label={`Remove ${field.label} filter`}
          title="Remove filter"
          onClick={onRemove}
          className="flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <div className="mb-1.5 px-1">
        <NotToggle not={!!chip.not} onChange={(not) => onChange({ ...chip, not })} words={fieldNotWords(field)} />
      </div>
      {field.type === "select" ? (
        <div className="max-h-60 overflow-y-auto">
          <SelectChoices
            field={field}
            rows={rows}
            values={chip.values ?? []}
            onChange={(values) => onChange({ ...chip, values })}
          />
        </div>
      ) : field.type === "period" ? (
        <div role="radiogroup" aria-label={field.label}>
          {DATA_TABLE_PERIODS.map((period: DataTablePeriod) => (
            <RadioOption
              key={period}
              checked={chip.within === period}
              onSelect={() => onChange({ ...chip, within: period })}
              label={DATA_TABLE_PERIOD_LABELS[period]}
            />
          ))}
        </div>
      ) : field.type === "text" ? (
        <TextChoices
          values={chip.values ?? []}
          onChange={(values) => onChange({ ...chip, values })}
          placeholder={field.placeholder}
        />
      ) : null}
    </div>
  );
}

/** Toolbar `Filter` button opening field selector and in-place condition editor. */
export function DataTableAddFilter<T>({
  fields,
  rows,
  chips,
  onAdd,
  onChange,
  onRemove,
  compact = false,
}: {
  fields: readonly DataTableFilterField<T>[];
  rows: readonly T[];
  chips: readonly DataTableFilterChip[];
  onAdd: (chip: DataTableFilterChip) => void;
  onChange: (chip: DataTableFilterChip) => void;
  onRemove: (id: string) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const fieldsById = useMemo(() => new Map(fields.map((field) => [field.id, field])), [fields]);
  const activeChip = addingId ? chips.find((candidate) => candidate.id === addingId) : undefined;
  const activeField = activeChip ? fieldsById.get(activeChip.fieldId) : undefined;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) return;
    if (activeChip && !isFilterChipComplete(activeChip, activeField)) {
      onRemove(activeChip.id);
    }
    setAddingId(null);
  };

  const full = chips.length >= MAX_CHIPS;
  if (!fields.length) return null;

  return (
    <FilterPopover
      open={open}
      onOpenChange={handleOpenChange}
      title="Add a filter"
      trigger={
        <button
          type="button"
          aria-label="Add a filter"
          disabled={full}
          title={full ? `At most ${MAX_CHIPS} filters` : compact ? "Filter" : undefined}
          className={cn(
            "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border text-xs text-slate-600 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default disabled:opacity-50 max-md:h-8 dark:text-slate-300",
            compact ? "w-9 justify-center [&_svg]:size-4" : "px-2",
          )}
        >
          <ListFilter className="size-3.5" aria-hidden="true" />
          {compact ? null : "Filter"}
        </button>
      }
    >
      {activeChip && activeField ? (
        <ChipEditor
          chip={activeChip}
          field={activeField}
          rows={rows}
          onChange={onChange}
          onRemove={() => {
            onRemove(activeChip.id);
            setAddingId(null);
          }}
          onBack={() => {
            if (!isFilterChipComplete(activeChip, activeField)) onRemove(activeChip.id);
            setAddingId(null);
          }}
        />
      ) : (
        <div role="menu" aria-label="Filter by" className="p-1">
          <p className="px-2 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
            Filter by
          </p>
          {fields.map((field) => {
            const Icon = field.icon;
            return (
              <button
                key={field.id}
                type="button"
                role="menuitem"
                className={OPTION_CLASS}
                onClick={() => {
                  const created = createFilterChip(field);
                  onAdd(created);
                  if (field.type === "boolean") handleOpenChange(false);
                  else setAddingId(created.id);
                }}
              >
                <Icon className="text-muted-foreground" aria-hidden="true" />
                {field.label}
              </button>
            );
          })}
        </div>
      )}
    </FilterPopover>
  );
}

function JoinWord({ join, onSwitch }: { join: DataTableFilterJoin; onSwitch: () => void }) {
  return (
    <button
      type="button"
      onClick={onSwitch}
      title={join === "and" ? "All of these must match. Switch to any" : "Any of these may match. Switch to all"}
      aria-label={join === "and" ? "and: switch to or" : "or: switch to and"}
      className="h-6 shrink-0 cursor-pointer rounded px-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground hover:bg-muted hover:text-foreground max-md:h-8"
    >
      {join}
    </button>
  );
}

function JoinSwitch({ join, onChange }: { join: DataTableFilterJoin; onChange: (join: DataTableFilterJoin) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="Combine filters"
      className="inline-flex h-6 shrink-0 overflow-hidden rounded-md border border-border max-md:h-8"
    >
      {(["and", "or"] as const).map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={join === value}
          title={value === "and" ? "Match all filters" : "Match any filter"}
          onClick={() => onChange(value)}
          className={cn(
            "cursor-pointer px-2 text-[10px] font-semibold uppercase tracking-[0.07em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 [&+button]:border-l [&+button]:border-border",
            join === value ? "bg-cyan-600/10 text-foreground dark:bg-cyan-400/10" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {value}
        </button>
      ))}
    </div>
  );
}

/** Active filter chips row with inline editing, `and`/`or` join toggle, and `Clear`. */
export function DataTableFilterChips<T>({
  fields,
  rows,
  join,
  chips,
  editing,
  onEditing,
  onJoin,
  onChange,
  onRemove,
  onClear,
}: {
  fields: readonly DataTableFilterField<T>[];
  rows: readonly T[];
  join: DataTableFilterJoin;
  chips: readonly DataTableFilterChip[];
  editing: string | null;
  onEditing: (id: string | null) => void;
  onJoin: (join: DataTableFilterJoin) => void;
  onChange: (chip: DataTableFilterChip) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const fieldsById = useMemo(() => new Map(fields.map((field) => [field.id, field])), [fields]);
  const validChips = useMemo(() => chips.filter((chip) => fieldsById.has(chip.fieldId)), [chips, fieldsById]);
  if (!validChips.length) return null;
  const other: DataTableFilterJoin = join === "and" ? "or" : "and";

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="Active filters">
      {validChips.map((chip, index) => {
        const field = fieldsById.get(chip.fieldId)!;
        const complete = isFilterChipComplete(chip, field);
        const words = formatFilterChipWords(chip, field);
        const Icon = field.icon;
        const text = complete ? [words.lead, words.values].filter(Boolean).join(" ") : `${field.label}: choose…`;
        return (
          <span key={chip.id} className="contents">
            {index > 0 ? <JoinWord join={join} onSwitch={() => onJoin(other)} /> : null}
            <span
              className={cn(
                "inline-flex h-6 min-w-0 max-w-full items-stretch overflow-hidden rounded-md border text-[11px] max-md:h-8 max-md:text-xs",
                complete
                  ? "border-cyan-600/40 bg-cyan-600/[0.06] dark:border-cyan-400/40 dark:bg-cyan-400/[0.06]"
                  : "border-dashed border-muted-foreground/60",
              )}
            >
              <FilterPopover
                open={editing === chip.id}
                onOpenChange={(open) => {
                  onEditing(open ? chip.id : null);
                  if (!open && !isFilterChipComplete(chip, field)) onRemove(chip.id);
                }}
                title={`Edit filter: ${text}`}
                trigger={
                  <button
                    type="button"
                    title={`${text}. Edit`}
                    className="flex min-w-0 cursor-pointer items-center gap-1 pr-1 pl-1.5 text-slate-600 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 dark:text-slate-300"
                  >
                    <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {complete ? (
                      <span className="min-w-0 truncate">
                        {words.lead ? <span className="text-muted-foreground">{words.lead} </span> : null}
                        <span className="font-medium text-foreground">{words.values}</span>
                      </span>
                    ) : (
                      <span className="min-w-0 truncate text-muted-foreground">{text}</span>
                    )}
                  </button>
                }
              >
                <ChipEditor chip={chip} field={field} rows={rows} onChange={onChange} onRemove={() => onRemove(chip.id)} />
              </FilterPopover>
              <button
                type="button"
                aria-label={`Remove filter ${text}`}
                title="Remove"
                onClick={() => onRemove(chip.id)}
                className="flex cursor-pointer items-center border-l border-inherit px-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </span>
          </span>
        );
      })}
      {validChips.length > 1 ? <JoinSwitch join={join} onChange={onJoin} /> : null}
      <button
        type="button"
        onClick={onClear}
        className="ml-1 h-6 shrink-0 cursor-pointer rounded px-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground max-md:h-8"
      >
        Clear
      </button>
    </div>
  );
}
