/**
 * The session table's tree as the views draw it: the page's answer
 * (`getSessionTable`) and the answers of the groups read since (`getSessionTableGroup`) merged into one store of rows
 * (`tableStore`), and the store laid out as lines (`tableLines`): the top-level rows in their order, each followed by
 * its open group's rows, depth first, the rows a group's answer hasn't brought yet as skeletons, and "Show n more"
 * where a group holds more rows than it lists.
 *
 * A group lists its rows from the freshest answer that holds as many as it shows; when none does (it was opened, or
 * listed further, since), it lists what it has and asks for the group (`missing`), which `useTableGroups` reads.
 */
import { ownSession, teammateSession, type OwnListSession, type TeammateListSession } from "@/app/sidebar/list-data";
import type { BranchFacts } from "@/app/sidebar/rows-context";
import type { SessionTableGroupResponse, SessionTableResponse } from "./table-data";

/** A session's sub-agents in the tree (`getSessionTable`'s `rows[].subagents`). */
export type TableFamily = NonNullable<SessionTableResponse["rows"][number]["subagents"]>;
/** The session that started a top-level sub-agent of the page. */
export type TableParent = SessionTableResponse["parents"][number];

/** A row: the user's own session (or one of a team's own chats) or a teammate's, where it is in the tree, and what its
 * cells read. */
export type TableRow = {
  /** `own:<id>`, or `teammate:<id>` for a teammate's and a team's own. */
  key: string;
  session: OwnListSession | TeammateListSession;
  /** The row it is under, or null for a top-level row. */
  parentKey: string | null;
  /** It matches the search and the filter; false for a context row (the way to matches under it). */
  match: boolean;
  /** Its own latest activity; the session's `activeAt` is its subtree's. */
  ownActiveAt: string;
  /** The earliest creation of it or a session under it. */
  spanStart: string;
  subagents: TableFamily | null;
  /** How many rows its group holds. */
  children: number;
  /** The session that started a top-level sub-agent: its "↳ parent" line. */
  parent: TableParent | null;
};

type Answer = { at: number; rows: SessionTableResponse["rows"]; sessions: SessionTableResponse["sessions"]; teammates: SessionTableResponse["teammates"]; group?: string };

/** What the views read: rows by key, the page's top-level rows, each group's rows by answer, branches' facts. */
export type TableStore = {
  rows: Map<string, TableRow>;
  tops: string[];
  /** How many top-level rows the tree holds (the page lists the first of them). */
  topTotal: number;
  /** A group's rows as each answer that holds them lists them, the freshest first. */
  groups: Map<string, string[][]>;
  branches: Map<string, BranchFacts>;
  primaryBranches: Map<string, string>;
};

export const rowKeyOf = (kind: "own" | "teammate", id: string) => `${kind}:${id}`;

/**
 * The store of the page (`page`, read at `pageAt`) and the groups' answers (`groups`, each with when it was read and
 * the group it answers). Later answers' rows replace earlier ones'.
 */
export function tableStore(page: SessionTableResponse | undefined, pageAt: number, groups: ReadonlyArray<{ data: SessionTableGroupResponse; at: number; group: string }>): TableStore {
  const answers: Answer[] = [
    ...(page ? [{ at: pageAt, rows: page.rows, sessions: page.sessions, teammates: page.teammates }] : []),
    ...groups.map(({ data, at, group }) => ({ at, rows: data.rows, sessions: data.sessions, teammates: data.teammates, group })),
  ].sort((left, right) => left.at - right.at);
  const parents = new Map((page?.parents ?? []).map((parent) => [parent.id, parent]));
  const rows = new Map<string, TableRow>();
  const groupLists = new Map<string, Array<{ at: number; keys: string[] }>>();
  const branches = new Map<string, BranchFacts>();
  const primaryBranches = new Map<string, string>();
  for (const answer of answers) {
    // A team's own chats have a teammate's place in the tree and a session of one's own: every member works in them.
    const own = new Map(answer.sessions.map((row) => [row.id, ownSession(row)]));
    const mates = new Map(answer.teammates.map((row) => [row.id, teammateSession(row)]));
    const lists = new Map<string, string[]>();
    if (answer.group) lists.set(answer.group, []);
    for (const entry of answer.rows) {
      const session = (entry.kind === "own" ? undefined : mates.get(entry.id)) ?? own.get(entry.id);
      if (!session) continue;
      const key = rowKeyOf(entry.kind, entry.id);
      // A group's answer reads only the group's subtree, so it knows nothing above the group: its row keeps the parent
      // the page (or another answer) gave it.
      const parentKey = key === answer.group ? (rows.get(key)?.parentKey ?? null) : entry.parent ? rowKeyOf(entry.kind, entry.parent) : null;
      rows.set(key, {
        key,
        session,
        parentKey,
        match: entry.match,
        ownActiveAt: entry.ownActiveAt,
        spanStart: entry.spanStart,
        subagents: entry.subagents,
        children: entry.children,
        parent: !parentKey && session.parentSessionId ? (parents.get(session.parentSessionId) ?? null) : null,
      });
      if (parentKey && key !== answer.group) lists.set(parentKey, [...(lists.get(parentKey) ?? []), key]);
    }
    for (const [group, keys] of lists) groupLists.set(group, [{ at: answer.at, keys }, ...(groupLists.get(group) ?? [])]);
  }
  for (const answer of [page, ...groups.map(({ data }) => data)])
    if (answer) {
      for (const branch of answer.branches)
        branches.set(`${branch.projectId}\u0000${branch.branchName}`, {
          sessions: branch.sessions,
          busy: branch.busy,
          archiving: branch.archiving,
          state: branch.state,
          branch: { id: branch.branchId, deletion: branch.deletion, primaryBranch: branch.primaryBranch },
        });
      for (const [projectId, name] of Object.entries(answer.primaryBranches)) primaryBranches.set(projectId, name);
    }
  const sortedGroups = new Map([...groupLists].map(([group, lists]) => [group, lists.sort((left, right) => right.at - left.at).map((list) => list.keys)]));
  const tops = (page?.rows ?? []).filter((entry) => entry.parent === null).map((entry) => rowKeyOf(entry.kind, entry.id)).filter((key) => rows.has(key));
  return { rows, tops, topTotal: Math.max(page?.topTotal ?? 0, tops.length), groups: sortedGroups, branches, primaryBranches };
}

