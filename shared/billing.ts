/**
 * Billing as the product API and the web app see it: which plan an account
 * has and why, its subscription, the seats, the seat waitlist, the plans with
 * their resolved limits, and the Team plan of the teams it is in.
 * Shared by the contract, the server and the web app.
 */
import { z } from "zod";
import { BILLING_ACCESS_PLAN_IDS, BILLING_INTERVALS, BILLING_PLAN_IDS } from "./billing-plans";

export const billingPlanIdSchema = z.enum(BILLING_PLAN_IDS);
export const billingIntervalSchema = z.enum(BILLING_INTERVALS);
/** A plan an account's access names: Free, Standard, Pro, or the Team plan of a team that covers it. */
export const billingAccessPlanSchema = z.enum(BILLING_ACCESS_PLAN_IDS);

/** Polar's subscription statuses (API 2026-10). `trial_ended` is a trial without a payment method that ended, which
 * Octomerge's trials (the card up front) never reach. */
export const BILLING_SUBSCRIPTION_STATUSES = ["incomplete", "incomplete_expired", "trialing", "active", "past_due", "canceled", "unpaid", "paused", "trial_ended"] as const;
export type BillingSubscriptionStatus = (typeof BILLING_SUBSCRIPTION_STATUSES)[number];
/** The statuses whose subscription gives an account its plan and holds a seat, except a trial's failed first payment
 * (`subscriptionEntitled`). */
export const ENTITLED_SUBSCRIPTION_STATUSES = ["active", "trialing", "past_due"] as const satisfies readonly BillingSubscriptionStatus[];

/**
 * How long after a free trial's end a failed payment counts as the trial's first payment:
 * Polar charges about 15 minutes after the trial ends, so a failure within a week is that charge, and a renewal fails
 * a whole period later.
 */
export const TRIAL_PAYMENT_WINDOW_DAYS = 7;

/** What decides whether an account's subscription gives its plan. Times as Date or ISO strings. */
export type SubscriptionEntitlementFacts = { status: string; trialEnd: Date | string | null; pastDueAt: Date | string | null };

/** The first payment after the subscription's free trial failed: it is past due since a failure within
 * TRIAL_PAYMENT_WINDOW_DAYS of the trial's end. The account is on Free until it is paid. */
export function trialPaymentFailed(subscription: SubscriptionEntitlementFacts): boolean {
  if (subscription.status !== "past_due" || !subscription.trialEnd || !subscription.pastDueAt) return false;
  return new Date(subscription.pastDueAt).getTime() < new Date(subscription.trialEnd).getTime() + TRIAL_PAYMENT_WINDOW_DAYS * 86_400_000;
}

/** Whether an account's subscription gives it its plan: active, trialing, or past due while Polar retries a renewal;
 * not one whose first payment after its free trial failed. The server's SQL twin is `entitledSql`. */
export function subscriptionEntitled(subscription: SubscriptionEntitlementFacts): boolean {
  return (ENTITLED_SUBSCRIPTION_STATUSES as readonly string[]).includes(subscription.status) && !trialPaymentFailed(subscription);
}

/**
 * Why an account has the limits it has. Every account runs agents:
 * - `admin`: an administrator, with the installation's defaults and no plan;
 * - `comp`: an administrator comped the account;
 * - `subscription`: an entitled Polar subscription;
 * - `team`: the entitled Team plan of a team the account is a member of;
 * - `free`: none of these, so the Free plan (signed up without a plan, or the plan ended);
 * - `not_offered`: the installation's edition has no billing, so it has no plans.
 */
export const BILLING_ACCESS_REASONS = ["admin", "comp", "subscription", "team", "free", "not_offered"] as const;
export type BillingAccessReason = (typeof BILLING_ACCESS_REASONS)[number];
/** A team as billing names it. */
export const billingTeamRefSchema = z.object({ id: z.string(), slug: z.string(), name: z.string() });
export type BillingTeamRef = z.infer<typeof billingTeamRefSchema>;
export const billingAccessSchema = z.object({
  reason: z.enum(BILLING_ACCESS_REASONS),
  /** Null for an administrator, and where billing is off. */
  plan: billingAccessPlanSchema.nullable(),
  /** With reason `team`: the team whose Team plan covers the account. */
  team: billingTeamRefSchema.nullable(),
});
export type BillingAccess = z.infer<typeof billingAccessSchema>;

