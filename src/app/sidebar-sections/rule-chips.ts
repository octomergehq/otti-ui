/**
 * A section's rule (shared/chat-filter.ts) as conditions that can be chosen: each is one field with its values, any of
 * which fits, or with `not` none of them ("Status is Running or Waiting", "Project is not web"), and all of them must fit
 * or any. What isn't in that shape, such as `(a b) or c`, stays text (`chipsOfRule` answers null).
 */
import { allOfChatFilters, anyOfChatFilters, chatFilterUsesDone, type ChatFilter, type ChatFilterTerm, type ChatPeriod, type ChatReviewState, type ChatStatus } from "../../../shared/chat-filter";
import { SECTION_NAME_MAX_LENGTH } from "../../../shared/sidebar-sections";

export type RuleField = "needs-you" | "status" | "review" | "project" | "branch" | "name" | "active" | "created" | "unseen" | "draft";

/** One condition; without a value or a period it isn't one yet. */
export type RuleChip = { id: string; not?: boolean } & (
  | { field: "needs-you" | "unseen" | "draft" }
  | { field: "status"; values: ChatStatus[] }
  | { field: "review"; values: ChatReviewState[] }
  /** Projects by the names the list gives them; null: no project. */
  | { field: "project"; values: Array<string | null> }
  | { field: "branch" | "name"; values: string[] }
  | { field: "active" | "created"; within: ChatPeriod | null }
);
export type RuleChips = { join: "and" | "or"; chips: RuleChip[] };

let count = 0;
const newId = () => `rule-${(count++).toString(36)}`;

/** A new condition on a field, before its values are chosen. */
export function newChip(field: RuleField): RuleChip {
  const id = newId();
  switch (field) {
    case "needs-you":
    case "unseen":
    case "draft":
      return { id, field };
    case "active":
    case "created":
      return { id, field, within: null };
    default:
      return { id, field, values: [] };
  }
}

function termChip(term: ChatFilterTerm): RuleChip {
  const id = newId();
  switch (term.type) {
    case "text":
      return { id, field: "name", values: [term.text] };
    case "status":
      return { id, field: "status", values: [term.status] };
    case "review":
      return { id, field: "review", values: [term.state] };
    case "project":
      return { id, field: "project", values: [term.project] };
    case "branch":
      return { id, field: "branch", values: [term.text] };
    case "period":
      return { id, field: term.of, within: term.within };
    case "done":
      throw new Error("No condition says that a chat is done");
    default:
      return { id, field: term.type };
  }
}

/** The conditions of filters any of which may fit; those of one field are one condition with their values. */
function anyChips(filters: readonly ChatFilter[]): RuleChip[] | null {
  const chips: RuleChip[] = [];
  for (const filter of filters) {
    const chip = chipOf(filter);
    if (!chip) return null;
    const values: readonly unknown[] = "values" in chip && !chip.not ? chip.values : [];
    const same = values.length ? chips.find((other) => other.field === chip.field && !other.not) : undefined;
    if (same && "values" in same) (same.values as unknown[]).push(...values);
    else chips.push(chip);
  }
  return chips;
}

/** One condition; null for what takes several. */
function chipOf(filter: ChatFilter): RuleChip | null {
  if (filter.type === "and") return null;
  if (filter.type === "or") {
    const chips = anyChips(filter.operands);
    return chips?.length === 1 ? chips[0]! : null;
  }
  if (filter.type !== "not") return termChip(filter);
  const chip = chipOf(filter.operand);
  return chip && !chip.not ? { ...chip, not: true } : null;
}

/** A rule as conditions; null for one that conditions can't say, or that no section can have. */
export function chipsOfRule(filter: ChatFilter | null): RuleChips | null {
  if (!filter) return { join: "and", chips: [] };
  if (chatFilterUsesDone(filter)) return null;
  if (filter.type === "and") {
    const chips = filter.operands.map(chipOf);
    return chips.every((chip) => chip !== null) ? { join: "and", chips } : null;
  }
  const chips = anyChips(filter.type === "or" ? filter.operands : [filter]);
  return chips && { join: chips.length > 1 ? "or" : "and", chips };
}

/** Texts as they were typed, without the empty ones. */
const texts = (values: readonly string[]) => [...new Set(values.map((value) => value.trim()).filter(Boolean))];

/** A condition as the list reads it; null while it lacks a value or a period. */
export function chipRule(chip: RuleChip): ChatFilter | null {
  const terms = ((): ChatFilter[] => {
    switch (chip.field) {
      case "status":
        return chip.values.map((status) => ({ type: "status", status }));
      case "review":
        return chip.values.map((state) => ({ type: "review", state }));
      case "project":
        return chip.values.map((project) => ({ type: "project", project }));
      case "branch":
        return texts(chip.values).map((text) => ({ type: "branch", text }));
      case "name":
        return texts(chip.values).map((text) => ({ type: "text", text }));
      case "active":
      case "created":
        return chip.within ? [{ type: "period", of: chip.field, within: chip.within }] : [];
      default:
        return [{ type: chip.field }];
    }
  })();
  const any = anyOfChatFilters(terms);
  return any && chip.not ? { type: "not", operand: any } : any;
}

