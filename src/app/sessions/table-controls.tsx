/**
 * The session table's toolbar controls (SessionTable.tsx): the search, the view switch (Table, Tree, Timeline: icons
 * and words on a desktop), the Table's kind switch (All, Sub-agents), the order as a menu for the views without column
 * headers (a dropdown on a desktop, a sheet on a phone, which opens from the caption under the toolbar), and the
 * timeline's range.
 */
import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowDownWideNarrow, ArrowUp, Check, ChartGantt, ChevronDown, ListTree, Rows3 } from "lucide-react";
import { DataTableSearch } from "@/components/ui/data-table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useKeyboardFocusBack } from "@/app/sidebar/menu";
import { SESSION_TABLE_FIRST_DIRECTION, SESSION_TABLE_SORTS, type SessionTableDirection, type SessionTableKind, type SessionTableSort, type SessionTableView, type SessionTimelineRange } from "../../../shared/session-table";

/** A segmented control's frame and its segments. */
const SEGMENTS = "inline-flex h-7 shrink-0 overflow-hidden rounded-md border border-border text-xs max-md:h-8";
const segment = (on: boolean) =>
  cn(
    "inline-flex cursor-pointer items-center gap-1.5 px-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 [&+button]:border-l [&+button]:border-border [&_svg]:size-3.5",
    on ? "bg-muted font-medium text-foreground" : "text-slate-600 hover:text-foreground dark:text-slate-300",
  );

const VIEWS: ReadonlyArray<{ id: SessionTableView; label: string; title: string; icon: ReactNode }> = [
  { id: "table", label: "Table", title: "Table: every column, sub-agents under the sessions that started them", icon: <Rows3 aria-hidden="true" /> },
  { id: "tree", label: "Tree", title: "Tree: conversations with their sub-agents on the tree's lines", icon: <ListTree aria-hidden="true" /> },
  { id: "timeline", label: "Timeline", title: "Timeline: the tree with each session's runs over time", icon: <ChartGantt aria-hidden="true" /> },
];

/** Table, Tree or Timeline (a desktop's: a phone shows the Tree). */
export function ViewSwitch({ value, onChange }: { value: SessionTableView; onChange: (view: SessionTableView) => void }) {
  return (
    <div role="radiogroup" aria-label="View" className={SEGMENTS}>
      {VIEWS.map((view) => (
        <button key={view.id} type="button" role="radio" aria-checked={value === view.id} aria-label={view.label} title={view.title} onClick={() => onChange(view.id)} className={segment(value === view.id)}>
          {view.icon}
          {view.label}
        </button>
      ))}
    </div>
  );
}

const KINDS: ReadonlyArray<{ id: SessionTableKind; label: string; title: string }> = [
  { id: "all", label: "All", title: "Every session, sub-agents under the sessions that started them" },
  { id: "sub", label: "Sub-agents", title: "Sub-agents only, as a flat list: sessions another session started" },
];

/** Which sessions the Table shows: All (the tree) or Sub-agents (the flat list), apart from the filters. */
export function KindSwitch({ value, onChange }: { value: SessionTableKind; onChange: (kind: SessionTableKind) => void }) {
  return (
    <div role="radiogroup" aria-label="Which sessions" className={SEGMENTS}>
      {KINDS.map((kind) => (
        <button key={kind.id} type="button" role="radio" aria-checked={value === kind.id} title={kind.title} onClick={() => onChange(kind.id)} className={segment(value === kind.id)}>
          {kind.label}
        </button>
      ))}
    </div>
  );
}

const RANGES: ReadonlyArray<{ id: SessionTimelineRange; label: string; title: string }> = [
  { id: "24h", label: "24 h", title: "The last 24 hours" },
  { id: "2d", label: "2 d", title: "The last 2 days" },
  { id: "7d", label: "7 d", title: "The last 7 days" },
  { id: "fit", label: "Fit", title: "From the earliest of the rows shown to now" },
];

/** The timeline's range; `ranges` the ones it offers (the sidebar card's: 24 h, 2 d and 7 d), `compact` its card size. */
export function RangeSwitch<R extends SessionTimelineRange>({
  value,
  onChange,
  ranges,
  compact = false,
}: {
  value: R;
  onChange: (range: R) => void;
  ranges?: readonly R[];
  compact?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Time range" className={cn(SEGMENTS, compact && "h-6 text-[11px] max-md:h-6")}>
      {RANGES.filter((range) => !ranges || (ranges as readonly SessionTimelineRange[]).includes(range.id)).map((range) => (
        <button key={range.id} type="button" role="radio" aria-checked={value === range.id} title={range.title} onClick={() => onChange(range.id as R)} className={cn(segment(value === range.id), compact && "px-1.5")}>
          {range.label}
        </button>
      ))}
    </div>
  );
}

/** The search: what is typed applies after a pause; Escape clears it. `label` says where it looks. On a phone it has
 * a line of its own and 16 px text (so that iOS doesn't zoom in). */
