/**
 * The app-wide billing banners, where billing is on:
 * a failed payment (past due: the plan stays on while Polar retries;
 * a free trial's failed first payment leaves the account on Free until it is
 * paid), a cancellation that ends the plan (or the
 * trial) on a date, with what Free holds less than the account does then, a seat held for the
 * account from the waitlist, and, for a team's admins, a failed payment of
 * the team's Team plan. Each can be dismissed for
 * the rest of the day in this browser (local storage); a new event (another
 * failed payment, another date, another offer) shows again. The billing pages
 * themselves, which show the same state, show no banner. Neither does the iPhone
 * app, which offers no plan and no payment.
 */
import { useState } from "react";
import { Link, useLocation } from "@richie-router/react";
import { ArrowRight, CircleAlert, Clock, Loader2, Ticket, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { AppLink } from "@/app/teams/team-ui";
import { teamBillingPath } from "../../../shared/teams";
import { openBillingPortal, useBilling } from "./billing-api";
import { offersPlans } from "./plan-offers";
import { formatWorkspaceBytes } from "../../../shared/billing-plans";
import { formatBillingDate, formatBillingDateTime, isEntitled, localDay } from "./billing-format";
import { useAccountStorage } from "./ComposerStorageNotice";

type BannerKind = "past-due" | "seat-offer" | "ending" | "team-past-due";
type Banner = {
  kind: BannerKind;
  key: string;
  tone: "error" | "warn" | "ok";
  icon: LucideIcon;
  text: string;
  action: { kind: "portal" } | { kind: "plans" } | { kind: "settings" } | { kind: "team"; slug: string };
};

const DISMISSED_PREFIX = "r5d:billing-banner:";
const PAGES_WITHOUT_BANNERS: readonly string[] = [APP_ROUTE_PATHS.plans, APP_ROUTE_PATHS.billingReturn, APP_ROUTE_PATHS.settingsBilling];
/** A team's Billing tab, which shows its Team plan's state itself. */
const TEAM_BILLING_PAGE = /^\/t\/[^/]+\/billing$/;

const dismissalKey = (banner: Pick<Banner, "kind" | "key">) => `${DISMISSED_PREFIX}${banner.kind}:${banner.key}`;

function dismissedToday(banner: Banner): boolean {
  try {
    return window.localStorage.getItem(dismissalKey(banner)) === localDay();
  } catch {
    return false;
  }
}

function rememberDismissal(banner: Banner) {
  try {
    // Yesterday's dismissals of other events are no longer needed.
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(DISMISSED_PREFIX) && window.localStorage.getItem(key) !== localDay()) window.localStorage.removeItem(key);
    }
    window.localStorage.setItem(dismissalKey(banner), localDay());
  } catch {
    /* Storage may be unavailable: the banner is dismissed until the page reloads. */
  }
}

const TONES: Record<Banner["tone"], string> = {
  error: "border-destructive/30 bg-destructive/10 text-destructive",
  warn: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  ok: "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
};

