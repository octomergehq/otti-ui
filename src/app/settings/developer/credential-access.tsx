/**
 * What a device sign-in or API key allows and what uses it, as
 * Settings → CLI & API lists them. What taking access away changes (the
 * access it loses, the browsers, workers and remotes it disconnects, the
 * remotes that stay connected with less of your secrets) is
 * `@ricsam/r5d-api/credential-uses`, which otti shares.
 */
import { CREDENTIAL_SCOPE_DESCRIPTIONS, CREDENTIAL_SCOPE_LABELS, normalizeCredentialScopes, type CredentialScope } from "@ricsam/r5d-api/credential-scopes";
import { MACHINE_NEEDS, servesUse, type CredentialUse } from "@ricsam/r5d-api/credential-uses";
import { StatusBadge } from "../settings-ui";

/** What every listed credential carries besides its usage; `workerLabel`: the
 * one label an enrollment's sign-in connects. */
export type CredentialAccessFields = { scopes: readonly string[]; usedBy: readonly CredentialUse[]; workerLabel?: string | null };

/** What an enrollment's sign-in allows, for its one label. */
function enrollmentScopeDescription(scope: CredentialScope, label: string): string {
  if (scope === "full")
    return `Full access for the worker ${label} only: it connects that worker with a workspace, where agents run with your secrets. It can't use the command-line tool, connect anything else, approve sign-ins or manage API keys.`;
  if (scope === "remote:secrets")
    return `Remote with secrets for the remote ${label} only: it connects that remote, whose commands get your secrets but not your account. It can't use the command-line tool or connect anything else.`;
  if (scope === "remote") return `Remote access for the remote ${label} only: it connects that remote, which receives none of your secrets. It can't use the command-line tool or connect anything else.`;
  return `An enrollment for ${label}: it connects nothing with this access.`;
}

/** One badge per scope the credential allows, with what it allows as its title;
 * Full access stands out. An enrollment's says it is for its label only. */
export function CredentialAccessBadges({ scopes, workerLabel }: { scopes: readonly string[]; workerLabel?: string | null }) {
  return (
    <>
      {normalizeCredentialScopes(scopes).map((scope) => (
        <StatusBadge key={scope} tone={scope === "full" ? "warn" : "muted"} title={workerLabel ? enrollmentScopeDescription(scope, workerLabel) : CREDENTIAL_SCOPE_DESCRIPTIONS[scope]}>
          {CREDENTIAL_SCOPE_LABELS[scope]}
        </StatusBadge>
      ))}
    </>
  );
}

/** "worker macos". */
export const nameOfUse = (use: CredentialUse) => `${use.kind} ${use.label}`;

/** "worker macos, browser chrome and remote devbox". */
export function listUses(uses: readonly CredentialUse[]): string {
  const names = uses.map(nameOfUse);
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The browsers, workers and remotes a credential's access still serves: what revoking it disconnects. */
export const workingUses = (item: CredentialAccessFields) => item.usedBy.filter((use) => servesUse(item.scopes, use));

/** "Used by worker macos and browser chrome", with whether each is connected
 * as its title. One whose need the credential no longer allows (it was
 * narrowed) is refused from its next request: it shows apart, in amber. */
export function CredentialUses({ uses, scopes }: { uses: readonly CredentialUse[]; scopes: readonly string[] }) {
  const working = uses.filter((use) => servesUse(scopes, use));
  const refused = uses.filter((use) => !servesUse(scopes, use));
  return (
    <>
      {working.length ? (
        <span className="block truncate" title={working.map((use) => `${nameOfUse(use)}: ${use.live ? "connected" : "not connected"}`).join("\n")}>
          Used by {listUses(working)}
        </span>
      ) : null}
      {refused.length ? (
        <span
          className="block truncate text-amber-700 dark:text-amber-300"
          title={refused.map((use) => `${nameOfUse(use)} needs ${CREDENTIAL_SCOPE_LABELS[MACHINE_NEEDS[use.kind]]}`).join("\n")}
        >
          Can't connect with this access: {listUses(refused)}
        </span>
      ) : null}
    </>
  );
}

/** Words to find an entry by: what it allows and what uses it. */
export function accessSearchText(item: CredentialAccessFields): string {
  return [...normalizeCredentialScopes(item.scopes).map((scope) => CREDENTIAL_SCOPE_LABELS[scope]), ...item.usedBy.map(nameOfUse)].join(" ");
}
