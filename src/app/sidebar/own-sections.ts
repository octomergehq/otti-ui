/**
 * The sections of the user's own sidebar (shared/sidebar-sections.ts): read from the account's settings, which every device
 * follows, and changed there. A change shows at once, and one that fails goes back. Which sections are closed is each
 * device's own, and how many chats are in each, and which projects teammates share, is what the list says.
 */
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { toast } from "@/components/ui/toast";
import { INBOX_SECTIONS, FIRST_SECTIONS, type NamedSection, type NamedSections } from "../../../shared/sidebar-sections";
import type { ListGrouping } from "./head-state";

const SETTINGS_KEY = ["getSettings"];

/** Something the sidebar and the page beside it both show. */
function shared<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const get = () => value;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get,
    set: (next: T) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    // eslint-disable-next-line react-hooks/rules-of-hooks
    use: () => useSyncExternalStore(subscribe, get, get),
  };
}

/** A change of the sections, made of what they are as it is saved: another device may have changed them by then. Made once
 * more it changes nothing. */
type Change = (now: NamedSections) => NamedSections;
/** The changes made here that the server doesn't have yet, in their order. `whole`: one of all the sections, as Undo, which
 * is given up where another device changed them meanwhile. */
const unsaved = shared<ReadonlyArray<{ change: Change; whole: boolean }>>([]);
let saving: Promise<boolean> | null = null;

const keptSections = (): NamedSections | null => queryClient.getQueryData<Awaited<ReturnType<typeof client.getSettings>>>(SETTINGS_KEY)?.payload.sidebarSections ?? null;
const withUnsaved = (kept: NamedSections | null, changes: ReadonlyArray<{ change: Change }>): NamedSections | null => (changes.length ? changes.reduce((now, { change }) => change(now), kept ?? FIRST_SECTIONS) : kept);

/** The user's own sections; null until they make some, or while they load. */
export function useOwnSections(): NamedSections | null {
  const kept = api.getSettings.useQuery({ queryKey: SETTINGS_KEY, queryData: {} }).data?.payload.sidebarSections ?? null;
  const changes = unsaved.use();
  return useMemo(() => withUnsaved(kept, changes), [kept, changes]);
}

/** The sections a layout of the list has: null for the folders and projects alone. */
export const layoutSections = (grouping: ListGrouping, own: NamedSections | null): NamedSections | null => (grouping === "inbox" ? INBOX_SECTIONS : grouping === "own" ? (own ?? FIRST_SECTIONS) : null);

/** How often a change is made again of sections that another device changed meanwhile. */
const ATTEMPTS = 6;

/** Changes the sections: at once here, then one request after the other, several changes made meanwhile in one. False when
 * the server refused, which a message says; what it has shows again then. */
export function changeSections(change: Change, { whole = false } = {}): Promise<boolean> {
  unsaved.set([...unsaved.get(), { change, whole }]);
  saving ??= save().finally(() => {
    saving = null;
  });
  return saving;
}

async function save(): Promise<boolean> {
  const sent = ({ sections, rest }: NamedSections) => ({ sections: [...sections], rest });
  try {
    for (let refused = 0; unsaved.get().length; ) {
      const changes = unsaved.get(), from = keptSections();
      try {
        const answer = await client.updateSettings({ body: { sidebarSections: sent(withUnsaved(from, changes)!), sidebarSectionsFrom: from && sent(from) } });
        await queryClient.cancelQueries({ queryKey: SETTINGS_KEY });
        queryClient.setQueryData(SETTINGS_KEY, answer);
        unsaved.set(unsaved.get().slice(changes.length));
        refused = 0;
      } catch (cause) {
        refused += 1;
        if (apiErrorCode(cause) !== "sections_changed" || refused === ATTEMPTS || changes.some(({ whole }) => whole)) throw cause;
        await queryClient.refetchQueries({ queryKey: SETTINGS_KEY, exact: true });
      }
    }
    return true;
  } catch (cause) {
    unsaved.set([]);
    void queryClient.invalidateQueries({ queryKey: SETTINGS_KEY });
    toast("Couldn't save your sidebar", { tone: "error", description: apiErrorMessage(cause, "Please try again.") });
    return false;
  }
}

