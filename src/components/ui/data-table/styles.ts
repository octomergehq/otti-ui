/**
 * Shared visual tokens for the unified DataTable system, modeled on `/sessions`
 * (`SessionTable.tsx`). Every table in the app and admin console builds from
 * these primitives so density, contrast, selection tint, sticky headers, and
 * keyboard focus rings stay identical across the product.
 */

export const DATA_TABLE_FRAME_CLASS =
  "@container/table relative overflow-clip rounded-[10px] border border-border bg-background";

export const DATA_TABLE_HEADER_GROUP_CLASS =
  "sticky top-0 z-[3] border-b border-border bg-background/95 backdrop-blur";

export const DATA_TABLE_HEADER_ROW_CLASS =
  "flex h-8 items-center gap-2.5 px-2.5 text-[10px] font-semibold text-muted-foreground";

export const DATA_TABLE_ROW_CLASS =
  "group/row relative flex min-w-0 select-none items-center gap-2.5 border-t border-border px-2.5 text-xs outline-none first:border-t-0 hover:bg-muted data-[menu=open]:bg-muted data-[selected=true]:bg-cyan-600/[0.06] dark:data-[selected=true]:bg-cyan-400/[0.06] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60";

/** Muted text inside a row that steps up to 4.5:1 contrast on hover/select/open menu. */
export const DATA_TABLE_QUIET_TEXT_CLASS =
  "text-muted-foreground group-hover/row:text-slate-600 dark:group-hover/row:text-slate-300 group-data-[selected=true]/row:text-slate-600 dark:group-data-[selected=true]/row:text-slate-300 group-data-[menu=open]/row:text-slate-600 dark:group-data-[menu=open]/row:text-slate-300";

export const DATA_TABLE_SELECT_CELL_CLASS = "flex w-6 shrink-0 items-center justify-center";

export const DATA_TABLE_CHECKBOX_CLASS =
  "size-3.5 rounded-[3px] border-muted-foreground/50 shadow-none [&_svg]:size-3";

/** Sticky header height in pixels, used to keep keyboard-scrolled rows clear of the header. */
export const DATA_TABLE_HEADER_HEIGHT_PX = 32;

/** Bounded vertical scroll presets for tables. */
export const DATA_TABLE_MAX_HEIGHT = {
  /** Multi-table pages (e.g. Archived Branches + Suggestions, put-away sections). */
  compact: "max-h-[min(50vh,28rem)]",
  /** Standard data table height. */
  default: "max-h-[min(64vh,38rem)]",
  /** Primary page tables (e.g. Project Branches, Archived Sessions). */
  tall: "max-h-[min(72vh,46rem)]",
  /** Unbounded: scrolls with the surrounding page container (e.g. `/sessions`). */
  none: "",
} as const;

export type DataTableMaxHeightPreset = keyof typeof DATA_TABLE_MAX_HEIGHT;
export type DataTableMaxHeight = DataTableMaxHeightPreset | (string & {});

export function resolveMaxHeight(maxHeight: DataTableMaxHeight = "default"): { bounded: boolean; className: string } {
  if (maxHeight === "none" || maxHeight === "") return { bounded: false, className: "" };
  if (maxHeight in DATA_TABLE_MAX_HEIGHT) {
    const className = DATA_TABLE_MAX_HEIGHT[maxHeight as DataTableMaxHeightPreset];
    return { bounded: className.length > 0, className };
  }
  return { bounded: true, className: maxHeight };
}
