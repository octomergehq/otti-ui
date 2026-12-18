/**
 * A member's own choices about other members' work: Archive for me (a teammate's conversation, key E), Archive branch
 * for me (every session of a teammate branch, now and later) and Unarchive for me, which brings back what the reader
 * archived for themselves, or keeps in their lists what a team of theirs archived (it stays in the team's archive for
 * everyone else, and the row is marked). Their own lists only: nothing of them reaches the team, its page or its feed.
 *
 * The flows here are the app's one way to make them (the sidebar's and the team page's menus, the E key, the Archived
 * page, the Branches page, a card's Archive for me): the request, what refreshes after it, and the toast with Undo.
 */
import { Undo2 } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { toast } from "@/components/ui/toast";
import type { ReaderChoiceResult, ReaderChoiceTarget } from "../../../contract";

export type { ReaderChoiceResult, ReaderChoiceTarget };

/** The most targets one request names: the API's bound. */
const CHOICE_REQUEST_LIMIT = 100;

/**
 * Refreshes what a reader's choice changes: the sidebar's list and the session table (both under `getRecentChats`),
 * a project's teammates' sessions (the Branches page, the branch page), the Archived page and the team pages' own
 * choices. The change feed's `readerChoices` family refreshes them too, on the reader's other devices as well.
 */
