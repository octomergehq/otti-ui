/**
 * `/t/<team>/billing`: the team page's Billing tab, where billing is on. Every member
 * sees whether the Team plan covers the team; its admins see how it is billed (the interval, the status, the members
 * against Polar's seats, the price), switch between monthly and yearly, open Polar's portal as the team's billing
 * manager, and, without a plan, buy it: Polar's checkout for every member.
 */
import { useState, type ReactNode } from "react";
import { ArrowRight, ExternalLink, Loader2, Repeat } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Onboarding } from "@/app/chat/onboarding";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { Callout, STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { ErrorState, LoadingState, SettingsCard, StatusBadge, TOUCH_BUTTON, useConfirm } from "@/app/settings/settings-ui";
import { TeamPageFrame } from "@/app/team-list/TeamPageFrame";
import { useTeamTabCounts } from "@/app/team-list/team-list-data";
import { changeTeamInterval, openTeamBillingPortal, useTeamBilling } from "@/app/billing/billing-api";
import { offersPlans } from "@/app/billing/plan-offers";
import { IntervalToggle, NoticeCallout } from "@/app/billing/billing-controls";
import { formatBillingDate, formatBillingDateTime, INTERVAL_ADVERB, INTERVAL_UNIT, subscriptionStatus } from "@/app/billing/billing-format";
import { TeamPlanCard, TeamUnavailable, teamCostText, useTeamCheckout } from "@/app/billing/TeamPlan";
import type { BillingTeamSubscriptionView, TeamBillingView, TeamPlanView } from "../../../shared/billing";
import { formatUsd, formatWorkspaceBytes, formatWorkspaceFiles, type BillingInterval } from "../../../shared/billing-plans";
import { TeamNotFound } from "./team-page";

export function TeamBillingPage({ team }: { team: string }) {
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return <TeamBilling team={team} />;
}

function TeamBilling({ team }: { team: string }) {
  const teamQuery = api.getTeam.useQuery({ queryKey: ["getTeam", team], queryData: { params: { team } }, retry: false });
  const billingQuery = useTeamBilling(team);
  const tabs = useTeamTabCounts(team);
  if (teamQuery.isLoading)
    return (
      <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading…
      </div>
    );
  if (teamQuery.error || teamQuery.data?.status !== 200) return <TeamNotFound />;
  const { team: view, members } = teamQuery.data.payload;
  const billing = billingQuery.data?.status === 200 ? billingQuery.data.payload : null;
  return (
    <TeamPageFrame team={view} members={members} tabs={tabs} current="billing">
      {billing ? (
        <TeamBillingContent view={billing} />
      ) : billingQuery.isError ? (
        <ErrorState message={apiErrorMessage(billingQuery.error, "Could not load the team's billing.")} onRetry={() => void billingQuery.refetch()} />
      ) : (
        <LoadingState label="Loading the team's billing…" />
      )}
    </TeamPageFrame>
  );
}

function TeamBillingContent({ view }: { view: TeamBillingView }) {
  if (!offersPlans) return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Billing isn't available in the app.</p>;
  if (!view.offered || !view.plan)
    return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">This installation has no plans: there's nothing to pay for.</p>;
  const current = view.subscription?.entitled ? view.subscription : null;
  return current ? <Covered view={view} plan={view.plan} subscription={current} /> : <NotCovered view={view} plan={view.plan} />;
}

/** Each member's limits in a sentence. */
function limitsText(plan: TeamPlanView): string {
  return `${plan.limits.maxParallelRuns.toLocaleString("en-US")} agents at once and a workspace of ${formatWorkspaceBytes(plan.limits.workspaceBytes)} and ${formatWorkspaceFiles(plan.limits.workspaceFiles)} each, with ${formatWorkspaceBytes(plan.limits.projectHistoryBytes)} of history per project`;
}

/** Manage billing: Polar's customer portal for the team, opened as one of its billing managers, made per click. */
function TeamPortalButton({ team, variant = "default" }: { team: string; variant?: "default" | "outline" }) {
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    const result = await openTeamBillingPortal(team);
    if (result.ok) return; // The page is going to Polar's portal.
    setOpening(false);
    toast.error("The billing portal didn't open", result.refusal.message);
  };
  return (
    <Button type="button" variant={variant} className={TOUCH_BUTTON} disabled={opening} onClick={() => void open()}>
      {opening ? <Loader2 aria-hidden className="animate-spin" /> : <ExternalLink aria-hidden />}
      Manage billing
    </Button>
  );
}

