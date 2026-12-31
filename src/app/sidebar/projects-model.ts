/**
 * All projects' lines (ProjectsTab.tsx): what `getProjects` returned, laid out as one flat sequence, which the tab renders in order
 * and the keyboard walks.
 *
 * - **Recent** (the default): the pinned projects in the pin order, under "Pinned"; then the others by their latest
 *   session activity (`updatedAt`, getProjects), under "This week" (the last seven days) and "Earlier".
 * - **Name**: the pinned projects as above, then the others by name, under "Projects".
 * - Then the archived projects, a group closed until opened, with "All archived work…"; New project last.
 * - **Finding a project**: while a name is looked for, the projects whose name or repository's name holds it, in the
 *   order, without groups, the archived ones after the others; the footer says how many of all match.
 */
import { groupIndicatorKind, sessionExecutionOf, type SessionExecutionWire, type SessionIndicatorKind } from "../../../shared/session-execution";
import type { ListProject } from "./ProjectRow";

export type ProjectsOrder = "recent" | "name";

/** A project as the tab reads it from `getProjects`. */
export type TabProject = ListProject & {
  /** Its latest session activity, else when it last changed (getProjects). */
  updatedAt: string;
  execution?: SessionExecutionWire;
  /** The sessions whose status marks it, each with its execution. */
  activeSessions?: ReadonlyArray<{ id: string; execution: SessionExecutionWire }>;
  /** It holds a main chat the user hasn't seen, or one with something for them to do. */
  unseen?: boolean;
  todo?: boolean;
};

/** Where a name looked for is in a project's name or its repository's: its start and end, for the line to set it apart. */
export type Hit = { start: number; end: number };
/** What a search found of a project: the part of its name, or, where only its repository's name holds what was typed,
 * the part of that, which the line then shows after the project's name. */
export type Found = { in: "name"; hit: Hit } | { in: "repository"; repository: string; hit: Hit };

export type ProjectsRow =
  | { kind: "caption"; key: string; text: string; count?: number }
  | { kind: "project"; key: string; project: TabProject; label: string; found: Found | null; calm: boolean; pinned: boolean }
  | { kind: "archived"; key: string; open: boolean; count: number }
  | { kind: "archived-project"; key: string; parentKey?: string; project: TabProject; label: string; found: Found | null }
  | { kind: "all-archived"; key: string; parentKey: string }
  | { kind: "new-project"; key: string; button: boolean };

