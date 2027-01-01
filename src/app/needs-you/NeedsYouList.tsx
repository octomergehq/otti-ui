/**
 * Needs you: the chats that are flagged or ask the user something, in the place of their chats while its button is on. They stand
 * in the rows of the sidebar's list, the latest active first, and under the name of one that asks stands what it asks: where a
 * sub-agent does, that leads to the sub-agent's chat. Those that are snoozed follow at the foot, the next to come back first.
 *
 * Looking at a chat takes nothing off the list. Its row goes once the user unflags or snoozes it, answers, or writes in it, and
 * stands under Snoozed meanwhile where they snoozed it: with its menu, F, or on a phone a swipe (chat-swipe.tsx). Which chats they
 * are and what they are snoozed for is of one answer with the dots (needs-you.ts), so that it shows at once; their rows are the
 * list's own (`getSessionList`).
 */
import { useId, useMemo, useRef, useState } from "react";
import { api } from "@/api/client";
import { PhoneSidebarHead } from "@/app/components/SidebarTabs";
import { buildSessionFamilies, type SessionFamilies } from "@/app/components/session-family";
import { UNKNOWN_BRANCH_ROW } from "@/app/sidebar/branch-state";
import { ChatSwipe } from "@/app/sidebar/chat-swipe";
import { FindField, upToField, useFindKey } from "@/app/sidebar/FindField";
import { useKeyboardPlace } from "@/app/sidebar/keyboard-place";
import { ownSession, sessionActiveAt, sessionDisplayName, type OwnListSession } from "@/app/sidebar/list-data";
import { listedChat } from "@/app/sidebar/list-drag";
import { ChosenBar, useListSelection } from "@/app/sidebar/list-selection";
import { useStableById, useStableCallback } from "@/app/sidebar/list-stability";
import { branchRowOf, useListedBranches } from "@/app/sidebar/listed-branches";
import { useNearRows } from "@/app/sidebar/near-rows";
import { PhoneNeedsYou } from "@/app/sidebar/NeedsYou";
import { useClosedSections } from "@/app/sidebar/own-sections";
import { projectIcons } from "@/app/sidebar/project-icons";
import { projectLabels } from "@/app/sidebar/project-names";
import { rowAge, rowAgeWords, useMinuteClock } from "@/app/sidebar/row-age";
import { LIST_SURFACE } from "@/app/sidebar/row-parts";
import { SessionRowsProvider, type RowsContext } from "@/app/sidebar/rows-context";
import { SectionRow } from "@/app/sidebar/SectionRow";
import { SessionRowView, type RowNote, type RowProject } from "@/app/sidebar/SessionRow";
import { useSidebarPage } from "@/app/sidebar/sidebar-page";
import { SkeletonRows } from "@/app/sidebar/SkeletonRows";
import type { TreePlace } from "@/app/sidebar/subagent-tree";
import { useRowsKeyboard } from "@/app/sidebar/tree-keyboard";
import { Button } from "@/components/ui/button";
import { markdownPlainText } from "../../../shared/markdown-text";
import { sessionExecutionOf } from "../../../shared/session-execution";
import { sessionTableSearchWords } from "../../../shared/session-table";
import { useNeedsYouChats } from "./needs-you";
import { backShort, backWords } from "./times";

/** As many chats as the server names of them (`getNeedsYou`). */
const QUERY = { filter: "needs-you or snoozed", order: "activity", limit: 500 } as const;
/** The group of the snoozed ones, and its row. */
const SNOOZED = "snoozed";
/** No row opens its sub-agents here. */
const ALONE: TreePlace = { depth: 0, last: "", children: 0, open: false };

/** What a chat asks, by the first of its agents that does. */
function askedIn(chat: OwnListSession, families: SessionFamilies<OwnListSession>): RowNote | undefined {
  const asks = [chat, ...families.descendantsOf(chat.id)].find((session) => session.asks && sessionExecutionOf(session).requests);
  return asks && { text: asks.asks!.text, ...(asks.id === chat.id ? {} : { by: asks }) };
}

type Row = { key: string; session: OwnListSession; project?: RowProject; note?: RowNote; snoozedUntil: string | null };

