/**
 * The plans as the public pages show them, rendered once when the server starts: a card for each plan, and one table with
 * every limit the cards leave out. Prices and limits come from the plan configuration, the one the plan picker, the team
 * billing and every account's limits come from, so none is typed here, and a page asks nobody for them. A limit that is
 * the installation's default shows the default the caller passes, which only the server has.
 *
 * The front page shows the plans a team chooses between (Free, Team, Enterprise), each with its name, its price, one line
 * and its button (`shortCard`). The pricing page has all five: a card with at most four lines, the ones a visitor chooses
 * by, and every other limit in the table (`LIMITS`), so that no limit is hidden. Free's card is the one drawn out
 * (`tier--free`).
 *
 * Enterprise is self-hosted and agreed by contract: the customer runs it on their own servers, with help to install and
 * upgrade it, and its card says only what the Enterprise edition does. Where billing is off it stands alone, as one wide
 * card. Every text is escaped.
 */
import {
  FREE_TEAM_SHARED_SESSIONS,
  formatUsd,
  type BillingInterval,
  type BillingPlan,
  type BillingPlanLimits,
  type FreePlan,
  type TeamPlan,
} from "../../shared/billing-plans";
import { escapeHtml, icon, MARK } from "../site/chrome";
import { formatSize } from "../site/prices";

/**
 * Enterprise as its edition delivers it: a Helm chart in the customer's Kubernetes cluster with its own PostgreSQL, sign-in
 * through their OpenID Connect provider, SSH and HTTPS remotes on any Git host, their OpenAI-compatible model gateway, and
 * neither analytics nor telemetry. The customer runs and is responsible for the servers. No air-gapped install: there is no
 * offline mirror. Change it only when the edition changes.
 */
const ENTERPRISE = {
  id: "enterprise",
  name: "Enterprise",
  summary: "Octomerge on your own servers. The data in it is yours.",
  includes: ["Runs in your Kubernetes cluster", "Your sign-in, Git host and model gateway", "No analytics, and nothing reports to Octomerge", "Help to install and upgrade it"],
} as const;

/** Where each call to action leads, and the name it carries for the visit's attribution. */
const CTA = {
  // Free: through sign-in (and /welcome, for a newcomer) to the setup checklist.
  free: { href: "/signin", from: "landing-pricing-free" },
  // Through sign-in (or /welcome, for a newcomer) to the plan picker with Team chosen.
  team: { href: `/signin?${new URLSearchParams({ returnTo: "/plans?plan=team" })}`, from: "landing-pricing-team" },
  // The contact form, about Enterprise.
  enterprise: { href: `/contact?${new URLSearchParams({ topic: "enterprise" })}`, from: "landing-pricing-enterprise" },
} as const;

/** A paid plan for one person: through sign-in (or /welcome, for a newcomer) to the plan picker with that plan chosen,
 * whose checkout starts its free trial if it has one. A trial's attribution is its own, `landing-pricing-trial`, so the
 * funnel tells it from Pro's button, `landing-pricing`. */
const planCta = (plan: BillingPlan) => ({ href: `/signin?${new URLSearchParams({ returnTo: `/plans?plan=${plan.id}` })}`, from: plan.trialDays ? "landing-pricing-trial" : "landing-pricing" });

export type WorkspaceDefaults = { bytes: number; files: number };
/** Each project's history store: the installation's default cap, and the most a plan's cap may be. */
export type HistoryDefaults = { bytes: number; maxBytes: number };
/** What archived branches hold: the installation's default. */
export type ArchiveDefaults = { bytes: number };
type Defaults = { workspace: WorkspaceDefaults; history: HistoryDefaults; archive: ArchiveDefaults };
/** What billing offers here: Free, the individual plans and the Team plan, with the installation's defaults for the
 * workspace, each project's history and archived branches. */
export type HostedPlans = Defaults & { free: FreePlan; plans: readonly BillingPlan[]; team: TeamPlan };
/** The plans on the front page, all of them, and the table of the limits their cards leave out (none without billing). */
export type PlanCards = { front: string; all: string; limits: string };

const number = (value: number) => value.toLocaleString("en-US");
const agents = (limits: BillingPlanLimits) => `${number(limits.maxParallelRuns)} agents at once`;
const storage = (limits: BillingPlanLimits, { workspace }: Defaults) => `${formatSize(limits.workspaceMaxBytes ?? workspace.bytes)} of storage`;