/** A line of the tree: a row, a skeleton where a row is on its way, or a group's "Show n more". `last` holds a
 * character a level from 1 to `depth`, "1" where the line (at `depth`) or its ancestor at that level is its group's
 * last line: the tree's lines go on past the others (a string, which compares equal while it doesn't change). */
export type TableLine =
  | {
      type: "row";
      key: string;
      row: TableRow;
      depth: number;
      last: string;
      expandable: boolean;
      open: boolean;
      /** Its place in its group (1-based) and the group's size (the top-level rows': how many the tree holds), for
       * assistive technology. */
      position: number;
      setSize: number;
    }
  | { type: "skeleton"; key: string; depth: number; last: string }
  | { type: "more"; key: string; parentKey: string; depth: number; last: string; remaining: number };

/** At most this many skeleton rows stand for a group's rows on their way. */
const MAX_SKELETONS = 8;

/**
 * The store laid out: the top-level rows (`tops`, the page's), and in each open group (`isOpen`) its first rows
 * (`need`: how many it lists), depth first. A group whose rows no answer holds yet lists the ones it has, skeletons for
 * the rest, and is `missing`, with how many rows it lists.
 */
export function tableLines(store: TableStore, isOpen: (row: TableRow) => boolean, need: (key: string) => number) {
  const lines: TableLine[] = [];
  const missing: Array<{ key: string; count: number }> = [];
  const flag = (isLast: boolean) => (isLast ? "1" : "0");
  const visit = (row: TableRow, depth: number, last: string, position: number, setSize: number, path: ReadonlySet<string>) => {
    const expandable = row.children > 0;
    const open = expandable && isOpen(row);
    lines.push({ type: "row", key: row.key, row, depth, last, expandable, open, position, setSize });
    if (!open || path.has(row.key)) return;
    const wanted = Math.min(need(row.key), row.children);
    const lists = store.groups.get(row.key) ?? [];
    // The freshest answer that lists as many rows as the group shows, else the freshest one.
    const covering = lists.find((keys) => keys.length >= wanted);
    const list = covering ?? lists[0] ?? [];
    if (!covering) missing.push({ key: row.key, count: need(row.key) });
    const shown = list.slice(0, wanted).flatMap((key) => {
      const child = store.rows.get(key);
      return child ? [child] : [];
    });
    const skeletons = covering ? 0 : Math.min(MAX_SKELETONS, wanted - shown.length);
    const remaining = row.children - Math.max(shown.length + skeletons, wanted);
    const next = new Set(path).add(row.key);
    shown.forEach((child, index) => visit(child, depth + 1, last + flag(index === shown.length - 1 && !skeletons && remaining <= 0), index + 1, row.children, next));
    for (let index = 0; index < skeletons; index++) lines.push({ type: "skeleton", key: `${row.key}:skeleton:${index}`, depth: depth + 1, last: last + flag(index === skeletons - 1 && remaining <= 0) });
    if (remaining > 0) lines.push({ type: "more", key: `${row.key}:more`, parentKey: row.key, depth: depth + 1, last: `${last}1`, remaining });
  };
  store.tops.forEach((key, index) => {
    const row = store.rows.get(key);
    if (row) visit(row, 0, "", index + 1, store.topTotal, new Set());
  });
  return { lines, missing };
}