export function SearchField({ value, onChange, label, phone = false }: { value: string; onChange: (value: string) => void; label: string; phone?: boolean }) {
  return (
    <DataTableSearch
      value={value}
      onChange={onChange}
      placeholder="Search sessions"
      ariaLabel={label}
      phone={phone}
      className={phone ? undefined : "flex-[1_1_14rem] sm:max-w-80"}
    />
  );
}

/** The orders' names, as the menu and the caption say them. */
export const SORT_LABEL: Record<SessionTableSort, string> = { activity: "Last active", created: "Created", name: "Name", status: "Status", project: "Project", branch: "Branch" };

/** Each order's two directions in words: the latest first for times, from A for names, from Asking for the status. */
const DIRECTION_LABEL: Record<SessionTableSort, Record<SessionTableDirection, string>> = {
  activity: { desc: "Latest first", asc: "Earliest first" },
  created: { desc: "Newest first", asc: "Oldest first" },
  name: { asc: "A to Z", desc: "Z to A" },
  status: { asc: "Asking first", desc: "Idle first" },
  project: { asc: "A to Z", desc: "Z to A" },
  branch: { asc: "A to Z", desc: "Z to A" },
};

/** The order a menu offers: the orders, then the direction. */
type SortProps = { sort: SessionTableSort; direction: SessionTableDirection; onChange: (sort: SessionTableSort, direction: SessionTableDirection) => void; project: boolean };

/** The orders the page offers: Project only on All sessions. */
const sortsOf = (project: boolean) => SESSION_TABLE_SORTS.filter((sort) => !(project && sort === "project"));

/** The order as a desktop's menu (the Tree's and the Timeline's, which have no column headers). */
export function SortMenu({ sort, direction, onChange, project }: SortProps) {
  const focusBack = useKeyboardFocusBack();
  const Arrow = direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <DropdownMenu onOpenChange={(open) => open && focusBack.opened()}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={`Order: ${SORT_LABEL[sort]}, ${DIRECTION_LABEL[sort][direction].toLowerCase()}`}
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border px-2 text-xs text-slate-600 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 dark:text-slate-300"
        >
          <ArrowDownWideNarrow className="size-3.5" aria-hidden="true" />
          {SORT_LABEL[sort]}
          <Arrow className="size-3 text-muted-foreground" aria-label={DIRECTION_LABEL[sort][direction]} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52" {...focusBack.content} onCloseAutoFocus={focusBack.onCloseAutoFocus}>
        <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">Order by</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={(value) => onChange(value as SessionTableSort, value === sort ? direction : SESSION_TABLE_FIRST_DIRECTION[value as SessionTableSort])}>
          {sortsOf(project).map((option) => (
            <DropdownMenuRadioItem key={option} value={option} className="text-xs">
              {SORT_LABEL[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={direction} onValueChange={(value) => onChange(sort, value as SessionTableDirection)}>
          {(SESSION_TABLE_FIRST_DIRECTION[sort] === "desc" ? (["desc", "asc"] as const) : (["asc", "desc"] as const)).map((option) => (
            <DropdownMenuRadioItem key={option} value={option} className="text-xs">
              {DIRECTION_LABEL[sort][option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The order on a phone: the caption's control (Last active ↓), which opens a sheet with the orders and the
 * direction. */
export function SortSheetControl({ sort, direction, onChange, project }: SortProps) {
  const [open, setOpen] = useState(false);
  const Arrow = direction === "asc" ? ArrowUp : ArrowDown;
  const option = (selected: boolean, label: string, onSelect: () => void) => (
    <button
      key={label}
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      onClick={onSelect}
      className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-left text-[15px] hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
    >
      <Check className={cn("size-4 shrink-0", selected ? "text-foreground" : "invisible")} aria-hidden="true" />
      {label}
    </button>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Order: ${SORT_LABEL[sort]}, ${DIRECTION_LABEL[sort][direction].toLowerCase()}. Change it`}
        className="-mr-1 inline-flex h-8 cursor-pointer items-center gap-0.5 rounded-md px-1 text-xs font-medium text-slate-600 hover:bg-muted dark:text-slate-300"
      >
        {SORT_LABEL[sort]}
        <Arrow className="size-3.5" aria-hidden="true" />
        <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
      </button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerTitle className="px-4 pt-2 text-base">Order</DrawerTitle>
          <DrawerDescription className="sr-only">How the conversations and the sub-agents of each are ordered</DrawerDescription>
          <div className="max-h-[70dvh] overflow-y-auto px-2 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div role="menu" aria-label="Order by">
              {sortsOf(project).map((choice) =>
                option(choice === sort, SORT_LABEL[choice], () => {
                  onChange(choice, choice === sort ? direction : SESSION_TABLE_FIRST_DIRECTION[choice]);
                  setOpen(false);
                }),
              )}
            </div>
            <div role="separator" className="mx-3 my-1 h-px bg-border" />
            <div role="menu" aria-label="Direction">
              {(SESSION_TABLE_FIRST_DIRECTION[sort] === "desc" ? (["desc", "asc"] as const) : (["asc", "desc"] as const)).map((choice) =>
                option(choice === direction, DIRECTION_LABEL[sort][choice], () => {
                  onChange(sort, choice);
                  setOpen(false);
                }),
              )}
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