function Facts({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
      {items.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The team on the Team plan: what it gives every member, and for its admins how it is billed and managed. */
function Covered({ view, plan, subscription }: { view: TeamBillingView; plan: TeamPlanView; subscription: BillingTeamSubscriptionView }) {
  const admin = view.team.role === "admin";
  const ends = subscription.cancelAtPeriodEnd ? formatBillingDate(subscription.endsAt ?? subscription.currentPeriodEnd) : null;
  return (
    <div className="max-w-3xl space-y-6">
      {subscription.status === "past_due" ? (
        admin ? (
          <Callout tone="error" role="alert" title="The team's last payment failed." actions={view.portal ? <TeamPortalButton team={view.team.slug} /> : null}>
            <p>Update the payment method in Manage billing. Members keep the plan while Polar tries the payment again.</p>
          </Callout>
        ) : (
          <Callout tone="warn" title="The team's last payment failed.">
            <p>Its admins are updating the payment method. Members keep the plan while Polar tries the payment again.</p>
          </Callout>
        )
      ) : null}
      <Callout tone={subscription.cancelAtPeriodEnd ? "warn" : "ok"} title={`${view.team.name} is on the Team plan`}>
        <p>
          Every member, {admin ? "admins included" : "you included"}, has Standard's limits: {limitsText(plan)}. The team shares any number of chats, and
          whole branches and projects.
        </p>
        {subscription.cancelAtPeriodEnd ? (
          <p>{ends ? `It ends on ${ends}` : "It ends at the end of this period"}. Members without a plan of their own go on with Free after it.</p>
        ) : null}
        {admin ? null : <p>Its admins manage the plan on this tab.</p>}
      </Callout>
      {admin ? <AdminBilling view={view} plan={plan} subscription={subscription} /> : null}
    </div>
  );
}

/** How the team's plan is billed, and what its admins can change: the interval here, the rest in Polar's portal. */
function AdminBilling({ view, plan, subscription }: { view: TeamBillingView; plan: TeamPlanView; subscription: BillingTeamSubscriptionView }) {
  const { confirm, dialog } = useConfirm();
  const [switching, setSwitching] = useState(false);
  const status = subscriptionStatus(subscription);
  const started = formatBillingDate(subscription.startedAt);
  const other: BillingInterval = subscription.interval === "month" ? "year" : "month";
  const members = view.team.memberCount;
  const sync = view.sync;

  const switchInterval = async () => {
    const yes = await confirm({
      title: `Bill ${view.team.name} ${INTERVAL_ADVERB[other]}?`,
      description: (
        <>
          {formatUsd(plan.seatPrices[other])} per person per {INTERVAL_UNIT[other]}: {teamCostText(plan, members, other)}. The new period starts today, and Polar
          prorates what is left of the current one on the invoice.
        </>
      ),
      confirmLabel: `Bill ${INTERVAL_ADVERB[other]}`,
    });
    if (!yes) return;
    setSwitching(true);
    const result = await changeTeamInterval(view.team.slug, other);
    setSwitching(false);
    if (result.ok) toast(`${view.team.name} is billed ${INTERVAL_ADVERB[other]} from today.`);
    else toast.error("The billing period didn't change", result.refusal.message);
  };

  return (
    <>
      {dialog}
      {sync && !sync.inStep ? (
        <Callout tone="info" role="status" title={`Polar bills ${subscription.seats ?? "?"} ${subscription.seats === 1 ? "seat" : "seats"}; the team has ${members} ${members === 1 ? "member" : "members"}.`}>
          <p>
            {sync.error
              ? `Polar refused the last update (${sync.error}). It's sent again until it goes through, and every member is covered meanwhile.`
              : "The seat count follows the team within a minute; every member is covered meanwhile."}
          </p>
        </Callout>
      ) : null}
      <SettingsCard className="space-y-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-lg font-semibold tracking-tight">{plan.name}</p>
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        </div>
        <Facts
          items={[
            ["Price", <span className="tabular-nums">{formatUsd(plan.seatPrices[subscription.interval])} per person per {INTERVAL_UNIT[subscription.interval]}</span>],
            ["Members", <span className="tabular-nums">{members.toLocaleString("en-US")}</span>],
            [
              "Billed",
              <span className="tabular-nums">
                {subscription.interval === "year" ? "Yearly" : "Monthly"}: {formatUsd(subscription.amount)}/{INTERVAL_UNIT[subscription.interval]}
                {subscription.seats !== null ? ` for ${subscription.seats.toLocaleString("en-US")} ${subscription.seats === 1 ? "seat" : "seats"}` : ""}
              </span>,
            ],
            ["Status", <span className={cn(status.tone === "error" && "font-medium text-destructive", status.tone === "warn" && "text-amber-700 dark:text-amber-300")}>{status.text}</span>],
            ...(started ? ([["Since", started]] as Array<[string, ReactNode]>) : []),
          ]}
        />
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {view.portal ? <TeamPortalButton team={view.team.slug} variant="outline" /> : null}
          <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={switching || !view.checkout.available} title={view.checkout.available ? undefined : (view.checkout.reason ?? undefined)} onClick={() => void switchInterval()}>
            {switching ? <Loader2 aria-hidden className="animate-spin" /> : <Repeat aria-hidden />}
            Bill {INTERVAL_ADVERB[other]}
          </Button>
        </div>
      </SettingsCard>
      <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
        <li>Each member who joins adds a seat, and each one who leaves or is removed takes one away. Polar prorates every change on the next invoice.</li>
        <li>
          Manage billing opens Polar's portal for the team: the payment method, invoices and receipts, and cancelling. A cancelled plan runs until its
          period ends, and members without a plan of their own go on with Free after it. A team whose plan still renews can't be deleted.
        </li>
        <li>The payment method entered at checkout stays on file when admins change: update it in Manage billing.</li>
      </ul>
    </>
  );
}

/** A Team subscription that no longer covers the team, by what happened to it. */
function lapsedTitle(subscription: BillingTeamSubscriptionView, team: string): string {
  if (subscription.status === "incomplete") return `The first payment of ${team}'s Team plan didn't complete.`;
  if (subscription.status === "paused") return `${team}'s Team plan is paused.`;
  const ended = formatBillingDate(subscription.endedAt ?? subscription.endsAt);
  return ended ? `${team}'s Team plan ended on ${ended}.` : `${team}'s Team plan has ended.`;
}

/** The team without a plan: its members are told who buys it; its admins get the checkout. */
function NotCovered({ view, plan }: { view: TeamBillingView; plan: TeamPlanView }) {
  const admin = view.team.role === "admin";
  const lapsed = view.subscription && !view.subscription.entitled ? view.subscription : null;
  return (
    <div className="max-w-3xl space-y-5">
      {lapsed ? (
        <Callout tone="info" title={lapsedTitle(lapsed, view.team.name)}>
          <p>Members without a plan of their own are on Free.</p>
        </Callout>
      ) : null}
      {admin ? (
        <TeamCheckout view={view} plan={plan} />
      ) : (
        <Callout tone="info" title={`${view.team.name} isn't on the Team plan`}>
          <p>
            Its admins can buy it here: every member then has Standard's limits, and the team shares any number of chats, and whole branches and
            projects, for {formatUsd(plan.seatPrices.month)} per person per month, paid by the team.
          </p>
        </Callout>
      )}
    </div>
  );
}

/** The Team checkout on the Billing tab: the seats the team needs, a checkout another admin has open, and the card. */
function TeamCheckout({ view, plan }: { view: TeamBillingView; plan: TeamPlanView }) {
  const [period, setPeriod] = useState<BillingInterval>("month");
  const { pending, notice, checkout } = useTeamCheckout("team");
  const members = view.team.memberCount;
  const seatsShort = view.seats && !view.seats.available ? view.seats : null;
  const disabled = !view.checkout.available || !!seatsShort || pending !== null;
  const heldUntil = view.openCheckout ? formatBillingDateTime(view.openCheckout.heldUntil) : null;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        One plan for the whole team: every member has Standard's limits, and the team gets one bill that follows its members.
      </p>
      <NoticeCallout notice={notice} />
      {!view.checkout.available ? <TeamUnavailable reason={view.checkout.reason} /> : null}
      {seatsShort ? (
        <Callout tone="warn" title={`${view.team.name} needs ${seatsShort.needed} free ${seatsShort.needed === 1 ? "seat" : "seats"}, and ${seatsShort.free} ${seatsShort.free === 1 ? "is" : "are"} free right now.`}>
          <p>Every member of a team on the Team plan takes one of this installation's seats. Try again later.</p>
        </Callout>
      ) : null}
      {view.openCheckout ? (
        <Callout tone="info" role="status" title={`${view.openCheckout.startedBy.name} started a checkout for the team.`}>
          <p>{heldUntil ? `It holds the team's seats until ${heldUntil}. ` : ""}Starting another one replaces it.</p>
        </Callout>
      ) : null}
      <IntervalToggle value={period} onChange={setPeriod} disabled={pending !== null} />
      <TeamPlanCard plan={plan} interval={period}>
        <div className="space-y-3">
          <p className="text-sm">
            {view.team.name}: <span className="font-medium tabular-nums">{teamCostText(plan, members, period)}</span>.
          </p>
          <Button type="button" className={cn(STEP_BUTTON, "w-full sm:w-auto")} disabled={disabled} onClick={() => void checkout(view.team.slug, period)}>
            {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
            {pending ? "Opening checkout…" : "Continue to checkout"}
            {pending ? null : <ArrowRight aria-hidden />}
          </Button>
          <p className="text-xs text-muted-foreground">
            Polar, the merchant of record, takes the payment. You become the team's billing contact there, and its other admins can manage the plan too.
          </p>
        </div>
      </TeamPlanCard>
    </>
  );
}
