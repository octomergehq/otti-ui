/**
 * Handles: how r5d names an account to people, on
 * team pages and in invitations. GitHub's username rules: letters, digits and
 * single hyphens, neither first nor last, at most 39 characters. Unique
 * regardless of case (`user_handle_unique` on `lower(handle)`), shown as stored.
 *
 * A newcomer chooses their handle when they sign up (/welcome), from a
 * suggestion made of their GitHub username, with `-2`, `-3`… added when another
 * account has it. A GitHub rename leaves it alone. Handles will be changeable
 * (the rename page comes later).
 */
export const HANDLE_MAX_LENGTH = 39;
export const HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i;
export const HANDLE_HINT = "Letters, digits and single hyphens, up to 39 characters, starting and ending with a letter or digit.";

export function isValidHandle(value: string): boolean {
  return HANDLE_PATTERN.test(value);
}

/** A handle as typed, with an optional leading `@`; null when it breaks the rules. */
export function parseHandle(value: string): string | null {
  const handle = value.trim().replace(/^@/, "");
  return isValidHandle(handle) ? handle : null;
}

/**
 * A handle made from a name, such as a GitHub username: runs of other
 * characters become one hyphen, no hyphen at either end, at most 39
 * characters, `user` when nothing is left. The backfill of existing accounts
 * (`backfill/0153_account_identities`) applies the same rule in SQL.
 */
export function handleFromName(value: string): string {
  return value.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, HANDLE_MAX_LENGTH).replace(/-+$/, "") || "user";
}

/** The `n`th handle to try for `base` (a valid handle): `base` itself, then
 * `base-2`, `base-3`…, shortened to stay within 39 characters. */
export function handleCandidate(base: string, n: number): string {
  if (n <= 1) return base;
  const suffix = `-${n}`;
  return `${base.slice(0, HANDLE_MAX_LENGTH - suffix.length).replace(/-+$/, "")}${suffix}`;
}
