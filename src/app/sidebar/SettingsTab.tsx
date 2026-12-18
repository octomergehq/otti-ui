/**
 * The Settings sidebar tab: Settings' navigation lives here, not in a sidebar of SettingsLayout's own, so Settings
 * never renders double sidebars. Lists Overview (`/settings`) and every visible Settings group (`Agents`, `Machines`,
 * `Account`, `Developer`) with `/` search filtering and keyboard navigation matching ProjectsTab and TeamsTab.
 *
 * Reads only cached `getSettings` (gated on `active`) and `authClient.useSession()`, so it polls nothing.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate } from "@richie-router/react";
import { LayoutGrid, Search, X, type LucideIcon } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useVisibleSettingsGroups, type SettingsGroup, type SettingsPath } from "@/app/settings/settings-sections";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ListCaption, ROW_FRAME } from "./row-parts";
import { SELECTED_ROW, TONE } from "./tones";
import { useRowsKeyboard } from "./tree-keyboard";

type SettingsTarget = typeof APP_ROUTE_PATHS.settings | SettingsPath;

type SettingsRow = {
  id: string;
  title: string;
  to: SettingsTarget;
  icon: LucideIcon;
  match: (current: string) => boolean;
};

type SettingsDisplayGroup = {
  id: string;
  title: string | null;
  items: SettingsRow[];
};

const OVERVIEW_KEYWORDS = ["profile", "status"] as const;

/**
 * Match quality for a settings row against a lowercased, trimmed query (lower is better; `null` = no match).
 * Title matches (exact → prefix → word-start → substring) always outrank group-title matches and hidden
 * summary/keyword matches so typing e.g. `git` puts **Git** ahead of **Sign-in methods** ("Google, Apple and GitHub").
 */
export function settingsSearchRank(
  { title, summary, groupTitle, keywords }: { title: string; summary?: string; groupTitle?: string | null; keywords?: readonly string[] },
  trimmedLowerQuery: string,
): number | null {
  if (!trimmedLowerQuery) return 0;
  const titleLower = title.toLowerCase();
  if (titleLower === trimmedLowerQuery) return 0;
  if (titleLower.startsWith(trimmedLowerQuery)) return 1;
  if (titleLower.split(/[^a-z0-9]+/).some((word) => word.startsWith(trimmedLowerQuery))) return 2;
  if (titleLower.includes(trimmedLowerQuery)) return 3;
  if (groupTitle && groupTitle.toLowerCase().includes(trimmedLowerQuery)) return 4;
  if (summary && summary.toLowerCase().includes(trimmedLowerQuery)) return 5;
  if (keywords?.some((keyword) => keyword.includes(trimmedLowerQuery))) return 5;
  return null;
}

/**
 * Filters and ranks Overview + visible Settings groups for `SettingsTab`.
 * When `query` is blank, preserves the natural group and page order; when searching, ranks items within each
 * matching section and ranks sections by their best match so the top visible row (and Enter target) is always
 * the strongest match.
 */
export function filterSettingsSections(groups: readonly SettingsGroup[], query: string): SettingsDisplayGroup[] {
  const trimmed = query.trim().toLowerCase();
  const ranked: Array<{ section: SettingsDisplayGroup; bestRank: number; order: number }> = [];
  let order = 0;

  const overviewRank = settingsSearchRank({ title: "Overview", keywords: OVERVIEW_KEYWORDS }, trimmed);
  if (overviewRank !== null) {
    ranked.push({
      bestRank: overviewRank,
      order: order++,
      section: {
        id: "overview",
        title: null,
        items: [
          {
            id: "overview",
            title: "Overview",
            to: APP_ROUTE_PATHS.settings,
            icon: LayoutGrid,
            match: (path) => path === APP_ROUTE_PATHS.settings,
          },
        ],
      },
    });
  }

  for (const group of groups) {
    const matchedPages: Array<{ item: SettingsRow; rank: number; pageOrder: number }> = [];
    for (let pageOrder = 0; pageOrder < group.pages.length; pageOrder++) {
      const page = group.pages[pageOrder]!;
      const rank = settingsSearchRank({ title: page.title, summary: page.summary, groupTitle: group.title }, trimmed);
      if (rank === null) continue;
      matchedPages.push({
        rank,
        pageOrder,
        item: {
          id: page.id,
          title: page.title,
          to: page.path,
          icon: page.icon,
          match: (path) => path === page.path || path.startsWith(`${page.path}/`),
        },
      });
    }
    if (matchedPages.length > 0) {
      if (trimmed) {
        matchedPages.sort((a, b) => a.rank - b.rank || a.pageOrder - b.pageOrder);
      }
      ranked.push({
        bestRank: matchedPages[0]!.rank,
        order: order++,
        section: {
          id: group.id,
          title: group.title,
          items: matchedPages.map((entry) => entry.item),
        },
      });
    }
  }

  if (trimmed) {
    ranked.sort((a, b) => a.bestRank - b.bestRank || a.order - b.order);
  }
  return ranked.map((entry) => entry.section);
}

