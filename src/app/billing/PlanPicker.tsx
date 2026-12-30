/**
 * The plan picker: Free, which every account has without another plan, the
 * plans as cards, the seats and the seat waitlist, and Continue to checkout.
 * `/plans` and Settings → Billing show it (`surface` says which, and the
 * checkout returns there).
 *
 * Everything shown comes from the billing view: the cards from its `freePlan`
 * and `plans` (names, prices, the free trial, the limits with the
 * installation's defaults resolved), never from numbers here. The picker reads the view with its own
 * request (`getBillingPlans`), which records `plan_viewed` on the server, and
 * follows the account's billing when that is newer.
 *
 * An account with a plan (a comp, a subscription, a team's Team plan) and an
 * administrator see why instead of the cards. On Free: the cards,
 * with checkout disabled while no seat is free for the account (all seats
 * taken: join the waitlist; waiting: its place in line) or while checkout is
 * unavailable; a seat held for it (a waitlist offer or an open checkout) says
 * until when. A plan with a free trial for the account
 * says so and starts it; an account whose trial's first payment failed is sent to
 * Polar's portal to pay it instead, and is on Free until then.
 *
 * Where billing offers the Team plan, "For you"
 * and "For a team" choose between those and the Team panel (`TeamPlan.tsx`),
 * which every account sees, a plan of its own or not: an admin buys Team for a
 * team. `/plans?plan=team` opens on Team, and `/plans?plan=standard` (the
 * landing page's free-trial button) on "For you" with Standard's card chosen:
 * the selected outline, nothing else (`readPlanIntent`).
 */
import { useEffect, useId, useState } from "react";
import { Link } from "@richie-router/react";
import { ArrowRight, Check, CircleDollarSign, ExternalLink, Gift, Loader2, Receipt, ShieldCheck } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { leaveFor } from "@/app/desktop/browser-only";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Callout, STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { ErrorState, LoadingState, useConfirm } from "@/app/settings/settings-ui";
import { AppLink } from "@/app/teams/team-ui";
import type { BillingPlanView, BillingSubscriptionView, BillingSurface, BillingView, FreePlanView } from "../../../shared/billing";
import { formatUsd, formatWorkspaceBytes, type BillingInterval, type BillingPlanId } from "../../../shared/billing-plans";
import { teamBillingPath } from "../../../shared/teams";
import { forgetPlanIntent, joinSeatWaitlist, leaveSeatWaitlist, openBillingPortal, readPlanIntent, refreshBilling, startCheckout, usePlanPickerView } from "./billing-api";
import { IntervalToggle, NoticeCallout, SegmentedToggle, type Notice } from "./billing-controls";
import { formatBillingDate, formatBillingDateTime, INTERVAL_UNIT, isEntitled, planName, priceText, subscriptionStatus, teamPlanEndText, trialEndText } from "./billing-format";
import { StorageLink, useAccountStorage } from "./ComposerStorageNotice";
import { PlanLimits } from "./PlanLimits";
import { TeamPlanPanel } from "./TeamPlan";

/** Whether the server's edition has legal pages, which the server compiles into the web app (as the app's signed-out
 * footer reads it). */
declare const __R5D_LEGAL_PAGES__: boolean | undefined;

/** What every plan has: listed once, under the cards. Chats are kept until the user deletes them: they share
 * a plan's storage with the workspace. */
const EVERY_PLAN_INCLUDES = ["Unlimited workers", "Chats kept until you delete them", "The command line, your browser and macOS virtual machines"] as const;

type Audience = "you" | "team";
const AUDIENCES: ReadonlyArray<{ id: Audience; label: string }> = [
  { id: "you", label: "For you" },
  { id: "team", label: "For a team" },
];

/** Free, as the plan the account is on: what it holds, beside no price and no button. */
function FreeCard({ plan }: { plan: FreePlanView }) {
  const id = useId();
  return (
    <article aria-labelledby={`${id}-name`} className="min-w-0 rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 id={`${id}-name`} className="text-lg font-semibold tracking-tight">
          {plan.name}
        </h3>
        <span className="inline-flex items-center rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Your plan</span>
      </div>
      <PlanLimits limits={plan.limits} className="mt-4 grid gap-x-6 gap-y-2 space-y-0 sm:grid-cols-2" />
    </article>
  );
}