/** The limits the cards leave out, each with its value on a plan. */
const LIMITS: readonly { name: string; value: (limits: BillingPlanLimits, defaults: Defaults) => string }[] = [
  { name: "Files, each counted once", value: (limits, { workspace }) => number(limits.workspaceMaxFiles ?? workspace.files) },
  { name: "Projects", value: (limits) => (limits.maxProjects === null ? "No limit" : number(limits.maxProjects)) },
  { name: "Git history of each project", value: (limits, { history }) => formatSize(Math.min(limits.projectHistoryMaxBytes ?? history.bytes, history.maxBytes)) },
  { name: "Archived branches", value: (limits, { archive }) => formatSize(limits.archiveMaxBytes ?? archive.bytes) },
  { name: "Agents waiting to start", value: (limits) => (limits.maxWaitingRuns === null ? "No limit" : number(limits.maxWaitingRuns)) },
];

const item = (iconName: string, text: string) => `<li>${icon(iconName)}<span>${escapeHtml(text)}</span></li>`;
const cta = (to: { href: string; from: string }, label: string, variant = "") =>
  `<a class="tier__cta${variant}" href="${escapeHtml(to.href)}" data-from="${escapeHtml(to.from)}">${escapeHtml(label)}${icon("i-arrow-right")}</a>`;
const price = (amount: string, unit = "", other = "") =>
  `<p class="tier__price"><span class="tier__amount">${escapeHtml(amount)}</span>${unit ? `<span class="tier__unit">${escapeHtml(unit)}</span>` : ""}${other ? `<span class="tier__alt">${escapeHtml(other)}</span>` : ""}</p>`;
const per: Readonly<Record<BillingInterval, string>> = { month: "per month", year: "per year" };

/** A team's members, slate initials. Decoration only. */
const FACES = '<span class="tier__faces" aria-hidden="true"><span>A</span><span>P</span><span>S</span><span>+</span></span>';

/** One plan's card: what it is called, whom it is for, what it costs, at most four lines, a note where it has one and its
 * button. */
function card(plan: { id: string; name: string; summary: string; beside?: string; price: string; note?: string; lines: readonly string[]; cta: string; variant?: string }): string {
  if (plan.lines.length > 4) throw new Error(`The card of the plan ${plan.name} has ${plan.lines.length} lines: four at most, the rest belong into the table`);
  const id = `plan-${escapeHtml(plan.id)}`;
  return [
    `<article class="tier${plan.variant ? ` ${plan.variant}` : ""}" aria-labelledby="${id}">`,
    `<div class="tier__head"><h3 class="tier__name" id="${id}">${escapeHtml(plan.name)}</h3>${plan.beside ?? ""}</div>`,
    `<p class="tier__summary">${escapeHtml(plan.summary)}</p>`,
    plan.price,
    `<ul class="tier__limits">${plan.lines.join("")}</ul>`,
    plan.note ?? "",
    plan.cta,
    `</article>`,
  ].join("");
}

/** What a team shares without the Team plan, whatever plans its members have. */
const TEAM_SHARES = item("i-users", `A team shares up to ${number(FREE_TEAM_SHARED_SESSIONS)} chats at a time`);
const COMPUTERS = item("i-monitor", "Any number of computers");

/** Free: what an account has without a plan of its own, and what a team shares without the Team plan. */
const freeCard = (free: FreePlan, defaults: Defaults) =>
  card({
    ...free,
    variant: "tier--free",
    price: price(formatUsd(0)),
    lines: [TEAM_SHARES, item("i-bot", agents(free.limits)), item("i-database", storage(free.limits, defaults)), COMPUTERS],
    cta: cta(CTA.free, "Get started"),
  });

/** Standard or Pro: one person's plan. A free trial says when the card is charged. */
const planCard = (plan: BillingPlan, defaults: Defaults) =>
  card({
    ...plan,
    price: price(formatUsd(plan.prices.month), per.month, `or ${formatUsd(plan.prices.year)} ${per.year}`),
    ...(plan.trialDays
      ? { note: `<p class="tier__offer">${icon("i-sparkles")}<span><strong>${escapeHtml(`${plan.trialDays} days free`)}</strong>. Your card is charged after that, unless you cancel.</span></p>` }
      : {}),
    lines: [TEAM_SHARES, item("i-bot", agents(plan.limits)), item("i-database", storage(plan.limits, defaults)), COMPUTERS],
    cta: cta(planCta(plan), plan.trialDays ? `Start ${plan.trialDays}-day free trial` : `Choose ${plan.name}`),
  });

/** Team: one subscription for a team, per person, with each person's limits. */
const teamCard = (team: TeamPlan, defaults: Defaults) =>
  card({
    ...team,
    beside: FACES,
    price: price(formatUsd(team.seatPrices.month), "per person per month", `or ${formatUsd(team.seatPrices.year)} per person per year`),
    lines: [
      item("i-users", "Share any number of chats, whole branches and whole projects"),
      item("i-bot", `${agents(team.limits)} for each person`),
      item("i-database", `${storage(team.limits, defaults)} for each person`),
      item("i-user-round-plus", "The bill follows as people join and leave"),
    ],
    cta: cta(CTA.team, `Choose ${team.name}`),
  });

