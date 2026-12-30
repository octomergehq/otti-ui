/**
 * The plans an installation with billing offers: the one configuration the
 * plan cards, the landing page's pricing and every account's limits are made
 * from (the cards list only what is enforced).
 *
 * Prices are US cents, exactly as Polar charges them: the server compares them
 * with Polar's catalog before it takes a payment, so what the cards list is
 * what Polar charges. A limit of null is the installation's default (the workspace's
 * 10 GiB and 200,000 files, `WORKSPACE_LIMITS`; the archive quota's 50 GiB,
 * `ARCHIVE_QUOTA_BYTES`; a project's history store's 1 GiB, storage's
 * `STORAGE_LIMITS.storeBytes`): the server resolves it before the cards show it.
 * No plan limits how many agents run at once: every account gets the same share
 * of the server.
 * Sizes are binary (GiB), as the workspace limits count them. History is kept
 * on every plan.
 *
 * Every plan, Free included, names its workspace bytes (`workspaceMaxBytes`): its
 * storage, which the account's synchronized workspace and its conversations
 * share. A limit from a plan or an administrator is shared; the installation's
 * default (an administrator without a limit of their own) holds the workspace
 * alone.
 */
export const BILLING_PLAN_IDS = ["standard", "pro"] as const;
export type BillingPlanId = (typeof BILLING_PLAN_IDS)[number];
export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** An account's limits on a plan: `account_limits`' columns. Null is the installation's default. */
export type BillingPlanLimits = {
  /** How many agents run at once. Null, as on every plan: what the server gives one account. */
  maxParallelRuns: number | null;
  /** How many more agents wait to start. Null: as many as it likes. */
  maxWaitingRuns: number | null;
  /** The plan's storage: what its workspace and its conversations hold together.
   * Null, the installation's default, would hold the workspace alone: no plan has it. */
  workspaceMaxBytes: number | null;
  workspaceMaxFiles: number | null;
  /** The archive quota: the archived branches' files, by size. */
  archiveMaxBytes: number | null;
  /** Each project's history store: the bytes of its files, at most storage's hard maximum. */
  projectHistoryMaxBytes: number | null;
  /** How many projects an account makes. Null: as many as it likes. */
  maxProjects: number | null;
  /** Null keeps every conversation. */
  historyRetentionDays: number | null;
};

const GIB = 1024 ** 3;

export type BillingPlan = {
  id: BillingPlanId;
  name: string;
  /** One line under the plan's name. */
  summary: string;
  /** US cents per interval. */
  prices: Readonly<Record<BillingInterval, number>>;
  /**
   * The free trial, in days, both intervals: Polar's checkout takes the card and
   * charges nothing until the trial ends, then the plan's price. Null: bought without a trial. An account gets one
   * trial: none once it had a subscription of its own.
   */
  trialDays: number | null;
  limits: BillingPlanLimits;
};

export const BILLING_PLANS: readonly BillingPlan[] = Object.freeze([
  Object.freeze({
    id: "standard",
    name: "Standard",
    summary: "For one person who needs more than Free.",
    prices: Object.freeze({ month: 2000, year: 20000 }),
    // A free trial on Standard only: 7 days, the card up front.
    trialDays: 7,
    // 10 GiB of storage for the workspace and the conversations together, named rather than the installation's
    // default so that they share it.
    limits: Object.freeze({ maxParallelRuns: null, maxWaitingRuns: null, workspaceMaxBytes: 10 * GIB, workspaceMaxFiles: null, archiveMaxBytes: null, projectHistoryMaxBytes: null, maxProjects: null, historyRetentionDays: null }),
  }),
  Object.freeze({
    id: "pro",
    name: "Pro",
    summary: "For one person who needs more than Standard.",
    prices: Object.freeze({ month: 5000, year: 50000 }),
    trialDays: null,
    // 1,000,000 files, storage's maximum (`STORAGE_LIMITS.workspace.maxFiles`), possible since Linux workers watch
    // large workspaces. A project's history store: 2 GiB, Standard's (the installation's default) 1 GiB.
    limits: Object.freeze({ maxParallelRuns: null, maxWaitingRuns: null, workspaceMaxBytes: 50 * GIB, workspaceMaxFiles: 1_000_000, archiveMaxBytes: 250 * GIB, projectHistoryMaxBytes: 2 * GIB, maxProjects: null, historyRetentionDays: null }),
  }),
] satisfies BillingPlan[]);

export const isBillingPlanId = (value: unknown): value is BillingPlanId => typeof value === "string" && (BILLING_PLAN_IDS as readonly string[]).includes(value);
export const isBillingInterval = (value: unknown): value is BillingInterval => typeof value === "string" && (BILLING_INTERVALS as readonly string[]).includes(value);

export function billingPlan(id: BillingPlanId): BillingPlan {
  const plan = BILLING_PLANS.find((candidate) => candidate.id === id);
  if (!plan) throw new Error(`Unknown billing plan ${id}`);
  return plan;
}