function takesText(element: HTMLElement): boolean {
  if (element.isContentEditable) return true;
  if (element.matches("textarea, select, [role=textbox], [role=combobox], [role=searchbox]")) return true;
  return element.matches("input") && !element.matches("[type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=range], [type=color], [type=file]");
}

const OVERLAY = '[role=dialog]:not([aria-label="Sidebar"]), [role=alertdialog], [role=menu], [role=listbox]';

export function SettingsTab({ active, onNavigate }: { active: boolean; onNavigate: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const groups = useVisibleSettingsGroups(active);
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const listId = useId();

  const current = location.pathname.replace(/\/+$/, "") || "/";

  const sections = useMemo<SettingsDisplayGroup[]>(() => filterSettingsSections(groups, query), [groups, query]);

  const flatItems = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const rowKeys = useMemo(() => flatItems.map((item) => item.id), [flatItems]);
  const selectedKey = flatItems.find((item) => item.match(current))?.id;
  const keyboard = useRowsKeyboard(rowKeys, selectedKey);

  // `/` focuses the search box while the Settings tab is active.
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (takesText(target) || target.closest(OVERLAY))) return;
      event.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active]);

  const firstRow = () => tree.current?.querySelector<HTMLElement>("[data-list-row]") ?? null;
  const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const first = flatItems[0];
      if (first) {
        onNavigate();
        navigate({ to: first.to });
      }
    } else if (event.key === "ArrowDown") {
      const row = firstRow();
      if (!row) return;
      event.preventDefault();
      row.focus();
    } else if (event.key === "Escape") {
      if (!query) return field.current?.blur();
      event.preventDefault();
      setQuery("");
    }
  };
  const onTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowUp" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.target === firstRow()) {
      event.preventDefault();
      field.current?.focus();
      return;
    }
    keyboard.onKeyDown(event);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border px-3 py-3">
        <div
          className={cn(
            "flex h-[34px] min-w-0 items-center gap-1.5 rounded-[7px] border bg-background px-2.5 transition-[border-color,box-shadow] max-md:h-11",
            "focus-within:border-cyan-600/60 focus-within:ring-[3px] focus-within:ring-cyan-600/15 dark:focus-within:border-cyan-400/60 dark:focus-within:ring-cyan-400/15",
            query ? "border-cyan-600/60 dark:border-cyan-400/60" : "border-border",
          )}
        >
          <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={field}
            type="text"
            role="searchbox"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onFieldKeyDown}
            placeholder="Find a setting"
            aria-label="Find a setting"
            aria-controls={listId}
            aria-keyshortcuts="/"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-[11.5px]"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear"
              title="Clear (Escape)"
              onClick={() => {
                setQuery("");
                field.current?.focus();
              }}
              className="-mr-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:size-7"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : (
            <kbd aria-hidden="true" className="hidden h-3.5 shrink-0 items-center rounded border border-border px-1 font-sans text-[10px] leading-none text-muted-foreground md:inline-flex">
              /
            </kbd>
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] scrollbar-thin scrollbar-track-transparent scrollbar-thumb-muted-foreground/20 hover:scrollbar-thumb-muted-foreground/30">
        {flatItems.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground" role="status">
            No setting matches “{query.trim()}”.{" "}
            <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setQuery("")}>
              Clear
            </Button>
          </div>
        ) : (
          <nav ref={tree} id={listId} aria-label="Settings" onKeyDown={onTreeKeyDown} className="space-y-3">
            {sections.map((section) => (
              <div key={section.id} className="space-y-0.5">
                {section.title ? (
                  <ListCaption className="mb-1 h-6 pl-2">{section.title}</ListCaption>
                ) : null}
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const activeItem = item.match(current);
                  return (
                    <Link
                      key={item.id}
                      to={item.to}
                      onClick={onNavigate}
                      aria-current={activeItem ? "page" : undefined}
                      tabIndex={keyboard.tabStopKey === item.id ? 0 : -1}
                      data-list-row=""
                      data-row-key={item.id}
                      data-selected={activeItem || undefined}
                      onFocus={() => keyboard.onRowFocus(item.id)}
                      className={cn(
                        ROW_FRAME,
                        "h-8 gap-2.5 px-2 text-[12.5px] transition-colors max-md:h-11 max-md:text-sm",
                        activeItem ? cn(SELECTED_ROW, "font-medium", TONE.t1) : "text-foreground/90",
                      )}
                    >
                      <Icon className={cn("size-4 shrink-0", activeItem ? TONE.live : "text-muted-foreground")} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{item.title}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
