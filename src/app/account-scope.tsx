/**
 * Whose account a part of the app works on: the person's own or, on a team's Workers page and in its own chats, the
 * team's. The workers, secrets and Git access of both are set up and shown with the same components.
 *
 * A component that reads or changes what belongs to an account takes `client`, `api` and its queries' keys from here.
 * What is the person's own wherever they are (their models, their settings, their lists) uses the app's `client` and
 * `api` themselves. A team's requests have paths of their own, so none ever reaches the person's account by mistake.
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { api, client, teamAccountApi, type AccountApi } from "@/api/client";
import type { TeamRole } from "../../shared/teams";

/** A team whose account a part of the app works on, with the person's role in it. */
export type AccountTeam = { slug: string; name: string; role: TeamRole };

export type Account = AccountApi & {
  /** Null for the person's own account. */
  team: AccountTeam | null;
  /** The key of a query of this account's. The team's end with the team, so whatever refreshes a query of one's own by its
   * key, such as the change feed, refreshes the team's as well. */
  key: (queryKey: readonly unknown[]) => unknown[];
};

const OWN: Account = { api, client, team: null, key: (queryKey) => [...queryKey] };
const AccountContext = createContext<Account>(OWN);

/** The account the part of the app around this works on. */
export const useAccount = () => useContext(AccountContext);

/** The account of `team`, or the person's own for null. */
export function accountOf(team: AccountTeam | null): Account {
  return team ? { ...teamAccountApi(team.slug), team, key: (queryKey) => [...queryKey, { team: team.slug }] } : OWN;
}

/** Whether a project of the projects list, which holds the person's own and their teams', belongs to the account of `team`
 * (null: the person's own). */
export const ofAccount = (project: { team: { slug: string } | null }, team: AccountTeam | null) => (project.team?.slug ?? null) === (team?.slug ?? null);

/** What is inside works on `team`'s account, or on the person's own for null. */
export function AccountScope({ team, children }: { team: AccountTeam | null; children: ReactNode }) {
  const slug = team?.slug, name = team?.name, role = team?.role;
  const account = useMemo(() => accountOf(slug !== undefined && name !== undefined && role ? { slug, name, role } : null), [slug, name, role]);
  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}