/**
 * The Free plan: what every account has without a plan of its own, a comp or a team's plan. One person, no
 * checkout and nothing at Polar: it's no `BillingPlanId`, since nobody buys it. The landing page renders from it.
 */
export type FreePlan = {
  id: "free";
  name: string;
  /** One line under the plan's name. */
  summary: string;
  limits: BillingPlanLimits;
};

export const FREE_PLAN: FreePlan = Object.freeze({
  id: "free",
  name: "Free",
  summary: "For one person.",
  // 1 GiB of storage for the workspace and the conversations together, and 1 GiB more for archived branches, whose
  // default (50 GiB) would let an account archive its way past its storage. A project's history keeps the
  // installation's default (1 GiB), Standard's, so that no project stops taking commits when Standard ends; what bounds
  // all of an account's histories together is how many projects it makes. 100 waiting agents bound the runner's queue,
  // which it reads every second.
  limits: Object.freeze({
    maxParallelRuns: null, maxWaitingRuns: 100, workspaceMaxBytes: GIB, workspaceMaxFiles: 50_000, archiveMaxBytes: GIB, projectHistoryMaxBytes: null, maxProjects: 20, historyRetentionDays: null,
  }),
} satisfies FreePlan);

/**
 * The Team plan: one subscription for an Octomerge team, priced per member it covers, with Standard's limits for
 * each of them. The landing page's Team card renders from it (src/landing/pricing.ts), and the team billing builds
 * on it: whatever else the team billing adds, `TEAM_PLAN` keeps exporting these fields. Prices are US cents per
 * member, as Polar charges them: the server compares them with Polar's seat-based Team products before it takes a
 * payment.
 */
export type TeamPlan = {
  id: "team";
  name: string;
  /** One line under the plan's name. */
  summary: string;
  /** US cents per member and interval. */
  seatPrices: Readonly<Record<BillingInterval, number>>;
  /** The limits of each member the plan covers. */
  limits: BillingPlanLimits;
};

export const TEAM_PLAN: TeamPlan = Object.freeze({
  id: "team",
  name: "Team",
  summary: "For a team on shared repositories, on one bill.",
  seatPrices: Object.freeze({ month: 3000, year: 30000 }),
  limits: billingPlan("standard").limits,
} satisfies TeamPlan);

export const TEAM_PLAN_ID = TEAM_PLAN.id;

/** How many sessions a team shares at a time without the Team plan. More of them, and sharing a whole branch or a whole
 * project, need the plan. This is the one place that says how many. */
export const FREE_TEAM_SHARED_SESSIONS = 3;

/** "Acme shares 2 of 3 chats": how much of that a team uses. It shares more where it did before the limit, or while
 * it had the Team plan. */
export const teamSharesText = (team: string, shared: number, limit: number = FREE_TEAM_SHARED_SESSIONS): string =>
  shared > limit ? `${team} shares ${shared} chats, and a team without the Team plan shares up to ${limit}` : `${team} shares ${shared} of ${limit} chats`;

/** What an account's access can name: Free, a plan of its own, or a team's Team
 * plan that covers it. */
export const BILLING_ACCESS_PLAN_IDS = [FREE_PLAN.id, ...BILLING_PLAN_IDS, TEAM_PLAN_ID] as const;
export type BillingAccessPlanId = (typeof BILLING_ACCESS_PLAN_IDS)[number];
export const isBillingAccessPlanId = (value: unknown): value is BillingAccessPlanId =>
  typeof value === "string" && (BILLING_ACCESS_PLAN_IDS as readonly string[]).includes(value);

/** The name and limits of a plan an account's access names. */
export function accessPlan(id: BillingAccessPlanId): { name: string; limits: BillingPlanLimits } {
  return id === FREE_PLAN.id ? FREE_PLAN : id === TEAM_PLAN_ID ? TEAM_PLAN : billingPlan(id);
}

/** "Free", "Team", "Standard": a plan's name for any ID access or a subscription names; the ID itself for one this
 * release doesn't know. */
export const accessPlanName = (id: string): string => (isBillingAccessPlanId(id) ? accessPlan(id).name : id);

/** "$20", "$200", "$12.50": US cents as the cards show them. */
export function formatUsd(cents: number): string {
  const dollars = cents / 100;
  return `$${Number.isInteger(dollars) ? dollars.toLocaleString("en-US") : dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "10 GiB", "200,000 files": a workspace limit as the cards name it. Sizes are binary, as the limits count them. */
export function formatWorkspaceBytes(bytes: number): string {
  const gib = bytes / 1024 ** 3;
  return gib >= 1 ? `${Number.isInteger(gib) ? gib : gib.toFixed(1)} GiB` : `${Math.round(bytes / 1024 ** 2)} MiB`;
}
export const formatWorkspaceFiles = (files: number) => `${files.toLocaleString("en-US")} files`;
