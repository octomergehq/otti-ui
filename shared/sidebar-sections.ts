/**
 * Sections of a person's sidebar. Each has a rule in the list's filter language (chat-filter.ts), and a chat shows in the
 * first section whose rule it fits, so it is in the list once. The chats no rule fits stay in their folders and projects,
 * are one list more, or are left out (`rest`).
 *
 * The list's request (`getSessionList`) brings the sections themselves, so that the list can show some that aren't saved
 * yet. In its answer a section is a group like a project's, by the key `sectionGroupKey` gives it.
 */
import { CHAT_FILTER_MAX_LENGTH, chatFilterUsesDone, formatChatFilter, parseChatFilter, type ChatFilter } from "./chat-filter";

export const SECTIONS_MAX = 12;
export const SECTION_ID_MAX_LENGTH = 40;
const SECTION_ID = /^[a-z0-9-]{1,40}$/;
/** The longest text of a request's sections: every rule at its longest, with each of its characters escaped. */
export const SECTIONS_MAX_LENGTH = 10_000;

/** The ID of the chats no rule fits, which no section can have. */
export const REST_SECTION = "rest";
/** What becomes of the chats no rule fits: they stay in their folders and projects (`project`), are one list (`time`), or
 * are left out (null). */
export type SectionsRest = "project" | "time" | null;

/** The group of the chats that are done in the sidebar's list, and what the open chat's place is called while it was opened
 * there: no section can have either as its ID or its group. */
export const DONE_GROUP = "done";
export const KEPT_DONE = "~done";

export type SidebarSection = { id: string; rule: string };
/** The sections in their order, which decides where a chat that fits several is. */
export type SidebarSections = { sections: readonly SidebarSection[]; rest: SectionsRest };

const GROUP_PREFIX = "section:";
/** A section's group in the sidebar's list, and with `REST_SECTION` that of the chats no rule fits, where they are one list. */
export const sectionGroupKey = (id: string) => `${GROUP_PREFIX}${id}`;
/** The section a group of the list is; null for any other group. */
export const sectionOfGroup = (group: string): string | null => (group.startsWith(GROUP_PREFIX) ? group.slice(GROUP_PREFIX.length) : null);

/** The sections as the list's request brings them: JSON in one key order, so that the same ones make the same request. */
export function formatSections({ sections, rest }: SidebarSections): string {
  return JSON.stringify({ sections: sections.map(({ id, rule }) => ({ id, rule })), rest });
}

export type SectionsParse =
  | { ok: true; sections: Array<{ id: string; rule: ChatFilter }>; rest: SectionsRest }
  | { ok: false; error: string };

const field = (value: unknown, name: string): unknown => (value && typeof value === "object" ? (value as Record<string, unknown>)[name] : undefined);

/** The sections of a request with their rules, or what is wrong with them and with which. */
export function parseSections(text: string): SectionsParse {
  const wrong = (error: string): SectionsParse => ({ ok: false, error });
  let request: unknown;
  try {
    request = JSON.parse(text);
  } catch {
    return wrong("this is not JSON");
  }
  const given = field(request, "sections"), rest = field(request, "rest");
  if (!Array.isArray(given)) return wrong('use {"sections": [{"id", "rule"}], "rest"}');
  if (given.length > SECTIONS_MAX) return wrong(`use at most ${SECTIONS_MAX}, not ${given.length}`);
  if (rest !== "project" && rest !== "time" && rest !== null) return wrong('"rest" is "project", "time" or null');
  const sections: Array<{ id: string; rule: ChatFilter }> = [];
  for (const [index, section] of given.entries()) {
    const id = field(section, "id"), rule = field(section, "rule");
    if (typeof id !== "string" || !SECTION_ID.test(id)) return wrong(`the ID of section ${index + 1} is not 1 to ${SECTION_ID_MAX_LENGTH} lowercase letters, digits and hyphens`);
    if (id === REST_SECTION) return wrong(`"${id}" is the ID of the chats no rule fits`);
    if (sections.some((other) => other.id === id)) return wrong(`two have the ID "${id}"`);
    const parsed = typeof rule === "string" ? parseChatFilter(rule) : null;
    if (!parsed) return wrong(`the rule of "${id}" is not text`);
    if (!parsed.ok) return wrong(`the rule of "${id}": ${parsed.error}`);
    // Without a word in it a rule would take every chat.
    if (!parsed.filter) return wrong(`"${id}" has no rule`);
    sections.push({ id, rule: parsed.filter });
  }
  return { ok: true, sections, rest };
}

/* ---------------------------------------------------------------- the sections a person keeps */

export const SECTION_NAME_MAX_LENGTH = 40;

/** A section as its person sees it: with the name that stands over its chats. */
export type NamedSection = SidebarSection & { name: string };
/** The sections of a sidebar, and what stands after them for the chats no rule fits: their folders and projects, or one
 * list, under a name; or nothing (null), and then those chats are not in the sidebar. */
