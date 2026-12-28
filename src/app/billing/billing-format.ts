/**
 * How billing reads in the app: prices as the cards show
 * them, dates, a plan's name, and a subscription's status in words. Every
 * number comes from the billing view; nothing here knows a price.
 */
import { ENTITLED_SUBSCRIPTION_STATUSES, type BillingSubscriptionView, type BillingView } from "../../../shared/billing";
import { accessPlanName, formatUsd, type BillingInterval, type BillingPlanId } from "../../../shared/billing-plans";

export const INTERVAL_UNIT: Readonly<Record<BillingInterval, string>> = { month: "month", year: "year" };
export const INTERVAL_ADVERB: Readonly<Record<BillingInterval, string>> = { month: "monthly", year: "yearly" };

/** "$20/month". */
export const priceText = (cents: number, interval: BillingInterval) => `${formatUsd(cents)}/${INTERVAL_UNIT[interval]}`;

/** "December 11, 2026", or null for no date. */
export function formatBillingDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { dateStyle: "long" });
}

/** "Dec 11": a date in a one-line status. */
export function formatShortDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { dateStyle: "medium" });
}

/** "Nov 14, 2026, 5:21 PM": a seat held for hours, where the time matters. */
export function formatBillingDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** A plan's name as the view names it, else as the configuration does ("Team" for the Team plan). */
export function planName(id: BillingPlanId | string, view?: Pick<BillingView, "plans"> | null): string {
  const shown = view?.plans.find((plan) => plan.id === id);
  if (shown) return shown.name;
  return accessPlanName(id);
}

/** Whether a subscription gives its plan now: the server's word (`entitled`) where the view has it, else its status. */
export const isEntitled = (subscription: { status: string; entitled?: boolean }) =>
  subscription.entitled ?? (ENTITLED_SUBSCRIPTION_STATUSES as readonly string[]).includes(subscription.status);

/** When the Team plan that covers the account ends, for one that is cancelled: " It ends on January 27, 2027, and you go on
 * with Free after it.", or nothing. */
export function teamPlanEndText(view: Pick<BillingView, "access" | "teams" | "subscription" | "comp">): string {
  const covering = view.teams.find((team) => team.id === view.access.team?.id)?.subscription;
  if (!covering?.entitled || !covering.cancelAtPeriodEnd) return "";
  const ends = formatBillingDate(covering.endsAt ?? covering.currentPeriodEnd);
  // Unless another team covers the account, or it has a plan of its own.
  const alone = !view.comp && !(view.subscription && isEntitled(view.subscription)) && view.teams.filter((team) => team.subscription?.entitled).length === 1;
  return ` It ends ${ends ? `on ${ends}` : "at the end of this period"}${alone ? ", and you go on with Free after it" : ""}.`;
}

export type BillingTone = "ok" | "warn" | "error" | "muted";

/** What a subscription's status in words reads: an account's or a team's. */
type StatusFacts = Pick<BillingSubscriptionView, "status" | "cancelAtPeriodEnd" | "currentPeriodEnd" | "endsAt" | "endedAt" | "pastDueAt"> & {
  entitled?: boolean;
  trialEnd?: string | null;
  trialPaymentFailed?: boolean;
};

/**
 * A subscription's status in words: in its free trial (until a date, or ending without a charge), its trial's first
 * payment failed, active and renewing on its period's end, ending (cancelled at the period's end), past due since the
 * failed payment, or ended.
 */
export function subscriptionStatus(subscription: StatusFacts): { label: string; text: string; tone: BillingTone } {
  const renews = formatBillingDate(subscription.currentPeriodEnd);
  if (subscription.trialPaymentFailed) return { label: "Payment failed", text: "The first payment after your free trial failed", tone: "error" };
  if (subscription.status === "past_due") {
    const since = formatBillingDate(subscription.pastDueAt);
    return { label: "Past due", text: since ? `Past due since ${since}` : "Past due", tone: "error" };
  }
  if (subscription.status === "trialing") {
    const ends = formatBillingDate(subscription.trialEnd ?? subscription.currentPeriodEnd);
    if (subscription.cancelAtPeriodEnd) return { label: "Trial ending", text: ends ? `Free trial, ends on ${ends} without a charge` : "Free trial, ends without a charge", tone: "warn" };
    return { label: "Free trial", text: ends ? `Free trial until ${ends}` : "Free trial", tone: "ok" };
  }
  if (isEntitled(subscription)) {
    if (subscription.cancelAtPeriodEnd) {
      const ends = formatBillingDate(subscription.endsAt ?? subscription.currentPeriodEnd);
      return { label: "Ending", text: ends ? `Ends on ${ends}` : "Ends at the end of this period", tone: "warn" };
    }
    return { label: "Active", text: renews ? `Active, renews on ${renews}` : "Active", tone: "ok" };
  }
  if (subscription.status === "incomplete") return { label: "Incomplete", text: "The first payment didn't complete", tone: "warn" };
  if (subscription.status === "paused") return { label: "Paused", text: "Paused", tone: "muted" };
  const ended = formatBillingDate(subscription.endedAt ?? subscription.endsAt);
  return { label: "Ended", text: ended ? `Ended on ${ended}` : "Ended", tone: "muted" };
}

/** The plans by name with their lowest monthly price, for summaries: "Standard or Pro, from $20/month.", and the free
 * trial where one is offered: "Standard is free for 7 days." */
export function plansSummary(view: Pick<BillingView, "plans">): string {
  const names = view.plans.map((plan) => plan.name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : (names[0] ?? "A plan");
  const monthly = view.plans.map((plan) => plan.prices.month);
  const trial = view.plans.find((plan) => plan.trial);
  const offer = trial?.trial ? ` ${trial.name} is free for ${trial.trial.days} days.` : "";
  return monthly.length ? `${list}, from ${priceText(Math.min(...monthly), "month")}.${offer}` : `${list}.${offer}`;
}

/** The day a free trial of `days` started now ends, as the plan cards name it (Polar's checkout says the exact one). */
export function trialEndText(days: number, now = new Date()): string {
  return formatBillingDate(new Date(now.getTime() + days * 86_400_000).toISOString()) ?? `${days} days from now`;
}

/** Today in this browser's time zone, as dismissals for the day are kept. */
export function localDay(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
