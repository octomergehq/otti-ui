/**
 * What the list knows that its rows read: the open session, project names, the families
 * that nest sub-agents, the facts of branches, what opens sub-agents' groups, the row's card and the keyboard's
 * focus. The list provides it; a page that lists sessions in the same rows (the branch page, the team page) provides
 * its own with `SessionRowsProvider`, where everything it doesn't give has a quiet default.
 *
 * Two contexts, so a list update doesn't render every row again: `useRowActions` is what rows call (navigation, the
 * keyboard's focus, the card, sub-agents' groups, a project's slug), one object for the provider's life whose methods
 * reach the latest value; `useRows` is the whole value, which changes with the list's data, for what is mounted only
 * while it shows (a row's open menu, the card). Rows take what they show as props.
 */
import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import { buildSessionFamilies, type SessionFamilies } from "@/app/components/session-family";
import type { BranchState } from "../../../shared/branch-state";
import type { ListSession, OwnListSession, TeammateListSession } from "./list-data";
import type { Chosen, ClickKeys } from "./list-selection";

export type BranchFacts = {
  /** Visible sessions the branch holds; null while unknown. */
  sessions: number | null;
  /** How many of them still hold execution. */
  busy: number;
  /** The branch's archive is under way. */
  archiving: boolean;
  /** The branch's stored state, as the list's query carries it; null while unknown. */
  state: BranchState | null;
  /**
   * What the list's query knows of the branch itself (absent where the facts come from elsewhere, which reads the
   * project's branch list instead): its incarnation (null where the project has no branch of that name), its
   * deletion under way or failed, and the project's primary branch by name.
   */
  branch?: { id: string | null; deletion: { status: "pending" | "failed"; error: string | null } | null; primaryBranch: string | null };
};

export type RowsContext = {
  /** The user's session open on the page, and a teammate's open on its team page. */
  activeSessionId?: string;
  activeTeamSessionId?: string;
  /** What the list calls a group: a project by its name (`projectDisplayName`); a team project
   * (`repo:<repository key>`) by its repository's name; null: workspace chats. */
  projectLabel: (group: string | null) => string;
  projectSlug: (projectId: string) => string | undefined;
  ownFamilies: SessionFamilies<OwnListSession>;
  teammateFamilies: SessionFamilies<TeammateListSession>;
  branchFacts: (projectId: string, branchName: string) => BranchFacts;
  /** A session's sub-agents' group (subagent-tree.ts): its chevron opens or closes it (`open` is whether it is open
   * now; `deep`, Alt-click: every level under it too), its mark opens the way to every sub-agent at work under it,
   * and its "n more" shows ten more. */
  toggleGroup: (session: ListSession, open: boolean, deep: boolean) => void;
  openWork: (session: ListSession) => void;
  showMore: (sessionId: string) => void;
  /** Latest's preview through the list's rows; absent where there is none. */
  onPreview?: (sessionId: string, opener: HTMLElement | null) => void;
  previewDisabled?: boolean;
  /** The row's card: the list shows one, for the row pointed at or focused, and knows its content by the row's key; absent: no card. */
  card?: { show: (key: string, element: HTMLElement) => void; hide: (key: string) => void };
  /** The row that takes the list's one tab stop. */
  tabStopKey?: string | null;
  onRowFocus?: (key: string) => void;
  /** The user's teams, by slug. */
  teams: ReadonlyMap<string, { name: string; role: "admin" | "member" }>;
  /** The project's key in team paths (team branch actions). */
  repositoryKey: (projectId: string) => string | null;
  /** The chats chosen together (list-selection.tsx), and whether a click on a chat was one of choosing; absent where the
   * page's rows can't be chosen. */
  chosen?: Chosen;
  choose?: (keys: ClickKeys, rowKey: string) => boolean;
  /** Archives them all, where E is pressed on one of several; false otherwise. */
  archiveChosen?: (sessionId: string) => boolean;
};

/** What rows call: the same object for as long as its provider is mounted. */
export type RowActions = {
  onRowFocus: (key: string) => void;
  showCard: (key: string, element: HTMLElement) => void;
  hideCard: (key: string) => void;
  toggleGroup: (session: ListSession, open: boolean, deep: boolean) => void;
  openWork: (session: ListSession) => void;
  showMore: (sessionId: string) => void;
  projectSlug: (projectId: string) => string | undefined;
  choose: (keys: ClickKeys, rowKey: string) => boolean;
  archiveChosen: (sessionId: string) => boolean;
};

const EMPTY_FACTS: BranchFacts = { sessions: null, busy: 0, archiving: false, state: null };
const NO_FAMILIES = buildSessionFamilies<never>([]);

const DEFAULT: RowsContext = {
  projectLabel: (projectId) => (projectId === null ? "No project" : "Project"),
  projectSlug: () => undefined,
  ownFamilies: NO_FAMILIES as unknown as SessionFamilies<OwnListSession>,
  teammateFamilies: NO_FAMILIES as unknown as SessionFamilies<TeammateListSession>,
  branchFacts: () => EMPTY_FACTS,
  toggleGroup: () => {},
  openWork: () => {},
  showMore: () => {},
  teams: new Map(),
  repositoryKey: () => null,
};

const Context = createContext<RowsContext>(DEFAULT);
const ActionsContext = createContext<RowActions>({
  onRowFocus: () => {},
  showCard: () => {},
  hideCard: () => {},
  toggleGroup: () => {},
  openWork: () => {},
  showMore: () => {},
  projectSlug: () => undefined,
  choose: () => false,
  archiveChosen: () => false,
});

/** The whole value: for a row's open menu and the card, which show while they are mounted. */
export function useRows(): RowsContext {
  return useContext(Context);
}

/** What a row calls, which never changes while the list is mounted. */
export function useRowActions(): RowActions {
  return useContext(ActionsContext);
}

function Provider({ value, children }: { value: RowsContext; children: ReactNode }) {
  // The latest value, for the actions' methods: they run in event handlers, after the render that set it.
  const latest = useRef(value);
  latest.current = value;
  const actions = useMemo<RowActions>(
    () => ({
      onRowFocus: (key) => latest.current.onRowFocus?.(key),
      showCard: (key, element) => latest.current.card?.show(key, element),
      hideCard: (key) => latest.current.card?.hide(key),
      toggleGroup: (session, open, deep) => latest.current.toggleGroup(session, open, deep),
      openWork: (session) => latest.current.openWork(session),
      showMore: (sessionId) => latest.current.showMore(sessionId),
      projectSlug: (projectId) => latest.current.projectSlug(projectId),
      choose: (keys, rowKey) => latest.current.choose?.(keys, rowKey) ?? false,
      archiveChosen: (sessionId) => latest.current.archiveChosen?.(sessionId) ?? false,
    }),
    [],
  );
  return (
    <Context.Provider value={value}>
      <ActionsContext.Provider value={actions}>{children}</ActionsContext.Provider>
    </Context.Provider>
  );
}

/** Rows outside the list: what the page gives, over the quiet defaults. */
export function SessionRowsProvider({ value, children }: { value: Partial<RowsContext>; children: ReactNode }) {
  const merged = useMemo(() => ({ ...DEFAULT, ...value }), [value]);
  return <Provider value={merged}>{children}</Provider>;
}

/** The list's own provider: everything given. */
export function ListRowsProvider({ value, children }: { value: RowsContext; children: ReactNode }) {
  return <Provider value={value}>{children}</Provider>;
}
