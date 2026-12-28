/**
 * The style of the branch names r5d makes up (a prompt's opening words, a
 * launch link's work items, the `-2` suffixes): lowercase letters, digits and
 * inner hyphens in `/`-separated words, at most 45 characters, no Windows
 * device name, so they are safe in every shell and on every machine. A name
 * a person types follows the server's rule instead
 * (packages/r5d-api/src/branch-names.ts), and a name
 * made up here is never one the server refuses (`acceptedMadeUpName`).
 */
import { foldedPathRelation, GITHUB_OBJECT_ID_NAME, isBranchName } from "@ricsam/r5d-api/branch-names";
import { messageWords } from "../../shared/message-words";

export const R5D_BRANCH_NAME_MAX_LENGTH = 45;
export const R5D_BRANCH_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
const WINDOWS_RESERVED_PATH_SEGMENT = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Whether `value` is in the style of the names r5d makes up. */
export function isValidR5dBranchName(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= R5D_BRANCH_NAME_MAX_LENGTH &&
    R5D_BRANCH_NAME_PATTERN.test(value) &&
    !value.split("/").some((segment) => WINDOWS_RESERVED_PATH_SEGMENT.test(segment))
  );
}

/**
 * `name` in at most `max` characters, shortened at a word boundary: whole
 * words up to the last `-` or `/` that fits
 * (`issue/12-stage-test-badge-work-items-delete-me` →
 * `issue/12-stage-test-badge-work-items-delete`). Only a first word longer
 * than `max` is cut. Separators left at the end are dropped.
 */
export function shortenBranchName(name: string, max: number = R5D_BRANCH_NAME_MAX_LENGTH): string {
  if (name.length <= max) return name;
  // One character more: a separator right after the limit ends a whole word.
  const head = name.slice(0, max + 1);
  const boundary = Math.max(head.lastIndexOf("-"), head.lastIndexOf("/"));
  return (boundary > 0 ? head.slice(0, boundary) : name.slice(0, max)).replace(/[-/]+$/, "");
}

/**
 * A made-up name the server would refuse, made one it takes: the style above
 * allows two kinds of names GitHub refuses, a commit's 40 hexadecimal digits
 * (a prompt can start with one), which becomes `commit-` and its first 12,
 * and a first word `refs`, which becomes `refs-` and the rest (`refs/x` →
 * `refs-x`).
 */
export function acceptedMadeUpName(name: string): string {
  if (isBranchName(name)) return name;
  if (GITHUB_OBJECT_ID_NAME.test(name)) return `commit-${name.slice(0, 12)}`;
  if (name.startsWith("refs/")) return shortenBranchName(`refs-${name.slice("refs/".length)}`);
  return name;
}

/** More of a prompt than its opening words can fill a branch name with. */
const PROMPT_BRANCH_SOURCE_LENGTH = 400;

/**
 * A new branch named after a prompt: its opening words in kebab case, as many
 * whole words as fit ("Fix the login redirect loop" → `fix-the-login-redirect-loop`),
 * without the addresses of its pictures, links and mentioned chats (`messageWords`),
 * accents dropped and other characters as separators, never a name the server
 * refuses (`acceptedMadeUpName`). The name is suffixed `-2`, `-3`… while
 * `existing` holds it or a branch below it (`fix` and `fix/login` would share
 * a checkout path), compared as the server does, without case or Unicode form
 * (`foldedPathRelation`), because a worker's file system may ignore them; words
 * at its end make room for the suffix. Null when the prompt has no letters or
 * digits to name a branch by. No model is asked: the name is the prompt's.
 */
export function promptBranchName(prompt: string, existing: Iterable<string>): string | null {
  const words = messageWords(prompt).slice(0, PROMPT_BRANCH_SOURCE_LENGTH).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let base = "";
  for (const word of words) {
    const next = base ? `${base}-${word}` : word.slice(0, R5D_BRANCH_NAME_MAX_LENGTH);
    if (next.length > R5D_BRANCH_NAME_MAX_LENGTH) break;
    base = next;
  }
  if (!base) return null;
  if (WINDOWS_RESERVED_PATH_SEGMENT.test(base)) base = `task-${base}`;
  base = acceptedMadeUpName(base);
  const names = [...existing];
  const occupied = (candidate: string) => names.some((name) => {
    const relation = foldedPathRelation(candidate, name);
    return relation === "same" || relation === "around";
  });
  let candidate = base;
  for (let suffix = 2; occupied(candidate); suffix++) {
    const tail = `-${suffix}`;
    candidate = `${shortenBranchName(base, R5D_BRANCH_NAME_MAX_LENGTH - tail.length)}${tail}`;
  }
  return candidate;
}

/** What a new branch is for when its draft doesn't say it in words. */
const WORDLESS_DRAFT = "New task";

/** The new branch New Chat suggests for a draft: named after its words, or `new-task`, `new-task-2`… for a draft
 * without any, such as a picture or a link alone. Null for an empty draft. */
export function draftBranchName(draft: string, existing: Iterable<string>): string | null {
  const names = [...existing];
  return promptBranchName(draft, names) ?? (draft.trim() ? promptBranchName(WORDLESS_DRAFT, names) : null);
}