const placed = (sections: readonly NamedSection[], section: NamedSection, before: string | null): NamedSection[] => {
  const others = sections.filter((other) => other.id !== section.id), at = others.findIndex((other) => other.id === before);
  return at < 0 ? [...others, section] : [...others.slice(0, at), section, ...others.slice(at)];
};

/** Puts a section right before another one, or last. */
export const moveSection = (id: string, before: string | null): Promise<boolean> =>
  changeSections((now) => {
    const moved = now.sections.find((section) => section.id === id);
    return moved ? { ...now, sections: placed(now.sections, moved, before) } : now;
  });

/** Adds a section, last or before another one, unless it is there. */
export const addSection = (section: NamedSection, before: string | null = null): Promise<boolean> =>
  changeSections((now) => (now.sections.some((other) => other.id === section.id) ? now : { ...now, sections: placed(now.sections, section, before) }));

/** Takes a section out, and says so, with Undo. */
export function removeSection({ sections }: NamedSections, section: NamedSection) {
  const next = sections[sections.findIndex((other) => other.id === section.id) + 1]?.id ?? null;
  void changeSections((now) => ({ ...now, sections: now.sections.filter((other) => other.id !== section.id) }));
  toast(`${section.name} removed`, { actions: [{ label: "Undo", onClick: () => void addSection(section, next) }] });
}

const sectionChats = shared<string | null>(null);
/** How many chats are in each section the list shows, by its group; `counts` null while a filter narrows it. */
export const reportSectionChats = (counts: ReadonlyArray<readonly [group: string, chats: number]> | null) => sectionChats.set(counts && JSON.stringify(counts));
/** What the list last said of them; null while it shows no sections, or only some of its chats. */
export function useSectionChats(): ReadonlyMap<string, number> | null {
  const counts = sectionChats.use();
  return counts === null ? null : new Map(JSON.parse(counts) as Array<[string, number]>);
}

const teamProjects = shared<string>("[]");
/** The team projects the list has: those of the user's teammates that they have no project for. */
export const reportTeamProjects = (projects: ReadonlyArray<{ repositoryKey: string; label: string }>) => teamProjects.set(JSON.stringify(projects.map(({ repositoryKey, label }) => ({ repositoryKey, label }))));
/** What the list last said of them, for a rule that names one. */
export function useTeamProjects(): ReadonlyArray<{ repositoryKey: string; label: string }> {
  const projects = teamProjects.use();
  return useMemo(() => JSON.parse(projects) as Array<{ repositoryKey: string; label: string }>, [projects]);
}

const CLOSED_KEY = "r5d:closed-sections";
const readClosed = (): ReadonlySet<string> => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((key): key is string => typeof key === "string") : []);
  } catch {
    return new Set();
  }
};

/** The sections closed on this device, by their layout, or the list they are in, and their group: every other one is open. */
export function useClosedSections(grouping: ListGrouping | "needs-you") {
  const [closed, setClosed] = useState(readClosed);
  const set = useCallback(
    (group: string, close: (was: boolean) => boolean) =>
      setClosed((previous) => {
        const key = `${grouping}/${group}`, was = previous.has(key), is = close(was);
        if (is === was) return previous;
        const next = new Set(previous);
        if (is) next.add(key);
        else next.delete(key);
        try {
          localStorage.setItem(CLOSED_KEY, JSON.stringify([...next]));
        } catch {
          /* Storage may be unavailable. */
        }
        return next;
      }),
    [grouping],
  );
  return {
    isClosed: useCallback((group: string) => closed.has(`${grouping}/${group}`), [closed, grouping]),
    toggle: useCallback((group: string) => set(group, (was) => !was), [set]),
    open: useCallback((group: string) => set(group, () => false), [set]),
  };
}
