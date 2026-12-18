import { z } from "zod";

/** Whether the account turned on co-author credit. The identity credited is
 * the installation's (its edition's Git co-author); without
 * one the preference has no effect. A project can choose otherwise
 * (`projects.gitCoAuthorEnabled`). */
export function r5dCoAuthorEnabled(settings: unknown): boolean {
  return !!settings && typeof settings === "object" && "r5dCoAuthorEnabled" in settings && settings.r5dCoAuthorEnabled === true;
}

/** A Git author and committer identity a person chooses for their commits: the
 * account's (Settings → Git, the settings JSON's `gitIdentity`) or a project's
 * (`projects.gitIdentity`). The worker's rules for one
 * (packages/r5d-worker/src/runtime/workspace/git-identity.ts), which the server
 * checks again before it saves one, after trimming. Any valid address, as plain
 * git takes: a git host credits a commit to whoever verified its address there. */
export const gitIdentityInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a name")
      .max(200, "Enter a name of at most 200 characters")
      // eslint-disable-next-line no-control-regex
      .regex(/^[^<>\x00-\x1f\x7f]+$/, "A name can't contain < or > or control characters"),
    email: z
      .string()
      .trim()
      .max(254, "Enter an email address of at most 254 characters")
      .email("Enter an email address, such as you@example.com")
      // eslint-disable-next-line no-control-regex
      .regex(/^[^<>\s\x00-\x1f\x7f]+$/, "Enter an email address, such as you@example.com"),
  })
  .strict();
export type GitIdentityInput = z.infer<typeof gitIdentityInputSchema>;

/** The variables a Git identity sets in every shell, after the account's and
 * the project's environment, so an entry of one of these names would never reach a command. */
export const GIT_IDENTITY_ENVIRONMENT_NAMES = ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"] as const;

/** Why an environment entry can't take this name (a Git identity variable), or null when it can. */
export function gitIdentityEnvironmentNameRefusal(name: string): string | null {
  return (GIT_IDENTITY_ENVIRONMENT_NAMES as readonly string[]).includes(name.toUpperCase())
    ? `${name} is set from the Git identity, which an environment entry can't override: choose the name and email of commits in Settings → Git, or a project's in its settings under Git identity`
    : null;
}