export function refreshAfterReaderChoice() {
  return Promise.all(
    [["getRecentChats"], ["getProjectTeamSessions"], ["getArchivedSessions"], ["getTeamWork"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

/** Sends one kind of choice for `targets`, 100 at a time; a failed request throws. */
export async function sendReaderChoices(action: "archive" | "unarchive", targets: readonly ReaderChoiceTarget[]): Promise<ReaderChoiceResult[]> {
  const results: ReaderChoiceResult[] = [];
  for (let index = 0; index < targets.length; index += CHOICE_REQUEST_LIMIT) {
    const body = { targets: targets.slice(index, index + CHOICE_REQUEST_LIMIT) };
    const response = action === "archive" ? await client.archiveForMe({ body }) : await client.unarchiveForMe({ body });
    results.push(...response.payload.results);
  }
  return results;
}

type DoneResult = Extract<ReaderChoiceResult, { status: "done" }>;
type RefusedResult = Extract<ReaderChoiceResult, { status: "refused" }>;

/** Undo: puts back what each choice was before (`previous`), as it was: made when it was (`previousAt`), since the latest
 * of a conversation's and its branch's choices decides. Quietly. */
async function restoreChoices(done: readonly DoneResult[]) {
  try {
    for (let index = 0; index < done.length; index += CHOICE_REQUEST_LIMIT)
      await client.setReaderChoices({
        body: { choices: done.slice(index, index + CHOICE_REQUEST_LIMIT).map((result) => ({ target: result.target, choice: result.previous, at: result.previousAt })) },
      });
  } catch (error) {
    toast.error("Could not undo it", apiErrorMessage(error, "Try again."));
  }
  void refreshAfterReaderChoice();
}

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
const quoted = (name: string | null | undefined) => (name?.trim() ? `“${name.trim()}”` : "This session");
/** "Acme", "Acme and Beta", "Acme, Beta and Ops". */
const namesList = (names: readonly string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The teams whose archive still holds what Unarchive for me brought back: a session's (its place says them); a branch
 * kept against a team's archive (no place: "the team"). */
function teamsKeeping(result: DoneResult): string[] {
  if (result.choice !== "kept") return [];
  if (result.target.kind === "branch") return ["the team"];
  return [...new Set((result.place?.teamArchives ?? []).map((archive) => archive.team.name))];
}

/**
 * What still holds what the reader brought back, for everyone but them: the teams' archives ("It stays in Acme's
 * archive for everyone else."), or, for a session, the reader's own choice about its branch, which keeps the branch's
 * other sessions archived for them. Nothing when nothing does.
 */
function keptWords(result: DoneResult): string {
  if (result.choice !== "kept") return "";
  const teams = teamsKeeping(result);
  if (teams.length) return teams[0] === "the team" ? " It stays in the team's archive for everyone else." : ` It stays in ${namesList(teams)}'s archive for everyone else.`;
  return " The rest of its branch stays archived for you.";
}

/** What a toast names a target by: a session's name, or a branch's name. */
export type ReaderChoiceSubject = { target: ReaderChoiceTarget; name?: string | null; ownerName?: string | null };

function subjectWords(subject: ReaderChoiceSubject): string {
  if (subject.target.kind === "branch") return `${subject.ownerName ? `${subject.ownerName}'s sessions` : "Teammates' sessions"} on ${subject.target.branchName}`;
  return quoted(subject.name);
}

/**
 * Archive for me / Archive branch for me: out of the reader's lists, into their Archived page's \"Archived for you\";
 * nobody else's list changes. The toast offers Undo (Unarchive for me).
 */
export async function archiveForMe(subjects: readonly ReaderChoiceSubject[], options: { quiet?: boolean } = {}): Promise<ReaderChoiceResult[]> {
  if (!subjects.length) return [];
  let results: ReaderChoiceResult[];
  try {
    results = await sendReaderChoices("archive", subjects.map((subject) => subject.target));
  } catch (error) {
    toast.error(subjects.length === 1 ? "Could not archive it for you" : "Could not archive them for you", apiErrorMessage(error, "Nothing changed. Try again."));
    return [];
  }
  void refreshAfterReaderChoice();
  const done = results.filter((result): result is DoneResult => result.status === "done");
  const refused = results.filter((result): result is RefusedResult => result.status === "refused");
  if (done.length && !options.quiet) {
    const one = subjects.length === 1 && done.length === 1;
    toast(one ? "Archived for you" : `${plural(done.length, "item")} archived for you`, {
      description: one
        ? `${subjectWords(subjects[0]!)} left your lists. Nobody else's list changes.`
        : "They left your lists. Nobody else's list changes.",
      actions: [{ label: "Undo", icon: Undo2, primary: true, onClick: () => void restoreChoices(done) }],
    });
  }
  if (refused.length) toast.error(refused.length === 1 ? "It was not archived for you" : `${plural(refused.length, "item")} were not archived for you`, refused[0]!.error);
  return results;
}

/**
 * Unarchive for me: what the reader archived for themselves comes back to their lists; what a team of theirs archived
 * comes back to their lists only, marked, and stays in the team's archive.
 */
export async function unarchiveForMe(subjects: readonly ReaderChoiceSubject[], options: { quiet?: boolean } = {}): Promise<ReaderChoiceResult[]> {
  if (!subjects.length) return [];
  let results: ReaderChoiceResult[];
  try {
    results = await sendReaderChoices("unarchive", subjects.map((subject) => subject.target));
  } catch (error) {
    toast.error(subjects.length === 1 ? "Could not unarchive it for you" : "Could not unarchive them for you", apiErrorMessage(error, "Nothing changed. Try again."));
    return [];
  }
  void refreshAfterReaderChoice();
  const done = results.filter((result): result is DoneResult => result.status === "done");
  const refused = results.filter((result): result is RefusedResult => result.status === "refused");
  if (done.length && !options.quiet) {
    const one = subjects.length === 1 && done.length === 1;
    toast(one ? "Unarchived for you" : `${plural(done.length, "item")} unarchived for you`, {
      description: one
        ? `${subjectWords(subjects[0]!)} ${subjects[0]!.target.kind === "branch" ? "are" : "is"} back in your list.${keptWords(done[0]!)}`
        : `They're back in your list${done.some((result) => teamsKeeping(result).length) ? "; the teams' archives don't change for anyone else." : "."}`,
      actions: [{ label: "Undo", icon: Undo2, primary: true, onClick: () => void restoreChoices(done) }],
    });
  }
  if (refused.length) toast.error(refused.length === 1 ? "It was not unarchived for you" : `${plural(refused.length, "item")} were not unarchived for you`, refused[0]!.error);
  return results;
}