/** Enterprise, self-hosted: the terminal's ink, with the customer's network drawn around Octomerge and its database. The
 * wide card (billing off) sets what it is beside what it includes, in two parts. */
function enterpriseCard(wide = false): string {
  const tag = `<span class="tier__tag">${icon("i-lock")}Self-hosted</span>`;
  const network = [
    `<div class="tier__perimeter" role="img" aria-label="Octomerge and its PostgreSQL database, inside your network">`,
    `<span class="tier__perimeter-label">${icon("i-network")}your network</span>`,
    `<span class="tier__chip">${MARK.replace("brand__mark", "tier__chip-mark")}Octomerge</span>`,
    `<span class="tier__chip">${icon("i-database")}PostgreSQL</span>`,
    `</div>`,
  ].join("");
  const drawn = card({
    ...ENTERPRISE,
    variant: `tier--ink${wide ? " tier--wide" : ""}`,
    beside: tag,
    price: price("By contract", "", "a yearly licence"),
    note: network,
    lines: ENTERPRISE.includes.map((text) => item("i-check", text)),
    cta: cta(CTA.enterprise, `Ask about ${ENTERPRISE.name}`, " tier__cta--ink"),
  });
  if (!wide) return drawn;
  return drawn.replace(network, "").replace(/(<article[^>]*>)([\s\S]*?)(<ul class="tier__limits">[\s\S]*)(<\/article>)/, (_card, open: string, what: string, includes: string, end: string) => `${open}<div class="tier__part">${what}${network}</div><div class="tier__part">${includes}</div>${end}`);
}

/** A plan on the front page: its name, its price, one line and its button. */
const shortCard = (plan: { id: string; name: string; price: string; line: string; cta: string; variant?: string }) => {
  const id = `plan-${escapeHtml(plan.id)}`;
  return `<article class="tier tier--short${plan.variant ? ` ${plan.variant}` : ""}" aria-labelledby="${id}"><h3 class="tier__name" id="${id}">${escapeHtml(plan.name)}</h3>${plan.price}<p class="tier__summary">${escapeHtml(plan.line)}</p>${plan.cta}</article>`;
};

/** The table of the limits the cards leave out, plans side by side. On a phone each limit's name stands over its values
 * (styles.css), so the roles say that it is a table still. */
function limitsTable({ free, plans, team, ...defaults }: HostedPlans): string {
  const columns = [free, ...plans, team];
  const row = (cells: string) => `<tr role="row">${cells}</tr>`;
  return [
    `<table class="limits" role="table">`,
    `<thead role="rowgroup">${row(`<td class="limits__corner" role="cell"></td>${columns.map((plan) => `<th role="columnheader" scope="col">${escapeHtml(plan.name)}</th>`).join("")}`)}</thead>`,
    `<tbody role="rowgroup">`,
    ...LIMITS.map(({ name, value }) =>
      row(`<th role="rowheader" scope="row">${escapeHtml(name)}</th>${columns.map((plan) => `<td role="cell">${escapeHtml(value(plan.limits, defaults))}</td>`).join("")}`),
    ),
    `</tbody></table>`,
  ].join("");
}

const group = (id: string, iconName: string, title: string, cards: string) =>
  `<div class="plans__group" role="group" aria-labelledby="${id}"><h2 class="plans__group-title" id="${id}">${icon(iconName)}${escapeHtml(title)}</h2>${cards}</div>`;

/** The plans where billing is on (`hosted`); where it's off (null), Enterprise alone. */
export function renderPlans(hosted: HostedPlans | null): PlanCards {
  if (!hosted) {
    const alone = `<div class="plans plans--solo">${enterpriseCard(true)}</div>`;
    return { front: alone, all: alone, limits: "" };
  }
  const { free, plans, team } = hosted;
  return {
    front: `<div class="plans plans--front">${[
      shortCard({ ...free, price: price(formatUsd(0)), line: free.summary, cta: cta(CTA.free, "Get started"), variant: "tier--free" }),
      shortCard({ ...team, price: price(formatUsd(team.seatPrices.month), "per person per month"), line: "Any number of shared chats, branches and projects.", cta: cta(CTA.team, `Choose ${team.name}`) }),
      shortCard({ ...ENTERPRISE, price: price("By contract"), line: "On your own servers.", cta: cta(CTA.enterprise, `Ask about ${ENTERPRISE.name}`, " tier__cta--ink"), variant: "tier--ink" }),
    ].join("")}</div>`,
    all: [
      `<div class="plans plans__grid">`,
      group("plans-one", "i-user-round", "For one person", freeCard(free, hosted) + plans.map((plan) => planCard(plan, hosted)).join("")),
      group("plans-teams", "i-building-2", "For teams and companies", teamCard(team, hosted) + enterpriseCard()),
      `</div>`,
    ].join(""),
    limits: limitsTable(hosted),
  };
}