export type ProjectsModel = {
  rows: ProjectsRow[];
  /** While a name is looked for: how many projects match, of all of them ("3 of 36 projects"). */
  found: { shown: number; total: number } | null;
  /** Why the tab lists no project: the account has none, or none matches the name looked for. */
  empty: "no-projects" | "no-match" | null;
  /** The first project the tab lists while a name is looked for: Enter in the field opens it. */
  first: TabProject | null;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** "This week": the last seven days, as far as a line says its time as an age (`6d`). */
const WEEK = 7 * DAY;
/** Within about ten months a date needs no year ("Nov 10"); older ones say their year alone. */
const DATE_WITHOUT_YEAR = 300 * DAY;

const timeOf = (at: string) => {
  const time = Date.parse(at);
  return Number.isNaN(time) ? 0 : time;
};

/** Whether a project was last active in the last seven days. */
export function activeThisWeek(project: Pick<TabProject, "updatedAt">, now: Date): boolean {
  return now.getTime() - timeOf(project.updatedAt) < WEEK;
}

/** When a project was last active, as its line says it: `now`, `12m`, `2h`, `1d`, then a date (`Nov 10`), or a year
 * for one more than about ten months ago. */
export function projectAge(at: string, now: Date): string {
  const time = Date.parse(at);
  if (Number.isNaN(time)) return "";
  const age = Math.max(0, now.getTime() - time);
  if (age < MINUTE) return "now";
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h`;
  if (age < WEEK) return `${Math.floor(age / DAY)}d`;
  const date = new Date(time);
  return age < DATE_WITHOUT_YEAR ? date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : String(date.getFullYear());
}

/** The same in words, for assistive technology: "active 2 hours ago". */
export function projectAgeWords(at: string, now: Date): string {
  const time = Date.parse(at);
  if (Number.isNaN(time)) return "";
  const age = Math.max(0, now.getTime() - time);
  const ago = (count: number, unit: string) => `active ${count} ${unit}${count === 1 ? "" : "s"} ago`;
  if (age < MINUTE) return "active just now";
  if (age < HOUR) return ago(Math.floor(age / MINUTE), "minute");
  if (age < DAY) return ago(Math.floor(age / HOUR), "hour");
  if (age < WEEK) return ago(Math.floor(age / DAY), "day");
  const date = new Date(time);
  return age < DATE_WITHOUT_YEAR ? `active on ${date.toLocaleDateString(undefined, { month: "long", day: "numeric" })}` : `active in ${date.getFullYear()}`;
}

/** Kinds of work in progress (a session's `groupIndicatorKind`), as the list's closed projects count "running". */
const WORKING: ReadonlySet<SessionIndicatorKind> = new Set(["running", "pausing", "maintenancePausing", "starting", "recovering", "stopping"]);
const ASKING: ReadonlySet<SessionIndicatorKind> = new Set(["question", "questionRunning"]);

/**
 * What a project's line shows in its last place of the user's own work (as a closed project's row in the
 * session list shows it): a question first, then work, then something unseen; an archive under way instead of all of
 * them. `unseen` says whether the unseen mark may show at all: the tab passes false while the user has nothing
 * unseen (the bell's count), which is fresher than the project's own flag after a chat is seen.
 */
export function projectMark(project: TabProject, unseen: boolean): "archiving" | "asking" | "todo" | "working" | "unseen" | null {
  if (project.archive?.status === "pending") return "archiving";
  const sessions = project.activeSessions ?? (project.execution ? [{ id: project.id, execution: project.execution }] : []);
  const kinds = sessions.map((session) => groupIndicatorKind(sessionExecutionOf(session)));
  if (kinds.some((kind) => ASKING.has(kind))) return "asking";
  if (project.todo) return "todo";
  if (kinds.some((kind) => WORKING.has(kind))) return "working";
  return unseen && project.unseen ? "unseen" : null;
}

/** A name looked for, as the tab compares it: trimmed, in lower case. */
export const normalizeQuery = (query: string) => query.trim().toLocaleLowerCase();

/** The project whose page shows (`/project/<id>` and the pages under it: Branches, Settings), or null. New project's
 * page (`/project/new`) is no project's. */
export function projectOfPath(pathname: string): string | null {
  const match = /^\/project\/([^/]+)(?:\/|$)/.exec(pathname);
  if (!match || match[1] === "new") return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return match[1]!;
  }
}

/** Whether a project holds the name looked for in its name or its repository's name, and which part of either its line
 * shows. */
function matchProject(project: TabProject, label: string, query: string): { match: boolean; found: Found | null } {
  const at = (text: string) => text.toLocaleLowerCase().indexOf(query);
  const inLabel = at(label);
  if (inLabel >= 0) return { match: true, found: { in: "name", hit: { start: inLabel, end: inLabel + query.length } } };
  // Its repository's name, where that is another than its own (a project without a remote has its own name there).
  const repository = project.name.trim();
  const inRepository = repository && repository !== label ? at(repository) : -1;
  if (inRepository >= 0) return { match: true, found: { in: "repository", repository, hit: { start: inRepository, end: inRepository + query.length } } };
  return { match: false, found: null };
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export function buildProjectsModel(input: {
  /** The live projects (an archive under way included), in any order. */
  live: readonly TabProject[];
  /** The pinned ones among them, in the pin order. */
  pinned: readonly TabProject[];
  archived: readonly TabProject[];
  order: ProjectsOrder;
  /** The name looked for, as typed. */
  query: string;
  archivedOpen: boolean;
  /** A project's name (`projectDisplayName`). */
  label: (projectId: string) => string;
  now: Date;
}): ProjectsModel {
  const { now, label } = input;
  const query = normalizeQuery(input.query);
  const sort = (projects: readonly TabProject[]) =>
    [...projects].sort((left, right) =>
      input.order === "name"
        ? collator.compare(label(left.id), label(right.id)) || left.slug.localeCompare(right.slug)
        : timeOf(right.updatedAt) - timeOf(left.updatedAt) || collator.compare(label(left.id), label(right.id)),
    );
  const rows: ProjectsRow[] = [];
  const pinnedIds = new Set(input.pinned.map((project) => project.id));
  const line = (project: TabProject, prefix: string, found: Found | null = null): ProjectsRow => ({
    kind: "project",
    key: `${prefix}p:${project.id}`,
    project,
    label: label(project.id),
    found,
    calm: !activeThisWeek(project, now),
    pinned: pinnedIds.has(project.id),
  });
  const total = input.live.length + input.archived.length;

  if (query) {
    const matching = (projects: readonly TabProject[]) =>
      sort(projects).flatMap((project) => {
        const { match, found } = matchProject(project, label(project.id), query);
        return match ? [{ project, found }] : [];
      });
    const live = matching(input.live);
    const archived = matching(input.archived);
    for (const { project, found } of live) rows.push(line(project, "f/", found));
    if (archived.length) {
      rows.push({ kind: "caption", key: "f/caption:archived", text: "Archived", count: archived.length });
      for (const { project, found } of archived) rows.push({ kind: "archived-project", key: `f/a:${project.id}`, project, label: label(project.id), found });
    }
    const shown = live.length + archived.length;
    return { rows, found: { shown, total }, empty: shown ? null : "no-match", first: live[0]?.project ?? archived[0]?.project ?? null };
  }

  if (input.pinned.length) {
    rows.push({ kind: "caption", key: "caption:pinned", text: "Pinned" });
    for (const project of input.pinned) rows.push(line(project, "pin/"));
  }
  const others = sort(input.live.filter((project) => !pinnedIds.has(project.id)));
  if (input.order === "name") {
    if (others.length) rows.push({ kind: "caption", key: "caption:projects", text: "Projects", count: others.length });
    for (const project of others) rows.push(line(project, ""));
  } else {
    const week = others.filter((project) => activeThisWeek(project, now));
    const earlier = others.filter((project) => !activeThisWeek(project, now));
    if (week.length) rows.push({ kind: "caption", key: "caption:week", text: "This week", count: week.length });
    for (const project of week) rows.push(line(project, ""));
    if (earlier.length) rows.push({ kind: "caption", key: "caption:earlier", text: "Earlier", count: earlier.length });
    for (const project of earlier) rows.push(line(project, ""));
  }
  if (input.archived.length) {
    rows.push({ kind: "archived", key: "archived", open: input.archivedOpen, count: input.archived.length });
    if (input.archivedOpen) {
      for (const project of sort(input.archived)) rows.push({ kind: "archived-project", key: `archived/p:${project.id}`, parentKey: "archived", project, label: label(project.id), found: null });
      rows.push({ kind: "all-archived", key: "archived/all", parentKey: "archived" });
    }
  }
  rows.push({ kind: "new-project", key: "new-project", button: total === 0 });
  return { rows, found: null, empty: total === 0 ? "no-projects" : null, first: null };
}
