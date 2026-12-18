/**
 * Links to the session table: its page's address can carry what the table shows, in the parameters of
 * `getSessionTable` (contract.ts): `filter` (the filter's JSON, `formatSessionTableFilter`), `kind`, `whose`,
 * `search`, `sort` and `direction`, as in `/sessions?filter={"join":"and","conditions":[{"field":"family","values":[…]}]}`,
 * and the page's own `view` (Table, Tree, Timeline).
 *
 * A link shows the table as it says. What decides which sessions show and the link doesn't name is the table's
 * default (all sessions, everyone's, no filter, no search); the order, which shows the same sessions, stays the one
 * chosen on the device unless the link names one, and so do the view and the groups opened. `kind=main` (Main, before
 * the tree) reads as All. The table applies a link when its page opens with one or when one opens while it shows,
 * keeps it as it keeps any change (table-state.ts) and takes it out of the address, so that a reload or Back shows
 * what was chosen since. Only the table of the page the link names applies it: followed from another table's page (a
 * project's Sessions page to All sessions), the page being left reads the link's address until the next one opens, and
 * leaves it alone (`usePageLocation`).
 */
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { readableQuery } from "@/app/replace-address";
import {
  formatSessionTableFilter,
  parseSessionTableFilter,
  SESSION_TABLE_SEARCH_MAX_LENGTH,
  SESSION_TABLE_SORTS,
  SESSION_TABLE_VIEWS,
  type SessionTableDirection,
  type SessionTableFilter,
  type SessionTableKind,
  type SessionTableSort,
  type SessionTableView,
} from "../../../shared/session-table";

/** The address's parameters a link sets: `getSessionTable`'s names, and the page's view. */
export const TABLE_LINK_PARAMS = ["filter", "kind", "whose", "search", "sort", "direction", "view"] as const;

/** What a link shows. */
export type TableLink = {
  filter: SessionTableFilter | null;
  kind: SessionTableKind;
  /** `all`, `mine`, or `team:<slug>`, as the sidebar's Whose. */
  whose: string;
  search: string;
  /** The order, where the link names one. */
  sort?: SessionTableSort;
  direction?: SessionTableDirection;
  /** The view, where the link names one (a phone shows the Tree whatever it names). */
  view?: SessionTableView;
};

/**
 * What an address's query asks the table to show; null where it names none of the table's parameters. A part it
 * names wrongly (a filter that doesn't read, an unknown kind) is the default.
 */
export function readTableLink(search: string): TableLink | null {
  const params = new URLSearchParams(search);
  if (!TABLE_LINK_PARAMS.some((key) => params.has(key))) return null;
  const filter = parseSessionTableFilter(params.get("filter") ?? undefined);
  const kind = params.get("kind");
  const whose = params.get("whose");
  const sort = params.get("sort");
  const direction = params.get("direction");
  const view = params.get("view");
  return {
    filter: filter.ok ? filter.filter : null,
    // All (the tree) or Sub-agents (the flat list); Main, before the tree, reads as All.
    kind: kind === "sub" ? "sub" : "all",
    whose: whose === "mine" || whose?.startsWith("team:") ? whose : "all",
    search: (params.get("search") ?? "").slice(0, SESSION_TABLE_SEARCH_MAX_LENGTH),
    ...(SESSION_TABLE_SORTS.includes(sort as SessionTableSort) ? { sort: sort as SessionTableSort } : {}),
    ...(direction === "asc" || direction === "desc" ? { direction } : {}),
    ...(SESSION_TABLE_VIEWS.includes(view as SessionTableView) ? { view: view as SessionTableView } : {}),
  };
}

/** A link to All sessions, or to a project's Sessions page (`project`), that shows what `link` names. */
export function sessionTableHref(link: Partial<TableLink>, project?: string): string {
  const params = new URLSearchParams();
  const filter = formatSessionTableFilter(link.filter ?? null);
  if (filter) params.set("filter", filter);
  // The defaults go too where nothing else is named, so that the address is a link.
  if ((link.kind && link.kind !== "all") || !filter) params.set("kind", link.kind ?? "all");
  if (link.whose && link.whose !== "all") params.set("whose", link.whose);
  if (link.search?.trim()) params.set("search", link.search.trim());
  if (link.sort) params.set("sort", link.sort);
  if (link.direction) params.set("direction", link.direction);
  if (link.view) params.set("view", link.view);
  const path = (project ? resolveRoutePath(APP_ROUTE_PATHS.projectSessions, { projectId: project }) : null) ?? APP_ROUTE_PATHS.sessions;
  return `${path}${readableQuery(params)}`;
}

/** All sessions showing a session with its sub-agents at any depth (`family`): the sub-agents menus' Open in All sessions,
 * and in the Timeline view (`view`) the card's Open in Timeline. */
export function sessionFamilyHref(sessionId: string, view?: SessionTableView): string {
  return sessionTableHref({ filter: { join: "and", conditions: [{ field: "family", values: [sessionId] }] }, view });
}

/** All sessions showing a project's sessions (its chip): a project's Manage in All sessions in the sidebar. */
export function projectTableHref(projectId: string): string {
  return sessionTableHref({ filter: { join: "and", conditions: [{ field: "project", values: [projectId] }] } });
}