export type NamedSections = { sections: readonly NamedSection[]; rest: { by: "project" | "time"; name: string } | null };

/** What the list's request asks for them. */
export const listSections = ({ sections, rest }: NamedSections): SidebarSections => ({ sections: sections.map(({ id, rule }) => ({ id, rule })), rest: rest?.by ?? null });

/** The inbox, which every person has: what needs them, what is at work, what was active today, and the rest. */
export const INBOX_SECTIONS: NamedSections = {
  sections: [
    { id: "needs-you", name: "Needs you", rule: "needs-you" },
    { id: "working", name: "Working", rule: "running or waiting or asking" },
    { id: "today", name: "Today", rule: "active:today" },
  ],
  rest: { by: "time", name: "Earlier" },
};

/** What a person's own sections start from. */
export const FIRST_SECTIONS: NamedSections = {
  sections: [
    { id: "needs-you", name: "Needs you", rule: "needs-you" },
    { id: "pull-requests", name: "Open pull requests", rule: "pr:open" },
    { id: "running", name: "Running", rule: "running or waiting" },
  ],
  rest: { by: "project", name: "Everything else" },
};

export type NamedSectionsCheck = { ok: true; sections: NamedSections } | { ok: false; error: string };

const sectionName = (value: unknown): string | null => {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return name && name.length <= SECTION_NAME_MAX_LENGTH ? name : null;
};

/** The sections someone wants to keep, their rules in one spelling, or what is wrong with them. Without an ID a section
 * gets one from its name. */
export function checkNamedSections(value: unknown): NamedSectionsCheck {
  const wrong = (error: string): NamedSectionsCheck => ({ ok: false, error });
  const given = field(value, "sections"), rest = field(value, "rest");
  if (!Array.isArray(given)) return wrong('Use {"sections": [{"name", "rule"}], "rest"}');
  if (rest !== null && rest !== undefined && field(rest, "by") !== "project" && field(rest, "by") !== "time") return wrong('"rest" has "by": "project" or "time", or is null');
  const names = `a name of 1 to ${SECTION_NAME_MAX_LENGTH} characters`;
  // The IDs that are given, also further down, are none that a new section gets.
  const ids = new Set<string>([REST_SECTION, ...given.map((section) => field(section, "id")).filter((id): id is string => typeof id === "string")]), sections: NamedSection[] = [];
  for (const [index, section] of given.entries()) {
    const name = sectionName(field(section, "name")), rule = field(section, "rule"), known = field(section, "id");
    if (!name) return wrong(`Section ${index + 1} needs ${names}`);
    if (typeof rule !== "string") return wrong(`"${name}" needs a rule`);
    const parsed = parseChatFilter(rule);
    if (!parsed.ok) return wrong(`"${name}": ${parsed.error}`);
    if (!parsed.filter) return wrong(`"${name}" needs a rule`);
    const id = typeof known === "string" && known ? known : newSectionId(name, ids);
    ids.add(id);
    sections.push({ id, name, rule: formatChatFilter(parsed.filter) });
  }
  const restName = rest ? sectionName(field(rest, "name") ?? "Everything else") : null;
  if (rest && !restName) return wrong(`What is left needs ${names}`);
  const checked: NamedSections = { sections, rest: rest ? { by: field(rest, "by") as "project" | "time", name: restName! } : null };
  const asked = parseSections(formatSections(listSections(checked)));
  return asked.ok ? { ok: true, sections: checked } : wrong(`Sections: ${asked.error}`);
}

/** An ID for a section, from its name, that none of the others has. */
export function newSectionId(name: string, taken: ReadonlySet<string>): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "section";
  let id = base;
  for (let count = 2; taken.has(id); count += 1) id = `${base}-${count}`;
  return id;
}

/** The sections once a project is called something else: the rules that name it name it as it is called then. */
export function sectionsForRenamedProject(sections: NamedSections, from: string, to: string): NamedSections {
  const renamed = (filter: ChatFilter): ChatFilter =>
    filter.type === "project"
      ? filter.project?.toLowerCase() === from.toLowerCase() ? { ...filter, project: to } : filter
      : filter.type === "not"
        ? { ...filter, operand: renamed(filter.operand) }
        : filter.type === "and" || filter.type === "or"
          ? { ...filter, operands: filter.operands.map(renamed) }
          : filter;
  return {
    ...sections,
    sections: sections.sections.map((section) => {
      const parsed = parseChatFilter(section.rule);
      const rule = parsed.ok && parsed.filter ? formatChatFilter(renamed(parsed.filter)) : section.rule;
      // One that a longer name makes too long stays as it was: sections with a rule that can't be read are none at all.
      return rule.length <= CHAT_FILTER_MAX_LENGTH ? { ...section, rule } : section;
    }),
  };
}
