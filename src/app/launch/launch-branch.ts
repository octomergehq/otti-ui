import type { WorkItem } from "../../../shared/work-items";
import { workItemRefOf } from "../../../shared/work-items";
import { BUILT_IN_HOST_KIND_LOOKUP, type HostKindLookup } from "../../../shared/git-host-kinds";
import { BRANCH_NAME_MAX_BYTES, branchNameProblem, foldedPathRelation, isBranchName } from "@ricsam/r5d-api/branch-names";
import { acceptedMadeUpName, isValidR5dBranchName, R5D_BRANCH_NAME_MAX_LENGTH, shortenBranchName } from "../branch-name";

const slugOf = (value: string) =>
  value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** `name`, or a name like it in the style r5d makes names up in: lowercase,
 * other characters as hyphens, each segment trimmed, shortened at a word
 * boundary to 45 characters (`shortenBranchName`); never one the server
 * refuses (`acceptedMadeUpName`: `refs/x` becomes `refs-x`). */
export function r5dBranchNameFor(name: string): string {
  if (isValidR5dBranchName(name)) return acceptedMadeUpName(name);
  const segments = name.split("/").map(slugOf).filter(Boolean);
  const candidate = acceptedMadeUpName(shortenBranchName(segments.join("/") || "launch"));
  return isValidR5dBranchName(candidate) ? candidate : "launch";
}

/**
 * The branch of `existing` that keeps a new branch from being named `name`:
 * one of that name, also in another case or Unicode form, or one below it
 * (`fix` and `fix/login`, `Fix` and `fix/login` would share a checkout path
 * where the file system ignores case), as the server compares them
 * (`foldedPathRelation`). A branch `name` would be below is the server's to
 * refuse (`branch_path_overlap`, `branch_name_case_conflict`): no suffix
 * avoids it.
 */
export function branchNameOccupant(name: string, existing: readonly string[]): string | undefined {
  return existing.find((branch) => {
    const relation = foldedPathRelation(name, branch);
    return relation === "same" || relation === "around";
  });
}

/** `base`, or `base-2`, `base-3`… while a branch of `existing` occupies it
 * (`branchNameOccupant`), with words at its end dropped to fit the suffix in
 * `max` characters (45, the length of the names r5d makes up). */
export function uniqueBranchName(base: string, existing: readonly string[], max = R5D_BRANCH_NAME_MAX_LENGTH): string {
  let candidate = base;
  for (let attempt = 2; branchNameOccupant(candidate, existing); attempt++) {
    const suffix = `-${attempt}`;
    candidate = `${shortenBranchName(base, max - suffix.length)}${suffix}`;
  }
  return candidate;
}

/** A new branch's name, and why it differs from what the link asked for, as the launch dialog's notice. */
export type LaunchBranchName = { name: string; notice: string | null };

const occupiedReason = (name: string, occupant: string) =>
  occupant === name ? `${name} already exists` : `${name} would share a checkout path with the branch ${occupant}`;

/**
 * The new branch for a link's branch name (`branch: { mode: "new", name }`):
 * the name itself when the server accepts it (`isBranchName`; whether Unicode
 * assigns every code point is the server's to say, and the dialog shows it)
 * and no branch occupies it, suffixed while one does (`uniqueBranchName`,
 * within the server's length); else a name like it in the style r5d makes
 * names up in (`r5dBranchNameFor`). The notice says why, for example
 * `… contains a space, so the new branch is named …`.
 */
export function launchBranchName(name: string, existing: readonly string[]): LaunchBranchName {
  if (isBranchName(name, { unassigned: false })) {
    const occupant = branchNameOccupant(name, existing);
    if (!occupant) return { name, notice: null };
    const unique = uniqueBranchName(name, existing, BRANCH_NAME_MAX_BYTES);
    if (isBranchName(unique, { unassigned: false })) return { name: unique, notice: `${occupiedReason(name, occupant)}, so the new branch is named ${unique}.` };
  }
  // A name the server refuses, or one no suffix fits: one like it, in the style r5d makes names up in.
  const made = r5dBranchNameFor(name);
  const unique = uniqueBranchName(made, existing);
  const reasons: string[] = [];
  const problem = branchNameProblem(name, { unassigned: false });
  if (problem) reasons.push(`${name} ${problem}`);
  const occupant = branchNameOccupant(made, existing);
  if (occupant) reasons.push(occupiedReason(made, occupant));
  return { name: unique, notice: `${reasons.length ? reasons.join(", and ") : `${name} is taken`}, so the new branch is named ${unique}.` };
}

/**
 * The new branch for a branch of the repository that the link works on
 * (`branch: { mode: "use", name }`, a pull request's head) and that is no r5d
 * branch, by a name the server accepts (`isBranchName`; r5d reads a remote
 * branch only by such a name): its own name unless a branch occupies it,
 * because an r5d branch pushes to the remote branch of its own name, so the
 * session keeps working on the pull request's branch. Otherwise a name
 * like it, in the style r5d makes names up in, with a notice that says where
 * pushes go.
 */
export function remoteLaunchBranchName(remote: string, existing: readonly string[]): LaunchBranchName {
  const occupant = branchNameOccupant(remote, existing);
  if (!occupant) return { name: remote, notice: null };
  const name = uniqueBranchName(r5dBranchNameFor(remote), existing);
  return { name, notice: `${occupiedReason(remote, occupant)}, so the new branch is named ${name}: its pushes go to ${name} on the remote, not to ${remote}.` };
}

/**
 * A new branch for a launch's work items: `issue/42-fix-login` and
 * `pr/42-fix-login` for an issue or review of a host r5d reads (its URL,
 * `workItemRefOf`: a git provider's Items, then the account's host rules),
 * `issues/11-12` for several such items, and for any other item a prefix from
 * its icon (`issue/`, `pr/` or `link/`) with its short label and title
 * (`issue/358-fix-login`), for a link only its title or label; shortened at a
 * word boundary to the length limit. Without work items, `launch`.
 */
export function suggestLaunchBranchName(items: readonly WorkItem[], existing: readonly string[] = [], kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP): string {
  const refs = items.map((item) => workItemRefOf(item.url, kindOf));
  let base: string;
  if (!items.length) base = "launch";
  else if (items.length > 1 && refs.every(Boolean)) base = `issues/${refs.map((item) => item!.number).join("-")}`;
  else {
    const item = items[0]!, ref = refs[0];
    const title = slugOf(item.title ?? "");
    if (ref) base = `${ref.type === "review" ? "pr" : "issue"}/${ref.number}${title ? `-${title}` : ""}`;
    else if (item.icon === "issue" || item.icon === "pull-request")
      base = `${item.icon === "issue" ? "issue" : "pr"}/${[slugOf(item.shortLabel ?? item.label), title].filter(Boolean).join("-") || "work"}`;
    else base = `link/${title || slugOf(item.label) || "work"}`;
  }
  return uniqueBranchName(r5dBranchNameFor(base), existing);
}