/** A plan's limits as the cards show them, the installation's defaults resolved. */
const planLimitsViewSchema = z.object({
  maxParallelRuns: z.number().int(),
  /** How many more agents wait to start. Null: as many as it likes. */
  maxWaitingRuns: z.number().int().nullable(),
  workspaceBytes: z.number(),
  workspaceFiles: z.number().int(),
  /** What archived branches hold beside the storage. */
  archiveBytes: z.number(),
  /** Each project's history store: its cap, in bytes. */
  projectHistoryBytes: z.number(),
  /** How many projects the account makes. Null: as many as it likes. */
  projects: z.number().int().nullable(),
  /** Null: every conversation is kept. */
  historyRetentionDays: z.number().int().nullable(),
});
export type PlanLimitsView = z.infer<typeof planLimitsViewSchema>;

/** A plan as the cards show it: the configuration's prices and its limits with the installation's defaults resolved. */
export const billingPlanViewSchema = z.object({
  id: billingPlanIdSchema,
  name: z.string(),
  summary: z.string(),
  /** US cents per interval. */
  prices: z.object({ month: z.number().int(), year: z.number().int() }),
  /** The free trial this account gets on the plan; null: none (the plan has none, or
   * the account had a subscription of its own). */
  trial: z.object({ days: z.number().int() }).nullable(),
  limits: planLimitsViewSchema,
});
export type BillingPlanView = z.infer<typeof billingPlanViewSchema>;

/** The Free plan as its card shows it: no price and nothing to check out. */
export const freePlanViewSchema = z.object({ id: z.literal("free"), name: z.string(), summary: z.string(), limits: planLimitsViewSchema });
export type FreePlanView = z.infer<typeof freePlanViewSchema>;

/** The Team plan as the cards show it: per member, with one member's limits resolved. */
export const teamPlanViewSchema = z.object({
  id: z.literal("team"),
  name: z.string(),
  summary: z.string(),
  /** US cents per member and interval. */
  seatPrices: z.object({ month: z.number().int(), year: z.number().int() }),
  limits: planLimitsViewSchema,
});
export type TeamPlanView = z.infer<typeof teamPlanViewSchema>;

/** A team's Team subscription as its members see it. */
export const billingTeamSubscriptionViewSchema = z.object({
  interval: billingIntervalSchema,
  status: z.enum(BILLING_SUBSCRIPTION_STATUSES),
  /** Whether it covers the team's members now (active, trialing or past due). */
  entitled: z.boolean(),
  /** The seats Polar bills now; null before Polar said. */
  seats: z.number().int().nullable(),
  /** US cents per interval as Polar bills it, every seat, before tax. */
  amount: z.number().int(),
  currency: z.string(),
  cancelAtPeriodEnd: z.boolean(),
  currentPeriodEnd: z.string().nullable(),
  startedAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  pastDueAt: z.string().nullable(),
});
export type BillingTeamSubscriptionView = z.infer<typeof billingTeamSubscriptionViewSchema>;

/** A team the account is a member of, with its Team plan: what the plan picker offers Team for and Settings → Billing
 * says covers the account. */
export const billingTeamViewSchema = billingTeamRefSchema.extend({
  role: z.enum(["admin", "member"]),
  memberCount: z.number().int(),
  /** The team's Team subscription: the entitled one, else its latest; null without one. */
  subscription: billingTeamSubscriptionViewSchema.nullable(),
});
export type BillingTeamView = z.infer<typeof billingTeamViewSchema>;

export const billingSubscriptionViewSchema = z.object({
  plan: billingPlanIdSchema,
  interval: billingIntervalSchema,
  status: z.enum(BILLING_SUBSCRIPTION_STATUSES),
  /** Whether it gives the account its plan now (`subscriptionEntitled`): not after its trial's first payment failed. */
  entitled: z.boolean(),
  /** US cents per interval as Polar bills it, after a discount code and before tax. */
  amount: z.number().int(),
  currency: z.string(),
  cancelAtPeriodEnd: z.boolean(),
  /** ISO times or null. */
  currentPeriodEnd: z.string().nullable(),
  startedAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  pastDueAt: z.string().nullable(),
  /** The free trial it started with, or null. */
  trialStart: z.string().nullable(),
  trialEnd: z.string().nullable(),
  /** Its first payment after the trial failed: the account is on Free until it is paid (`trialPaymentFailed`). */
  trialPaymentFailed: z.boolean(),
});
export type BillingSubscriptionView = z.infer<typeof billingSubscriptionViewSchema>;

/** The seat waitlist entry of an account. */
export const billingWaitlistViewSchema = z.object({
  state: z.enum(["waiting", "offered"]),
  /** 1-based place in line while waiting; null once offered. */
  position: z.number().int().nullable(),
  joinedAt: z.string(),
  /** While offered: the seat is held for the account until then. */
  offerExpiresAt: z.string().nullable(),
});
export type BillingWaitlistView = z.infer<typeof billingWaitlistViewSchema>;