export function NeedsYouList({ phone, finds, activeSessionId, onClose }: { phone: boolean; /** It shows, and `/` is its field's. */ finds: boolean; activeSessionId?: string; /** Shows the chats again. */ onClose: () => void }) {
  const { chats: needs, count } = useNeedsYouChats();
  const { left } = useSidebarPage();
  const now = useMinuteClock(true);
  const query = api.getSessionList.useQuery({ queryKey: ["getRecentChats", "list", "needs-you"], queryData: { query: QUERY } });
  const data = query.data?.status === 200 ? query.data.payload : undefined;
  const sessions = useStableById(
    useMemo(() => (data?.sessions ?? []).map(ownSession), [data]),
    (session) => session.id,
  );
  const families = useMemo(() => buildSessionFamilies(sessions), [sessions]);
  const byId = useMemo(() => new Map(sessions.map((session) => [session.id, session])), [sessions]);
  const branchFacts = useListedBranches(data);

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => projectsQuery.data?.payload ?? [], [projectsQuery.data]);
  const projectLabel = useMemo(() => projectLabels(projects), [projects]);
  const rowProjects = useMemo(() => {
    const icons = projectIcons(projects);
    return new Map(projects.map((project) => [project.id, { icon: icons.get(project.id)!, label: projectLabel(project.id) }] as const));
  }, [projects, projectLabel]);

  const [search, setSearch] = useState("");
  const looked = sessionTableSearchWords(search).join(" ");
  const words = useMemo(() => sessionTableSearchWords(looked), [looked]);
  const closed = useClosedSections("needs-you");
  // What is looked for shows wherever it is.
  const showsSnoozed = words.length > 0 || !closed.isClosed(SNOOZED);

  const rows = useMemo(
    () =>
      (data?.roots ?? []).flatMap((id): Row[] => {
        const session = byId.get(id), need = needs.get(id);
        if (!session || !need) return [];
        const project = session.target.type === "project" ? rowProjects.get(session.target.projectId) : undefined;
        const note = need.asks ? askedIn(session, families) : undefined;
        const text = [sessionDisplayName(session), project?.label, note && markdownPlainText(note.text)].join(" ").toLowerCase();
        return words.every((word) => text.includes(word)) ? [{ key: `s:${id}`, session, project, note, snoozedUntil: need.snoozedUntil }] : [];
      }),
    [data, byId, families, needs, rowProjects, words],
  );
  const due = useMemo(() => rows.filter((row) => row.snoozedUntil === null), [rows]);
  const snoozed = useMemo(() => rows.filter((row) => row.snoozedUntil !== null).sort((left, right) => left.snoozedUntil!.localeCompare(right.snoozedUntil!)), [rows]);
  const shown = useMemo(() => [...due, ...(showsSnoozed ? snoozed : [])], [due, snoozed, showsSnoozed]);
  const keys = useMemo(() => [...due.map((row) => row.key), ...(snoozed.length ? [SNOOZED] : []), ...(showsSnoozed ? snoozed.map((row) => row.key) : [])], [due, snoozed, showsSnoozed]);

  // A sub-agent's page is its chat's.
  const openChat = activeSessionId && (families.ancestorsOf(activeSessionId).at(-1)?.id ?? activeSessionId);
  const openPath = useMemo(() => new Set(openChat ? [openChat] : []), [openChat]);
  const surface = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const tree = useRef<HTMLDivElement>(null);
  const treeId = useId();
  useFindKey(field, finds);
  useNearRows(surface, keys);
  const keyboard = useRowsKeyboard(keys, openChat && `s:${openChat}`);
  const placed = useMemo(() => keys.map((key) => ({ key, chat: key === SNOOZED ? undefined : key.slice(2) })), [keys]);
  const place = useKeyboardPlace({ surface, rows: placed, view: looked, listed: (chat) => byId.has(chat), onPlace: keyboard.onRowFocus });
  const onRowFocus = useStableCallback((key: string) => {
    place.onRow(key);
    keyboard.onRowFocus(key);
  });
  // Several chats chosen together, on a computer.
  const chatRows = useMemo(() => shown.map(({ key, session }) => listedChat(key, session)), [shown]);
  const selection = useListSelection({ rows: chatRows, mainRow: (key) => key, enabled: !phone, openId: openChat || undefined, openPath, view: looked });
  const chosen = useMemo(() => ({ chats: selection.chats, clear: selection.clear }), [selection.chats, selection.clear]);

  const context = useMemo<Partial<RowsContext>>(() => {
    const slugs = new Map(projects.map((project) => [project.id, project.slug]));
    const repositoryKeys = new Map((data?.groups ?? []).flatMap((group) => (group.projectId ? [[group.projectId, group.repositoryKey] as const] : [])));
    return {
      activeSessionId: openChat || undefined,
      projectLabel: (projectId) => projectLabel(projectId),
      projectSlug: (projectId) => slugs.get(projectId),
      ownFamilies: families,
      branchFacts,
      tabStopKey: keyboard.tabStopKey,
      onRowFocus,
      teams: new Map((data?.teams ?? []).map((team) => [team.slug, { name: team.name, role: team.role }])),
      repositoryKey: (projectId) => repositoryKeys.get(projectId) ?? null,
      chosen,
      choose: selection.choose,
      archiveChosen: selection.archive,
      flagChosen: selection.flag,
    };
  }, [projects, data, openChat, projectLabel, families, branchFacts, keyboard.tabStopKey, onRowFocus, chosen, selection.choose, selection.archive, selection.flag]);

  const find = (
    <FindField
      field={field}
      list={tree}
      listId={treeId}
      value={search}
      onValue={setSearch}
      onEnter={() => (phone ? field.current?.blur() : tree.current?.querySelector<HTMLElement>("[data-row-key] a")?.click())}
      enterKeyHint={phone ? "search" : "go"}
      placeholder="Find a chat"
      label="Find a chat that needs you"
      folds={phone}
      className="md:h-7 md:rounded-md md:px-2"
    />
  );
  const renderRow = ({ key, session, project, note, snoozedUntil }: Row) => {
    const branch = session.target.type === "project" ? session.target : null;
    const facts = branch && branchFacts(branch.projectId, branch.branchName);
    const active = session.id === openChat, at = sessionActiveAt(session);
    return (
      <SessionRowView
        key={key}
        session={session}
        marked={words}
        level={0}
        context="flat"
        project={project}
        note={note}
        // One that is snoozed ends with when it is back, whatever its agent does meanwhile.
        age={snoozedUntil ? backShort(snoozedUntil) : rowAge(at, now)}
        ageWords={snoozedUntil ? `snoozed ${backWords(snoozedUntil)}` : rowAgeWords(at, now, "active")}
        tree={ALONE}
        rowKey={key}
        active={active}
        onScreen={active && !left}
        flagged={needs.get(session.id)?.flagged ?? false}
        snoozedUntil={snoozedUntil}
        tabStop={keyboard.tabStopKey === key}
        chosen={selection.ids.has(session.id) ? selection.ids.size : 0}
        facts={facts}
        branch={branch && facts ? branchRowOf(branch.branchName, facts) : UNKNOWN_BRANCH_ROW}
      />
    );
  };

  const loaded = data !== undefined && count !== null;
  return (
    <section aria-label="Needs you" className="flex min-h-0 flex-1 flex-col">
      {phone ? (
        <PhoneSidebarHead tab="list" find={find}>
          <PhoneNeedsYou on onToggle={onClose} />
        </PhoneSidebarHead>
      ) : (
        <div className="shrink-0 px-2 pt-1.5 pb-0.5">{selection.chats.length ? <ChosenBar chosen={chosen} /> : <div className="flex">{find}</div>}</div>
      )}
      <div ref={surface} data-list-surface className={LIST_SURFACE}>
        {loaded ? null : query.isError ? (
          <div className="p-4 text-sm" role="alert">
            Could not load your chats.{" "}
            <Button variant="ghost" size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <div role="status" aria-label="Loading chats">
            <SkeletonRows count={Math.min(count ?? 3, 12)} />
          </div>
        )}
        {loaded && !due.length && !(words.length && snoozed.length) ? (
          <p role="status" className="px-2 py-3 text-xs text-muted-foreground">
            {words.length ? `No chat matches “${search.trim()}”.` : "No chat needs you."}
          </p>
        ) : null}
        <SessionRowsProvider value={context}>
          <div
            ref={tree}
            id={treeId}
            role="tree"
            aria-label="Needs you"
            aria-multiselectable={!phone || undefined}
            onKeyDown={(event) => {
              if (upToField(event, field, tree)) return;
              selection.onKeyDown(event);
              keyboard.onKeyDown(event);
            }}
            // Shift and a click choose rows, not the page's text, and leave the focus where it is.
            onMouseDown={(event) => {
              if (event.shiftKey && !phone && (event.target as HTMLElement).closest("[data-list-row]")) event.preventDefault();
            }}
            {...place.handlers}
            className="session-list-rows"
          >
            {due.map(renderRow)}
            {snoozed.length ? <SectionRow rowKey={SNOOZED} id={SNOOZED} own={false} groupKey={SNOOZED} tabStop={keyboard.tabStopKey === SNOOZED} name="Snoozed" open={showsSnoozed} onToggle={closed.toggle} count={snoozed.length} hides={null} className="mt-2" /> : null}
            {showsSnoozed ? snoozed.map(renderRow) : null}
          </div>
        </SessionRowsProvider>
      </div>
      {phone ? <ChatSwipe list={surface} rows={shown} chatOf={(key) => byId.get(key.slice(2))} /> : null}
    </section>
  );
}