/** The rule its complete conditions make; null when none is. */
export const ruleOfChips = ({ join, chips }: RuleChips): ChatFilter | null => (join === "and" ? allOfChatFilters : anyOfChatFilters)(chips.map(chipRule));

export const STATUS_WORDS: Record<ChatStatus, string> = { asking: "Asking", running: "Running", waiting: "Waiting", stopped: "Stopped", finished: "Finished" };
export const REVIEW_WORDS: Record<ChatReviewState, string> = { open: "Open", draft: "Draft", merged: "Merged", closed: "Closed", none: "None" };
export const PERIOD_WORDS: Record<ChatPeriod, string> = { today: "today", "1h": "the last hour", "1d": "the last 24 hours", "7d": "the last 7 days", "30d": "the last 30 days", "90d": "the last 90 days" };

const list = (values: readonly string[], joiner: string) => (values.length <= 2 ? values.join(` ${joiner} `) : `${values.slice(0, -1).join(", ")} ${joiner} ${values.at(-1)}`);
const NO_PROJECT = "No project";

/** A condition in words: what is compared ("Status is"), and with what ("Running or Waiting"). */
export function chipWords(chip: RuleChip): { lead: string; values: string } {
  const not = !!chip.not;
  switch (chip.field) {
    case "needs-you":
      return { lead: "", values: not ? "Doesn't need you" : "Needs you" };
    case "unseen":
      return { lead: "", values: not ? "Seen" : "Unseen" };
    case "draft":
      return { lead: "", values: not ? "No draft of yours" : "Has your draft" };
    case "status":
      return { lead: not ? "Status is not" : "Status is", values: list(chip.values.map((status) => STATUS_WORDS[status]), "or") };
    case "review":
      if (chip.values.length === 1 && chip.values[0] === "none") return { lead: "", values: not ? "Has a pull request" : "No pull request" };
      return { lead: not ? "Pull request is not" : "Pull request is", values: list(chip.values.map((state) => REVIEW_WORDS[state].toLowerCase()), "or") };
    case "project":
      if (chip.values.length === 1 && chip.values[0] === null) return { lead: "", values: not ? "In a project" : NO_PROJECT };
      return { lead: not ? "Project is not" : "Project is", values: list(chip.values.map((name) => name ?? NO_PROJECT), "or") };
    case "branch":
      return { lead: not ? "Branch doesn't contain" : "Branch contains", values: list(texts(chip.values).map((text) => `“${text}”`), "or") };
    case "name":
      return { lead: not ? "Name doesn't contain" : "Name contains", values: list(texts(chip.values).map((text) => `“${text}”`), "or") };
    case "active":
      if (chip.within === "today") return { lead: "", values: not ? "Not active today" : "Active today" };
      return { lead: not ? "Not active in" : "Active in", values: chip.within ? PERIOD_WORDS[chip.within] : "" };
    case "created":
      if (chip.within === "today") return { lead: "", values: not ? "Created before today" : "Created today" };
      return { lead: not ? "Created before" : "Created in", values: chip.within ? PERIOD_WORDS[chip.within] : "" };
  }
}

export const chipText = (chip: RuleChip) => Object.values(chipWords(chip)).filter(Boolean).join(" ");

/** A rule in words, on one line. */
export const ruleText = ({ join, chips }: RuleChips): string => chips.map(chipText).join(` ${join} `);

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What a condition's chats are called: the name a section gets until it is given another. */
function chipName(chip: RuleChip): string {
  if (chip.not) return chipText(chip);
  switch (chip.field) {
    case "status":
      return list(chip.values.map((status, index) => (index ? STATUS_WORDS[status].toLowerCase() : STATUS_WORDS[status])), "or");
    case "review":
      return chip.values.includes("none") ? chipText(chip) : upperFirst(`${list(chip.values.map((state) => REVIEW_WORDS[state].toLowerCase()), "or")} pull requests`);
    case "project":
      return list(chip.values.map((name) => name ?? NO_PROJECT), "or");
    case "branch":
    case "name":
      return list(texts(chip.values), "or");
    case "draft":
      return "Drafts";
    case "active":
      return chip.within === "today" ? "Today" : chip.within ? upperFirst(PERIOD_WORDS[chip.within].replace(/^the /, "")) : "";
    default:
      return chipText(chip);
  }
}

/** The name of a section after its rule: "Open pull requests", "Running or waiting", "Done, web". */
export function ruleName({ join, chips }: RuleChips): string {
  const names = chips.map(chipName).filter(Boolean);
  const name = (join === "and" ? names.join(", ") : list(names, join)) || "Section";
  return name.length <= SECTION_NAME_MAX_LENGTH ? name : `${name.slice(0, SECTION_NAME_MAX_LENGTH - 1).trimEnd()}…`;
}