export function BillingBanners({ enabled, mobileHeaderOffsetReserved = false }: { enabled: boolean; mobileHeaderOffsetReserved?: boolean }) {
  const { pathname } = useLocation();
  const { billing } = useBilling({ enabled, poll: true });
  // Dismissed in this page's life, beside the day's dismissals kept in storage.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [opening, setOpening] = useState(false);
  const page = pathname.replace(/\/+$/, "");
  const ending = billing?.subscription && billing.subscription.status !== "past_due" && billing.subscription.cancelAtPeriodEnd && isEntitled(billing.subscription) ? billing.subscription : null;
  // What the account holds matters only while its plan ends: Free, which follows, holds less.
  const storage = useAccountStorage(enabled && !!ending);
  if (!offersPlans || !billing || PAGES_WITHOUT_BANNERS.includes(page) || TEAM_BILLING_PAGE.test(page)) return null;

  const banners: Banner[] = [];
  const subscription = billing.subscription;
  if (subscription?.status === "past_due")
    banners.push({
      kind: "past-due",
      key: subscription.pastDueAt ?? "now",
      tone: "error",
      icon: CircleAlert,
      text: subscription.trialPaymentFailed
        ? "Your free trial has ended and its first payment failed. You're on Free until it's paid."
        : "Your last payment failed. Update your payment method to keep your plan.",
      action: { kind: "portal" },
    });
  // A team's Team plan whose payment failed, for its admins: the team's Billing tab opens its portal.
  for (const team of billing.teams)
    if (team.role === "admin" && team.subscription?.status === "past_due")
      banners.push({
        kind: "team-past-due",
        key: `${team.id}:${team.subscription.pastDueAt ?? "now"}`,
        tone: "error",
        icon: CircleAlert,
        text: `${team.name}'s last payment for the Team plan failed. Update its payment method to keep the plan.`,
        action: { kind: "team", slug: team.slug },
      });
  const offer = billing.seats.waitlist?.state === "offered" ? billing.seats.waitlist : null;
  if (offer && billing.access.reason === "free") {
    const until = formatBillingDateTime(offer.offerExpiresAt ?? billing.seats.heldUntil);
    banners.push({
      kind: "seat-offer",
      key: offer.offerExpiresAt ?? billing.seats.heldUntil ?? "now",
      tone: "ok",
      icon: Ticket,
      text: until ? `A seat is held for you until ${until}.` : "A seat is held for you.",
      action: { kind: "plans" },
    });
  }
  if (ending) {
    const ends = formatBillingDate(ending.endsAt ?? ending.currentPeriodEnd);
    const free = billing.freePlan?.limits.workspaceBytes ?? null;
    const over = storage?.shared && free !== null && storage.usedBytes >= free ? ` You hold ${formatWorkspaceBytes(storage.usedBytes)} and Free holds ${formatWorkspaceBytes(free)}, so agents take no new work then until you free space.` : "";
    banners.push({
      kind: "ending",
      key: ending.endsAt ?? ending.currentPeriodEnd ?? "now",
      tone: "warn",
      icon: Clock,
      text: `${ending.status === "trialing" ? `Your free trial ends ${ends ? `on ${ends}` : "soon"} without a charge.` : `Your plan ends ${ends ? `on ${ends}` : "at the end of this period"}.`} You go on with Free after it.${over}`,
      action: { kind: "settings" },
    });
  }
  const shown = banners.filter((banner) => !dismissed.has(dismissalKey(banner)) && !dismissedToday(banner));
  if (!shown.length) return null;

  const dismiss = (banner: Banner) => {
    rememberDismissal(banner);
    setDismissed((current) => new Set([...current, dismissalKey(banner)]));
  };
  const portal = async () => {
    setOpening(true);
    const result = await openBillingPortal();
    if (result.ok && result.leaving) return; // The page is going to Polar's portal.
    setOpening(false);
    if (!result.ok) toast.error("The billing portal didn't open", result.refusal.message);
  };

  return (
    <div className={cn(!mobileHeaderOffsetReserved && "mt-12 md:mt-0")}>
      {shown.map((banner) => {
        const Icon = banner.icon;
        const link = "inline-flex shrink-0 items-center gap-1 font-medium underline-offset-4 hover:underline";
        return (
          <div key={`${banner.kind}:${banner.key}`} role="status" className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-xs", TONES[banner.tone])}>
            <Icon aria-hidden className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">{banner.text}</span>
            {banner.action.kind === "portal" ? (
              <button type="button" className={cn(link, "cursor-pointer disabled:opacity-60")} disabled={opening} onClick={() => void portal()}>
                {opening ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : null}
                Update payment method
                <ArrowRight aria-hidden className="h-3.5 w-3.5" />
              </button>
            ) : banner.action.kind === "team" ? (
              <AppLink href={teamBillingPath(banner.action.slug)} className={link}>
                The team's Billing
                <ArrowRight aria-hidden className="h-3.5 w-3.5" />
              </AppLink>
            ) : (
              <Link to={banner.action.kind === "plans" ? APP_ROUTE_PATHS.plans : APP_ROUTE_PATHS.settingsBilling} className={link}>
                {banner.action.kind === "plans" ? "Choose a plan" : "Settings → Billing"}
                <ArrowRight aria-hidden className="h-3.5 w-3.5" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => dismiss(banner)}
              aria-label="Dismiss for today"
              title="Dismiss for today"
              className="-my-1 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-background/40"
            >
              <X aria-hidden className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