export const billingSeatsViewSchema = z.object({
  /** Whether this account can check out now: it holds a seat, or one is free for it. */
  available: z.boolean(),
  /** The seat held for this account, by an open checkout or a waitlist offer. */
  heldUntil: z.string().nullable(),
  waitlist: billingWaitlistViewSchema.nullable(),
});
export type BillingSeatsView = z.infer<typeof billingSeatsViewSchema>;

export const billingViewSchema = z.object({
  /** Billing is on in this installation: the server's edition has billing and the server is configured for it
   * (`R5D_BILLING_FILE`). Off, there are no plans and no plan pages, and accounts have the installation's default
   * limits (sign-ups then wait on the waitlist, where the installation keeps one). */
  offered: z.boolean(),
  /** Checkout works now: the installation's billing is set up and Polar's catalog matches the plans. */
  checkout: z.object({ available: z.boolean(), reason: z.string().nullable() }),
  access: billingAccessSchema,
  subscription: billingSubscriptionViewSchema.nullable(),
  comp: z.object({ plan: billingPlanIdSchema, grantedAt: z.string() }).nullable(),
  /** The Free plan, which every account has without another; null where billing is off. */
  freePlan: freePlanViewSchema.nullable(),
  plans: z.array(billingPlanViewSchema),
  seats: billingSeatsViewSchema,
  /** Whether Polar knows this account as a customer, so the customer portal can open. */
  portal: z.boolean(),
  /** The Team plan; null where billing is off. */
  teamPlan: teamPlanViewSchema.nullable(),
  /** Team checkout works now: Polar's Team products match the plan. Apart from `checkout`: neither stops the other. */
  teamCheckout: z.object({ available: z.boolean(), reason: z.string().nullable() }),
  /** The teams the account is a member of, admins first. */
  teams: z.array(billingTeamViewSchema),
});
export type BillingView = z.infer<typeof billingViewSchema>;

/** Where a plan picker is: its checkout returns there, and analytics names it.
 * `team` is a team's Billing tab. */
export const BILLING_SURFACES = ["plans", "settings", "team"] as const;
export const billingSurfaceSchema = z.enum(BILLING_SURFACES);
export type BillingSurface = z.infer<typeof billingSurfaceSchema>;
/** The surface a stored checkout names; the plan pages for one this release doesn't have (the setup checklist's Plan
 * step, until Free). */
export const billingSurfaceOf = (value: unknown): BillingSurface => ((BILLING_SURFACES as readonly unknown[]).includes(value) ? (value as BillingSurface) : "plans");

export const billingCheckoutRequestSchema = z.object({
  plan: billingPlanIdSchema,
  interval: billingIntervalSchema,
  surface: billingSurfaceSchema,
});
export const billingCheckoutResultSchema = z.object({
  checkoutId: z.string(),
  url: z.string(),
  /** The plan's free trial was offered, and Polar's checkout came without it: Polar refused the trial (its email, card
   * or customer had one), so the checkout charges today. Always false for Team. */
  trialRefused: z.boolean(),
});

/** A Team checkout for a team: its admin chooses the interval; the seats are its
 * members. */
export const teamBillingCheckoutRequestSchema = z.object({ interval: billingIntervalSchema, surface: billingSurfaceSchema });
/** A team's switch between monthly and yearly (Polar's portal doesn't offer the private Team products). */
export const teamBillingIntervalRequestSchema = z.object({ interval: billingIntervalSchema });

/** The checkout Polar redirected back with (`checkout_id` of the success URL). */
export const billingCheckoutVerifyRequestSchema = z.object({ checkoutId: z.string().uuid() });
export const BILLING_CHECKOUT_OUTCOMES = ["succeeded", "processing", "open", "expired", "failed"] as const;
export const billingCheckoutVerifyResultSchema = z.object({
  status: z.enum(BILLING_CHECKOUT_OUTCOMES),
  access: billingAccessSchema,
  /** Where the checkout started, so the page returns there. */
  surface: billingSurfaceSchema,
  /** A Team checkout's team; null for an account's own plan. */
  team: billingTeamRefSchema.nullable(),
  /** The free trial the checkout started: when it ends and what Polar charges then, per
   * interval; null without one. */
  trial: z.object({ endsAt: z.string(), amount: z.number().int(), interval: billingIntervalSchema }).nullable(),
});

/** A team's Billing tab: every member sees whether the Team plan covers the team;
 * admins see the rest. */
