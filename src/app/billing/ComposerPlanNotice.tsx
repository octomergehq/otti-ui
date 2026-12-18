/**
 * The composer's side of the run gate:
 * where billing is on and the account may not run agents, the chat composer
 * and New chat say "Agents run with a plan." with a way to the plans (and the
 * free trial a plan offers the account), or,
 * after a free trial whose first payment failed, a way to pay it, and Send
 * waits. The server refuses such input anyway (402 `plan_required`, its
 * message naming `<origin>/plans`, or `<origin>/settings/billing` after a
 * trial's failed payment); when that refusal shows, its address is a link, and
 * the app reads the account's billing again so the notice follows.
 *
 * The same for a full storage:
 * where the account's workspace and conversations fill the storage they share,
 * the composer says so with a way to Settings → Workspace & limits, and Send waits; the
 * server's refusal (402 `storage_full`) names `<origin>/settings/usage#conversations`.
 */
import { useEffect, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { api, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { ChatBanner } from "@/app/chat/chat-banner";
import { USAGE_SETTINGS_PATH } from "../../../shared/account-storage";
import { BILLING_PLANS_PATH, BILLING_SETTINGS_PATH } from "../../../shared/billing";
import { refreshBilling, useBilling } from "./billing-api";

/** Whether Send waits for a plan. A remediation chat's input (`exempt`) never does. Unknown is not a refusal. */
export function usePlanRequired(exempt = false): boolean {
  const { billing } = useBilling({ enabled: !exempt });
  return !exempt && !!billing && !billing.access.canRunAgents;
}

export function ComposerPlanNotice() {
  const { billing } = useBilling();
  const failed = billing?.subscription?.trialPaymentFailed === true;
  const trial = billing?.plans.find((plan) => plan.trial) ?? null;
  const to = failed ? APP_ROUTE_PATHS.settingsBilling : APP_ROUTE_PATHS.plans;
  const label = failed ? "Update payment method" : trial?.trial ? "Start a free trial" : "Choose a plan";
  return (
    <ChatBanner
      type="info"
      message={
        failed
          ? "Your free trial has ended and its first payment failed: agents run again once it's paid."
          : trial?.trial
            ? `Agents run with a plan. ${trial.name} is free for ${trial.trial.days} days.`
            : "Agents run with a plan."
      }
      action={{
        label,
        onClick: () => undefined,
        reactNode: (
          <Button asChild size="sm" className="h-6 px-2 text-xs">
            <Link to={to}>{label}</Link>
          </Button>
        ),
      }}
    />
  );
}

/** The account's storage, read for the composer (`getStorage`), and again every 15 seconds while it is full, so that
 * space freed elsewhere lets Send go within seconds. */
export const STORAGE_QUERY_KEY = ["getStorage"] as const;

/** Whether Send waits for space: the account's workspace and conversations fill the storage they share. A remediation
 * chat's input (`exempt`) never does. Unknown is not a refusal. */
export function useStorageFull(exempt = false): boolean {
  const query = api.getStorage.useQuery({
    queryKey: [...STORAGE_QUERY_KEY],
    queryData: {},
    enabled: !exempt,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: (current) => (current.state.data?.status === 200 && storageIsFull(current.state.data.payload) ? 15_000 : false),
  });
  return !exempt && query.data?.status === 200 && storageIsFull(query.data.payload);
}

const storageIsFull = (storage: { shared: boolean; usedBytes: number; limitBytes: number }) => storage.shared && storage.usedBytes >= storage.limitBytes;

/** Reads the account's storage again: after a deletion, or a refusal that says it is full. */
export const refreshStorage = () => queryClient.invalidateQueries({ queryKey: [...STORAGE_QUERY_KEY] });

export function ComposerStorageNotice() {
  return (
    <ChatBanner
      type="warning"
      message="Your storage is full, so agents take no new work. Delete conversations you no longer need, or archive branches, to run them again."
      action={{
        label: "See what holds it",
        onClick: () => undefined,
        reactNode: (
          <Button asChild size="sm" className="h-6 px-2 text-xs">
            <Link to={APP_ROUTE_PATHS.settingsUsage} hash="conversations">
              See what holds it
            </Link>
          </Button>
        ),
      }}
    />
  );
}

const plansAddress = () => `${window.location.origin}${BILLING_PLANS_PATH}`;
const billingAddress = () => `${window.location.origin}${BILLING_SETTINGS_PATH}`;
const usageAddress = () => `${window.location.origin}${USAGE_SETTINGS_PATH}#conversations`;

/** Whether a message names this installation's plan page (or Settings → Billing), as the run gate's refusal does. */
export const mentionsPlansPage = (text: string | null | undefined) => !!text && (text.includes(plansAddress()) || text.includes(billingAddress()));

/** Whether a message names Settings → Workspace & limits, as the run gate's refusal of a full storage does. */
const mentionsUsagePage = (text: string | null | undefined) => !!text && text.includes(usageAddress());

/** A message with this installation's plan page, Settings → Billing and Settings → Workspace & limits as links, such as the run
 * gate's refusals; other text as it is. */
export function PlanLinkText({ text }: { text: string }) {
  const links = [
    { address: plansAddress(), to: APP_ROUTE_PATHS.plans, hash: undefined },
    { address: billingAddress(), to: APP_ROUTE_PATHS.settingsBilling, hash: undefined },
    { address: usageAddress(), to: APP_ROUTE_PATHS.settingsUsage, hash: "conversations" },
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

/** Reads the account's billing again when one of `messages` is the run gate's refusal: the plan may have ended; and
 * its storage, when one says the storage is full. */
export function usePlanRefusalRefresh(...messages: Array<string | null | undefined>) {
  const refused = messages.some(mentionsPlansPage);
  const full = messages.some(mentionsUsagePage);
  useEffect(() => {
    if (refused) void refreshBilling();
  }, [refused]);
  useEffect(() => {
    if (full) void refreshStorage();
  }, [full]);
}
