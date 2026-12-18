/**
 * A remote's access levels, least first: what its agents' commands
 * get, as the worker menus' badge, the settings dialog's header and its
 * Access section show them. Data, so that another level can slot in between
 * without restructuring: each level says which sign-in scopes it is, how to
 * narrow a sign-in to it, how a machine signs in for it, and how it reads.
 */
import { KeyRound, Lock, ShieldCheck, type LucideIcon } from "lucide-react";
import { allowedCredentialScopes, credentialAllows, normalizeCredentialScopes, type CredentialScope } from "@ricsam/r5d-api/credential-scopes";

export type RemoteAccessLevel = {
  /** As `GET /user/workers` reports it in `remote.access`. */
  access: "restricted" | "secrets" | "full";
  /** The choice in the settings dialog. */
  title: string;
  description: string;
  icon: LucideIcon;
  /** The badge after the remote's name in the menus and Settings; none for the level that needs no warning. */
  badge: string | null;
  /** How the badge stands out: Full access as a warning, your secrets as information, a restricted remote muted. */
  badgeTone: "warn" | "info" | "muted";
  /** What the settings dialog's header calls a remote at this level. */
  kindLabel: string;
  /** The button that lowers a remote to this level. */
  lowerLabel: string;
  /** How to give a remote this level from a lower one, a sign-in on the machine; null for the lowest. */
  raiseLabel: string | null;
  /** The worker's `auth` that asks for this level: with `--remote` (and `--secrets`), or without it for Full access. */
  signIn: { remote: boolean; secrets?: boolean };
  /** The scope that sign-in asks for: a server that doesn't grant it yet (`useGrantableScopes`) offers no raise to this level. */
  scope: CredentialScope;
  /** Whether a sign-in with `scopes` gives a remote this level (the highest that matches applies). */
  matches: (scopes: readonly string[]) => boolean;
  /** The sign-in's scopes at this level: what it allows now, less what this level must not have. */
  narrow: (scopes: readonly string[]) => CredentialScope[];
};

/** What a sign-in allows, spelled out, less `dropped`: Agent host stays only where the sign-in names it. */
const allowedExcept = (scopes: readonly string[], dropped: readonly CredentialScope[]) =>
  normalizeCredentialScopes(allowedCredentialScopes(scopes).filter((scope) => !dropped.includes(scope)));

export const REMOTE_ACCESS_LEVELS: readonly RemoteAccessLevel[] = [
  {
    access: "restricted",
    title: "Restricted",
    description: "None of your secrets or credentials reach it. For a machine you don't fully trust.",
    icon: Lock,
    badge: "Restricted",
    badgeTone: "muted",
    kindLabel: "Restricted remote",
    lowerLabel: "Make it restricted",
    raiseLabel: null,
    signIn: { remote: true },
    scope: "remote",
    matches: (scopes) => credentialAllows(scopes, "remote"),
    // Everything else on the machine keeps its access, short of Full access and the remote's secrets.
    narrow: (scopes) => allowedExcept(scopes, ["full", "remote:secrets"]),
  },
  {
    access: "secrets",
    title: "With your secrets",
    description: "Your environment variables and secret files, your projects' variables and git access. Not your account.",
    icon: KeyRound,
    badge: "Secrets",
    badgeTone: "info",
    kindLabel: "Remote with secrets",
    lowerLabel: "Keep only your secrets",
    raiseLabel: "Give it your secrets",
    signIn: { remote: true, secrets: true },
    scope: "remote:secrets",
    matches: (scopes) => credentialAllows(scopes, "remote:secrets"),
    // Everything else on the machine keeps its access, short of Full access.
    narrow: (scopes) => allowedExcept(scopes, ["full"]),
  },
  {
    access: "full",
    title: "Full access",
    description: "Your whole account; otti works there too.",
    icon: ShieldCheck,
    badge: "Full access",
    badgeTone: "warn",
    kindLabel: "Remote",
    lowerLabel: "Keep Full access",
    raiseLabel: "Give it Full access",
    signIn: { remote: false },
    scope: "full",
    matches: (scopes) => credentialAllows(scopes, "full"),
    narrow: (scopes) => normalizeCredentialScopes(scopes),
  },
];

/** The level of a remote whose sign-in allows `scopes`: the highest that matches. */
export function remoteAccessLevel(scopes: readonly string[]): RemoteAccessLevel | null {
  return [...REMOTE_ACCESS_LEVELS].reverse().find((level) => level.matches(scopes)) ?? null;
}

/** The level `GET /user/workers` reports for a remote (`remote.access`). */
export function remoteAccessLevelOf(access: string | null | undefined): RemoteAccessLevel | null {
  return REMOTE_ACCESS_LEVELS.find((level) => level.access === access) ?? null;
}

/** The levels above `level`, nearest first: what a sign-in on the machine can raise it to, of those whose scope this
 * server grants (`offered`, `useGrantableScopes`; all of them when absent). */
export function levelsAbove(level: RemoteAccessLevel, offered?: readonly string[]): RemoteAccessLevel[] {
  return REMOTE_ACCESS_LEVELS.slice(REMOTE_ACCESS_LEVELS.indexOf(level) + 1).filter((above) => above.raiseLabel && (!offered || offered.includes(above.scope)));
}