function PlanCard({
  plan,
  interval,
  chosen,
  disabled,
  disabledReason,
  pending,
  onCheckout,
}: {
  plan: BillingPlanView;
  interval: BillingInterval;
  /** The plan the address or this tab named (`/plans?plan=standard`): drawn in the selected outline. */
  chosen: boolean;
  disabled: boolean;
  disabledReason: string | null;
  pending: boolean;
  onCheckout: () => void;
}) {
  const id = useId();
  const price = plan.prices[interval];
  // The free trial the account gets on this plan: Polar takes the card, $0 today.
  const trial = plan.trial;
  return (
    <article
      aria-labelledby={`${id}-name`}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card p-5 shadow-xs",
        chosen && "border-primary ring-1 ring-primary dark:border-primary",
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 id={`${id}-name`} className="text-lg font-semibold tracking-tight">
          {plan.name}
        </h3>
        {trial ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300">
            <Gift aria-hidden className="size-3" />
            {trial.days} days free
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{plan.summary}</p>

      <p className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-4xl font-semibold tabular-nums tracking-tight">{formatUsd(price)}</span>
        <span className="text-sm text-muted-foreground">/{INTERVAL_UNIT[interval]}</span>
      </p>
      <p className="mt-2 text-xs text-muted-foreground">Billed {interval === "month" ? "monthly" : "yearly"}.</p>
      {trial ? (
        <p className="mt-2 text-xs leading-relaxed text-emerald-800 dark:text-emerald-300">
          $0 today, then {priceText(price, interval)} from {trialEndText(trial.days)}. Cancel before then and pay nothing.
        </p>
      ) : null}

      <PlanLimits limits={plan.limits} className="mt-5 border-t pt-4" />

      <div className="mt-auto pt-5">
        <Button type="button" className={cn(STEP_BUTTON, "w-full")} disabled={disabled || pending} title={disabled ? (disabledReason ?? undefined) : undefined} onClick={onCheckout}>
          {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          {pending ? "Opening checkout…" : trial ? `Start ${trial.days}-day free trial` : "Continue to checkout"}
          {pending ? null : <ArrowRight aria-hidden />}
        </Button>
      </div>
    </article>
  );
}

/** What every plan has, with how many agents of one person run at once (`agents`), the prices' currency and tax, the
 * merchant of record, the free trial where one is offered and the guarantee. */
function PlanFinePrint({ agents, trialDays = null }: { agents: number | null; trialDays?: number | null }) {
  const includes = [...(agents === null ? [] : [`Up to ${agents.toLocaleString("en-US")} agents at once for each person`]), ...EVERY_PLAN_INCLUDES];
  const legal = typeof __R5D_LEGAL_PAGES__ === "boolean" ? __R5D_LEGAL_PAGES__ : false;
  return (
    <div className="min-w-0 space-y-4">
      <div className="min-w-0 rounded-lg border bg-muted/30 px-4 py-3">
        <p className="text-sm font-medium">Every plan includes</p>
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          {includes.map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <Check aria-hidden className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              {item}
            </li>
          ))}
        </ul>
      </div>
      <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
        <li className="flex items-start gap-1.5">
          <CircleDollarSign aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>Prices in US dollars. VAT is included where it applies; US, Canadian and Indian sales tax is added at checkout.</span>
        </li>
        <li className="flex items-start gap-1.5">
          <Receipt aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Payments, receipts and invoices by Polar, the merchant of record.
            {legal ? (
              <>
                {" "}
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
                  Terms
                  <span className="sr-only"> (in a new tab)</span>
                </a>{" "}
                ·{" "}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
                  Privacy
                  <span className="sr-only"> (in a new tab)</span>
                </a>
              </>
            ) : null}
          </span>
        </li>
        <li className="flex items-start gap-1.5">
          <ShieldCheck aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>14-day money-back guarantee.</span>
        </li>
        {trialDays ? (
          <li className="flex items-start gap-1.5">
            <Gift aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>
              The free trial: Polar takes your card at checkout and charges it when the {trialDays} days end, unless you cancel before in Settings → Billing. Polar
              emails you 3 days before. One free trial per person, which Polar checks at checkout by your card and your email.
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** The account's plan, for an account with a subscription: what it is and where to manage it. */
function CurrentPlan({ view, surface }: { view: BillingView; surface: BillingSurface }) {
  const subscription = view.subscription;
  const plan = planName(view.access.plan ?? subscription?.plan ?? "", view);
  const status = subscription ? subscriptionStatus(subscription) : null;
  const price = subscription ? priceText(subscription.amount, subscription.interval) : "";
  const trialEnds = subscription?.status === "trialing" ? formatBillingDate(subscription.trialEnd ?? subscription.currentPeriodEnd) : null;
  return (
    <Callout
      tone={status?.tone === "error" ? "warn" : "ok"}
      title={subscription?.status === "trialing" ? `You're on ${plan}, free until ${trialEnds ?? "your trial ends"}` : `You're on ${plan}`}
      actions={
        surface === "settings" ? null : (
          <Button asChild type="button" variant="outline" size="sm" className={STEP_BUTTON}>
            <Link to={APP_ROUTE_PATHS.settingsBilling}>Manage it in Settings → Billing</Link>
          </Button>
        )
      }
    >
      {subscription?.status === "trialing" ? (
        <p>{subscription.cancelAtPeriodEnd ? "Your free trial ends then, without a charge, and you go on with Free." : `Then ${price}, unless you cancel before.`}</p>
      ) : subscription ? (
        <p>
          {price} · {status!.text}.{subscription.cancelAtPeriodEnd ? " You go on with Free after it." : ""}
        </p>
      ) : (
        <p>Agents run on your workers with your models.</p>
      )}
    </Callout>
  );
}

/** Manage billing: Polar's customer portal, made per click. */
export function ManageBillingButton({ label = "Manage billing", size }: { label?: string; size?: "sm" }) {
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    const result = await openBillingPortal();
    if (result.ok && result.leaving) return; // The page is going to Polar's portal.
    setOpening(false);
    if (!result.ok) toast.error("The billing portal didn't open", result.refusal.message);
  };
  return (
    <Button type="button" size={size} className={STEP_BUTTON} disabled={opening} onClick={() => void open()}>
      {opening ? <Loader2 aria-hidden className="animate-spin" /> : <ExternalLink aria-hidden />}
      {label}
    </Button>
  );
}

/** Polar made the checkout without the free trial the card offered: Polar gives one trial per person, and this email
 * (or its customer) had one. The checkout charges today; the buyer decides. */
function TrialRefused({ url, plan, interval, onDismiss }: { url: string; plan: BillingPlanView; interval: BillingInterval; onDismiss: () => void }) {
  const price = plan.prices[interval];
  return (
    <Callout
      tone="warn"
      role="alert"
      focusOnMount
      className="scroll-mt-16"
      title="No free trial for this checkout"
      actions={
        <>
          <Button type="button" size="sm" className={STEP_BUTTON} onClick={() => void leaveFor(url)}>
            Continue to checkout
            <ArrowRight aria-hidden />
          </Button>
          <Button type="button" size="sm" variant="outline" className={STEP_BUTTON} onClick={onDismiss}>
            Not now
          </Button>
        </>
      }
    >
      <p>
        Polar, the payment provider, gives one free trial per person and already has one on record for your email address. This checkout charges{" "}
        {priceText(price, interval)} for {plan.name} today. Continue only if you want to subscribe now.
      </p>
    </Callout>
  );
}

/** A free trial whose first payment failed: the subscription is still the account's at
 * Polar, which retries it, so it is paid in the portal, not bought again. The account is on Free until then. */
function TrialPaymentFailed({ subscription, view }: { subscription: BillingSubscriptionView; view: BillingView }) {
  return (
    <Callout tone="error" role="alert" title="Your free trial has ended, and its first payment didn't go through" actions={view.portal ? <ManageBillingButton label="Update payment method" size="sm" /> : null}>
      <p>
        You're on Free until {priceText(subscription.amount, subscription.interval)} for {planName(subscription.plan, view)} is paid. Update your payment method in Polar's portal: Polar
        tries the payment again then, and also by itself over the next three weeks.
      </p>
    </Callout>
  );
}

/** What the account holds beside Free's storage, where it is more: agents take no new work then. Shown to an account on
 * Free, and to one whose plan ends (`from` the date it does). */
export function OverFreeStorage({ view, from = null }: { view: BillingView; from?: string | null }) {
  const storage = useAccountStorage();
  const free = view.freePlan?.limits.workspaceBytes;
  if (!storage?.shared || free === undefined || storage.usedBytes < free) return null;
  return (
    <Callout tone="warn" title={`You hold ${formatWorkspaceBytes(storage.usedBytes)}, and Free holds ${formatWorkspaceBytes(free)}`}>
      <p>
        {from ? `From ${from} on, agents` : "Agents"} take no new work until you free space or choose a plan. Nothing is deleted. <StorageLink className="font-medium underline underline-offset-4" />
      </p>
    </Callout>
  );
}

/**
 * Where the account stands for a seat, on Free: in line, all seats
 * taken, or a seat held for it. Null when a seat is simply free.
 */
function SeatStatus({ view, busy, onJoin, onLeave }: { view: BillingView; busy: boolean; onJoin: () => void; onLeave: () => void }) {
  const { seats } = view;
  const waitlist = seats.waitlist;
  if (waitlist?.state === "waiting")
    return (
      <Callout
        tone="info"
        role="status"
        title={waitlist.position !== null ? `You're #${waitlist.position.toLocaleString("en-US")} in line.` : "You're in line."}
        actions={
          <Button type="button" variant="outline" size="sm" className={STEP_BUTTON} disabled={busy} onClick={onLeave}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
            Leave the waitlist
          </Button>
        }
      >
        <p>You get an email when a seat opens, and go on with Free meanwhile.</p>
      </Callout>
    );
  const heldUntil = waitlist?.state === "offered" ? (waitlist.offerExpiresAt ?? seats.heldUntil) : seats.heldUntil;
  if (waitlist?.state === "offered" || heldUntil) {
    const until = formatBillingDateTime(heldUntil);
    return (
      <Callout tone="ok" role="status" title={until ? `A seat is held for you until ${until}.` : "A seat is held for you."}>
        <p>Choose a plan and check out before then to take it.</p>
      </Callout>
    );
  }
  if (!seats.available)
    return (
      <Callout
        tone="warn"
        role="status"
        title="All seats are taken right now."
        actions={
          <Button type="button" size="sm" className={STEP_BUTTON} disabled={busy} onClick={onJoin}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
            Join the waitlist
          </Button>
        }
      >
        <p>On the waitlist you get an email when a seat opens, and go on with Free meanwhile.</p>
      </Callout>
    );
  return null;
}

/** A subscription that no longer gives the account its plan, by what happened to it. */
function lapsedTitle(subscription: BillingSubscriptionView, view: BillingView): string {
  const plan = planName(subscription.plan, view);
  if (subscription.status === "incomplete") return `The first payment of your ${plan} plan didn't complete.`;
  if (subscription.status === "paused") return `Your ${plan} plan is paused.`;
  const ended = formatBillingDate(subscription.endedAt ?? subscription.endsAt);
  // A free trial cancelled before its end ended without a payment.
  const endedAt = subscription.endedAt ?? subscription.endsAt;
  if (subscription.trialEnd && endedAt && new Date(endedAt).getTime() <= new Date(subscription.trialEnd).getTime() + 86_400_000)
    return ended ? `Your free trial of ${plan} ended on ${ended}.` : `Your free trial of ${plan} has ended.`;
  return ended ? `Your ${plan} plan ended on ${ended}.` : `Your ${plan} plan has ended.`;
}

/** Which plan an account has that isn't on Free, and why: an administrator's exemption, a comp, its subscription, or a
 * team's Team plan. */
function AccessCallout({ view, surface }: { view: BillingView; surface: BillingSurface }) {
  const { access } = view;
  if (access.reason === "admin")
    return (
      <Callout tone="ok" title="Administrators don't need a plan.">
        <p>Your agents run with this installation's defaults.</p>
      </Callout>
    );
  if (access.reason === "comp")
    return (
      <Callout tone="ok" title={`An administrator gave you ${planName(view.comp?.plan ?? access.plan ?? "", view)}.`}>
        <p>You pay nothing for it.</p>
      </Callout>
    );
  if (access.reason === "team" && access.team)
    return (
      <Callout
        tone="ok"
        title={`You're on ${access.team.name}'s Team plan.`}
        actions={
          <Button asChild type="button" variant="outline" size="sm" className={STEP_BUTTON}>
            <AppLink href={teamBillingPath(access.team.slug)}>The team's Billing</AppLink>
          </Button>
        }
      >
        <p>The team pays for your plan, with Standard's limits.{teamPlanEndText(view)}</p>
      </Callout>
    );
  return <CurrentPlan view={view} surface={surface} />;
}

/** The plans for the account itself, on Free: Free, the seats, the waitlist, the cards and their checkout. `chosen`:
 * the plan the address or this tab named. */
function PersonalPlans({
  view,
  surface,
  period,
  onPeriod,
  chosen,
}: {
  view: BillingView;
  surface: BillingSurface;
  period: BillingInterval;
  onPeriod: (interval: BillingInterval) => void;
  chosen: BillingPlanId | null;
}) {
  const { confirm, dialog } = useConfirm();
  const [pending, setPending] = useState<{ plan: BillingPlanId; interval: BillingInterval } | null>(null);
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // A checkout Polar made without the free trial the card offered (its email had one before):
  // said here before the buyer goes there.
  const [trialRefused, setTrialRefused] = useState<{ url: string; plan: BillingPlanView; interval: BillingInterval } | null>(null);

  // Back from Polar's checkout through the browser's back-forward cache: the checkout may hold a seat now.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setPending(null);
      void refreshBilling();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const lapsed = view.subscription && !isEntitled(view.subscription) ? view.subscription : null;
  const checkoutDisabledReason = !view.checkout.available
    ? (view.checkout.reason ?? "Checkout isn't available right now.")
    : !view.seats.available
      ? view.seats.waitlist?.state === "waiting"
        ? "You're in line for a seat."
        : "All seats are taken right now."
      : null;

  const checkout = async (plan: BillingPlanView) => {
    if (pending) return;
    const interval = period;
    setPending({ plan: plan.id, interval });
    setNotice(null);
    setTrialRefused(null);
    const result = await startCheckout({ plan: plan.id, interval, surface });
    if (result.ok === "trial_refused") {
      setPending(null);
      setTrialRefused({ url: result.url, plan, interval });
      return;
    }
    if (result.ok && result.leaving) return; // The page is going to Polar's checkout.
    setPending(null);
    // The checkout, open in the browser, may hold a seat now.
    if (result.ok) return void refreshBilling();
    const { refusal } = result;
    // The seat was taken, or the account has a plan by now: the picker shows where it stands.
    if (refusal.code === "seats_full" || refusal.code === "already_subscribed") {
      await refreshBilling();
      return;
    }
    const unavailable = refusal.code === "billing_unavailable" || refusal.code === "billing_not_offered";
    setNotice({ tone: "error", title: unavailable ? "Checkout isn't available right now" : "The checkout didn't start", body: refusal.message });
  };

  const join = async () => {
    setWaitlistBusy(true);
    setNotice(null);
    const refusal = await joinSeatWaitlist(surface);
    setWaitlistBusy(false);
    // Not needed: a seat is free for the account by now, and the cards are open.
    if (refusal) setNotice(refusal.code === "waitlist_not_needed" ? { tone: "info", title: refusal.message } : { tone: "error", title: "You weren't added to the waitlist", body: refusal.message });
  };

  const leave = async () => {
    const leaving = await confirm({
      title: "Leave the waitlist?",
      description: "You lose your place in line. If you join again, you start at the back.",
      confirmLabel: "Leave the waitlist",
      destructive: true,
    });
    if (!leaving) return;
    setWaitlistBusy(true);
    setNotice(null);
    const refusal = await leaveSeatWaitlist();
    setWaitlistBusy(false);
    if (refusal) setNotice({ tone: "error", title: "You're still on the waitlist", body: refusal.message });
  };

  // A free trial whose first payment failed is paid in Polar's portal, not bought again.
  if (view.subscription?.trialPaymentFailed)
    return (
      <div className="min-w-0 space-y-5">
        <TrialPaymentFailed subscription={view.subscription} view={view} />
        <OverFreeStorage view={view} />
        {view.freePlan ? <FreeCard plan={view.freePlan} /> : null}
      </div>
    );
  const trialDays = view.plans.find((plan) => plan.trial)?.trial?.days ?? null;

  return (
    <div className="min-w-0 space-y-5">
      {dialog}
      <NoticeCallout notice={notice} />
      {trialRefused ? <TrialRefused {...trialRefused} onDismiss={() => setTrialRefused(null)} /> : null}
      {lapsed ? (
        <Callout tone="info" title={lapsedTitle(lapsed, view)}>
          <p>You're on Free now. Everything you set up is still here.</p>
        </Callout>
      ) : null}
      <OverFreeStorage view={view} />
      {!view.checkout.available ? (
        <Callout tone="warn" title="Checkout isn't available right now">
          <p>{view.checkout.reason ?? "Try again later."}</p>
        </Callout>
      ) : null}
      {view.freePlan ? <FreeCard plan={view.freePlan} /> : null}
      <SeatStatus view={view} busy={waitlistBusy} onJoin={() => void join()} onLeave={() => void leave()} />

      <IntervalToggle value={period} onChange={onPeriod} disabled={!!pending} />
      <div className={cn("grid min-w-0 gap-3", view.plans.length > 1 && "sm:grid-cols-2")}>
        {view.plans.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            interval={period}
            chosen={plan.id === chosen}
            disabled={checkoutDisabledReason !== null || (!!pending && pending.plan !== plan.id)}
            disabledReason={checkoutDisabledReason}
            pending={pending?.plan === plan.id}
            onCheckout={() => void checkout(plan)}
          />
        ))}
      </div>
      <PlanFinePrint agents={view.freePlan?.limits.maxParallelRuns ?? null} trialDays={trialDays} />
    </div>
  );
}

export function PlanPicker({ surface }: { surface: BillingSurface }) {
  const { view, query } = usePlanPickerView(surface);
  const [period, setPeriod] = useState<BillingInterval>("month");
  // What the address or this tab asked for (`readPlanIntent`): Team's panel, or a plan for the account chosen.
  const [intent] = useState(readPlanIntent);
  const [audience, setAudience] = useState<Audience>(intent === "team" ? "team" : "you");
  const [chosen, setChosen] = useState<BillingPlanId | null>(intent && intent !== "team" ? intent : null);

  if (!view) {
    if (query.isError) return <ErrorState message={apiErrorMessage(query.error, "Could not load the plans.")} onRetry={() => void query.refetch()} />;
    return <LoadingState label="Loading the plans…" />;
  }

  if (!view.offered || view.access.reason === "not_offered")
    return (
      <Callout tone="info" title="Plans aren't available here">
        <p>This installation has no plans.</p>
      </Callout>
    );

  const forYou =
    view.access.reason === "free" ? <PersonalPlans view={view} surface={surface} period={period} onPeriod={setPeriod} chosen={chosen} /> : <AccessCallout view={view} surface={surface} />;
  if (!view.teamPlan) return forYou;
  const choose = (next: Audience) => {
    if (next === audience) return;
    setAudience(next);
    // A choice of a plan for oneself forgets Team, and the Team panel forgets the plan the address named.
    if (next === "you") forgetPlanIntent();
    else if (chosen) {
      forgetPlanIntent();
      setChosen(null);
    }
  };
  return (
    <div className="min-w-0 space-y-5">
      <SegmentedToggle label="Who the plan is for" options={AUDIENCES} value={audience} onChange={choose} disabled={false} />
      {audience === "team" ? (
        <>
          <TeamPlanPanel view={view} surface={surface} interval={period} onInterval={setPeriod} />
          <PlanFinePrint agents={view.teamPlan.limits.maxParallelRuns} />
        </>
      ) : (
        forYou
      )}
    </div>
  );
}