export const teamBillingViewSchema = z.object({
  /** Billing is on here; off, the tab isn't shown. */
  offered: z.boolean(),
  team: billingTeamRefSchema.extend({ role: z.enum(["admin", "member"]), memberCount: z.number().int() }),
  plan: teamPlanViewSchema.nullable(),
  /** Team checkout works now (admins); `reason` in words for people when it doesn't. */
  checkout: z.object({ available: z.boolean(), reason: z.string().nullable() }),
  /** The entitled Team subscription, else the latest. */
  subscription: billingTeamSubscriptionViewSchema.nullable(),
  /** Admins only: Polar's seat count isn't the member count yet (a sync is due or failing), and since when. */
  sync: z.object({ inStep: z.boolean(), wantedSince: z.string().nullable(), error: z.string().nullable() }).nullable(),
  /** Admins only: an open checkout of the team, who started it and until when it holds the seats. */
  openCheckout: z.object({ startedBy: z.object({ name: z.string(), handle: z.string() }), heldUntil: z.string() }).nullable(),
  /** Admins without a plan: whether there are seats for the team now. */
  seats: z.object({ available: z.boolean(), needed: z.number().int(), free: z.number().int() }).nullable(),
  /** Admins only: the team is a customer at Polar, so Manage billing can open. */
  portal: z.boolean(),
});
export type TeamBillingView = z.infer<typeof teamBillingViewSchema>;

/** The run gate's refusal of another agent of an account that has as many waiting to start as its plan holds. */
export const WAITING_LIMIT_CODE = "waiting_limit";

/** Refusal codes of the billing API, of the run gate (`storage_full`: the account's storage is full,
 * shared/account-storage.ts; `waiting_limit`) and of what else a plan limits (`project_limit`: another project;
 * `team_share_limit` and `team_plan_required`: what a team shares without the Team plan, one session more than it shares
 * at a time, and a whole branch or project), beside a readable `error`. */
export const BILLING_REFUSAL_CODES = [
  "billing_not_offered",
  "billing_unavailable",
  "storage_full",
  WAITING_LIMIT_CODE,
  "project_limit",
  "already_subscribed",
  "seats_full",
  "checkout_not_found",
  "no_customer",
  "waitlist_not_needed",
  "email_in_use",
  "checkout_superseded",
  "team_plan_renews",
  "team_share_limit",
  "team_plan_required",
] as const;
export type BillingRefusalCode = (typeof BILLING_REFUSAL_CODES)[number];
export const billingRefusalSchema = z.object({ error: z.string(), code: z.enum(BILLING_REFUSAL_CODES).optional() });

/**
 * Analytics seams: the billing funnel's events. Recorded on the server only
 * (`recordBillingFunnel`): nothing is sent from the browser. `plan_viewed` is
 * recorded by the plan picker's own request (`getBillingPlans`), for accounts on Free;
 * `limit_reached` when an account meets one of its plan's limits (BILLING_LIMITS).
 */
export const BILLING_FUNNEL_EVENTS = [
  "plan_viewed",
  "checkout_started",
  "checkout_refused",
  "checkout_returned",
  "checkout_settled",
  "paid",
  "subscription_changed",
  "trial_started",
  "trial_converted",
  "trial_canceled",
  "trial_payment_failed",
  "refunded",
  "waitlist_joined",
  "seat_offered",
  "seat_offer_lapsed",
  "waitlist_removed",
  "comp_granted",
  "comp_ended",
  "limit_reached",
  "portal_opened",
  "team_seats_changed",
] as const;
export type BillingFunnelEvent = (typeof BILLING_FUNNEL_EVENTS)[number];

/** What `limit_reached` names: the account's agents at once, the places accounts on Free share, how many of its agents
 * wait, its storage, its projects, or the sessions a team shares without the Team plan. */
export const BILLING_LIMITS = ["agents", "free_places", "waiting", "storage", "projects", "team_sessions"] as const;
export type BillingLimit = (typeof BILLING_LIMITS)[number];

/** How the plan picker's seat status is named in `plan_viewed`. */
export const BILLING_SEAT_STATUSES = ["free", "held", "waiting", "offered", "full", "unavailable"] as const;
export type BillingSeatStatus = (typeof BILLING_SEAT_STATUSES)[number];

/** The page that lists the plans; refusals and emails link to it. */
export const BILLING_PLANS_PATH = "/plans";
/** Where Polar's checkout returns, with `checkout_id`. */
export const BILLING_RETURN_PATH = "/billing/return";
export const BILLING_SETTINGS_PATH = "/settings/billing";

/** Where Polar delivers an environment's webhooks. */
export const BILLING_WEBHOOK_PATH = "/api/billing/polar/webhook";
/** The events r5d records; each environment's endpoint subscribes to exactly these. Others are acknowledged and dropped. */
export const BILLING_WEBHOOK_EVENTS = [
  "subscription.created",
  "subscription.updated",
  "subscription.active",
  "subscription.canceled",
  "subscription.uncanceled",
  "subscription.revoked",
  "subscription.past_due",
  "subscription.paused",
  "subscription.resumed",
  "order.paid",
  "order.refunded",
  "checkout.updated",
  "checkout.expired",
  "customer.state_changed",
] as const;
