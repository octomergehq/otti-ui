/**
 * The composer's side of the run gate: where the account's workspace and conversations fill the storage they share, the
 * composer says so with a way to Settings → Workspace & limits and, where the account can choose a plan with more, to
 * the plans, and Send waits. In a team's own chats it is the team's storage, whose larger plan its admins get. The server refuses such input anyway (402 `storage_full`, its message naming
 * `<origin>/settings/usage#storage`, and `<origin>/plans` where a plan has more room); when a refusal shows, its
 * addresses are links, and the app reads the account's storage again so the notice follows.
 */
import { useEffect, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { AppLink } from "@/app/teams/team-ui";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { ChatBanner } from "@/app/chat/chat-banner";
import type { StorageView } from "../../../contract";
import { USAGE_SETTINGS_PATH } from "../../../shared/account-storage";
import { BILLING_PLANS_PATH, BILLING_SETTINGS_PATH } from "../../../shared/billing";
import { formatWorkspaceBytes } from "../../../shared/billing-plans";
import { teamBillingPath } from "../../../shared/teams";
import { refreshBilling, useBilling } from "./billing-api";
import { offersPlans, shownMessage } from "./plan-offers";

/** The account's storage, read for the composer and the plan pages (`getStorage`), and again every 15 seconds while it
 * is full, so that space freed elsewhere lets Send go within seconds. */
export const STORAGE_QUERY_KEY = ["getStorage"] as const;

/** The storage of the account around it; null while it is read, or can't be. */
export function useAccountStorage(enabled = true): StorageView | null {
  const { api, key } = useAccount();
  const query = api.getStorage.useQuery({
    queryKey: key(STORAGE_QUERY_KEY),
    queryData: {},
    enabled,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: (current) => (current.state.data?.status === 200 && storageIsFull(current.state.data.payload) ? 15_000 : false),
  });
  return enabled && query.data?.status === 200 ? query.data.payload : null;
}

/** The account's storage while Send waits for space: its workspace and conversations fill the storage they share. A
 * remediation chat's input (`exempt`) never does. Unknown is not a refusal. */
export function useFullStorage(exempt = false): StorageView | null {
  const storage = useAccountStorage(!exempt);
  return storage && storageIsFull(storage) ? storage : null;
}

const storageIsFull = (storage: Pick<StorageView, "shared" | "usedBytes" | "limitBytes">) => storage.shared && storage.usedBytes >= storage.limitBytes;

/** Reads the account's storage again: after a deletion, or a refusal that says it is full. */
export const refreshStorage = () => queryClient.invalidateQueries({ queryKey: [...STORAGE_QUERY_KEY] });

/** The way to what holds the account's storage. */
export function StorageLink({ className }: { className?: string }) {
  return (
    <Link to={APP_ROUTE_PATHS.settingsUsage} hash="storage" className={className}>
      See what holds it
    </Link>
  );
}

export function ComposerStorageNotice({ storage }: { storage: StorageView }) {
  const { billing } = useBilling();
  const { team } = useAccount();
  if (team)
    return (
      <ChatBanner
        type="warning"
        message={
          <span className="block min-w-48">
            {team.name}&apos;s {formatWorkspaceBytes(storage.limitBytes)} of storage is full, so agents take no new work here. Delete chats or files nobody needs, or archive branches, to run them again.
          </span>
        }
        action={
          offersPlans && billing && team.role === "admin"
            ? {
                label: "See the plan",
                onClick: () => undefined,
                reactNode: (
                  <Button asChild size="sm" variant="outline" className="h-6 px-2 text-xs">
                    <AppLink href={teamBillingPath(team.slug)}>See {team.name}&apos;s plan</AppLink>
                  </Button>
                ),
              }
            : undefined
        }
      />
    );
  return (
    <ChatBanner
      type="warning"
      message={
        // On a phone the buttons go below the text, which they would squeeze beside it.
        <span className="block min-w-48">
          Your {formatWorkspaceBytes(storage.limitBytes)} of storage is full, so agents take no new work. Delete files or chats you no longer need, or archive branches, to run them again.
        </span>
      }
      action={{
        label: "See what holds it",
        onClick: () => undefined,
        reactNode: (
          <>
            {offersPlans && billing?.access.reason === "free" ? (
              <Button asChild size="sm" variant="outline" className="h-6 px-2 text-xs">
                <Link to={APP_ROUTE_PATHS.plans}>See the plans</Link>
              </Button>
            ) : null}
            <Button asChild size="sm" className="h-6 px-2 text-xs">
              <StorageLink />
            </Button>
          </>
        ),
      }}
    />
  );
}

const plansAddress = () => `${window.location.origin}${BILLING_PLANS_PATH}`;
const billingAddress = () => `${window.location.origin}${BILLING_SETTINGS_PATH}`;
const usageAddress = () => `${window.location.origin}${USAGE_SETTINGS_PATH}#storage`;

/** Whether a message names Settings → Workspace & limits, as the run gate's refusal of a full storage does. */
const mentionsUsagePage = (text: string | null | undefined) => !!text && text.includes(usageAddress());

/** Where `text` has the address of a team's Billing page, as the refusals about its chats and shares do. */
function teamBillingAddress(text: string): { team: string; from: number; to: number } | null {
  const teams = `${window.location.origin}/t/`, from = text.indexOf(teams);
  const path = from < 0 ? null : /^([a-z0-9-]+)\/billing/.exec(text.slice(from + teams.length));
  return path ? { team: path[1]!, from, to: from + teams.length + path[0].length } : null;
}

/** A message with this installation's plan page, Settings → Billing, a team's Billing page and Settings → Workspace &
 * limits as links, such as a refusal at one of a plan's limits; other text as it is. Inside the iPhone app the message
 * offers no plan (`shownMessage`). */
export function PlanLinkText({ text: message }: { text: string }) {
  const text = shownMessage(message);
  const team = teamBillingAddress(text);
  if (team)
    return (
      <>
        {text.slice(0, team.from)}
        <AppLink href={teamBillingPath(team.team)} className="font-medium underline underline-offset-4">
          Billing
        </AppLink>
        {text.slice(team.to)}
      </>
    );
  const links = [
    { address: plansAddress(), to: APP_ROUTE_PATHS.plans, hash: undefined },
    { address: billingAddress(), to: APP_ROUTE_PATHS.settingsBilling, hash: undefined },
    { address: usageAddress(), to: APP_ROUTE_PATHS.settingsUsage, hash: "storage" },
  ];
  // Each link where the text names it, in order: a full storage's refusal may name the plans after Settings → Workspace & limits.
  const found = links
    .map((link) => ({ ...link, at: text.indexOf(link.address) }))
    .filter((link) => link.at >= 0)
    .sort((left, right) => left.at - right.at);
  if (!found.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let from = 0;
  for (const link of found) {
    if (link.at < from) continue;
    parts.push(text.slice(from, link.at));
    parts.push(
      <Link key={link.at} to={link.to} {...(link.hash ? { hash: link.hash } : {})} className="font-medium underline underline-offset-4">
        {link.address}
      </Link>,
    );
    from = link.at + link.address.length;
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}

/** Reads the account's storage and plan again when one of `messages` is the run gate's refusal: its storage filled up,
 * or its plan ended and Free holds less. */
export function useStorageRefusalRefresh(...messages: Array<string | null | undefined>) {
  const full = messages.some(mentionsUsagePage);
  useEffect(() => {
    if (!full) return;
    void refreshStorage();
    void refreshBilling();
  }, [full]);
}
