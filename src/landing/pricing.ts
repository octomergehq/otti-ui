/**
 * The landing page's pricing, rendered once when the server starts. The hosted plans' cards come from the plan
 * configuration, the one the plan picker, the team billing and every account's limits come from: no prices or limits
 * here and no request from the page. Every limit of a plan is on its card; one that is the installation's default shows
 * the default the caller passes, which only the server has. Free's card is the one drawn out (`tier--free`). A plan's
 * free trial shows on its card, its call to action and the fine print.
 *
 * Where billing is on, five plans: Free, Standard and Pro for one person, Team and Enterprise for teams and companies.
 * Enterprise is custom-priced and self-hosted: the customer runs it on their own servers, with our help to
 * install and upgrade it, and its card says only what the Enterprise edition does (ENTERPRISE). Where billing is off,
 * Enterprise alone, as one wide card (ENTERPRISE_WITHOUT_BILLING).
 *
 * landing.html holds the cards' place with an empty `data-pricing-plans` element and marks the section's lead with
 * `data-pricing-lead`; both survive Bun's minifying HTML build. Where billing is on, the lead is replaced and the
 * cards fill the place; where it's off, the lead stays as written and Enterprise's card fills it. Every text is
 * escaped.
 */
import {
  FREE_TEAM_SHARED_SESSIONS,
  formatUsd,
  formatWorkspaceBytes,
  formatWorkspaceFiles,
  type BillingInterval,
  type BillingPlan,
  type BillingPlanLimits,
  type FreePlan,
  type TeamPlan,
} from "../../shared/billing-plans";

/**
 * Where billing is off, the section offers Enterprise alone, as a wide card under the lead: its licence is agreed with
 * us, not bought through billing. False shows no cards there, only the lead as landing.html writes it.
 */
export const ENTERPRISE_WITHOUT_BILLING = true;

/**
 * Enterprise as its edition delivers it: Octomerge's Helm chart in the customer's Kubernetes cluster with its own
 * PostgreSQL, sign-in through their OpenID Connect provider (Keycloak is the one proven, so the card names none), SSH
 * and HTTPS remotes on any git host, their OpenAI-compatible model gateway, and neither analytics nor telemetry. The
 * customer runs and is responsible for the servers; installation support and help with upgrades are the offer, and we
 * never host it. No air-gapped install: there is no offline mirror yet. Change it only when the edition changes.
 */
const ENTERPRISE = {
  id: "enterprise",
  name: "Enterprise",
  summary: "Octomerge on your own servers. The data in it is yours.",
  includes: [
    "Runs on your servers, in your Kubernetes cluster",
    "Installation support from Octomerge, and help with upgrades",
    "Sign-in through your identity provider (OpenID Connect)",
    "Your git host and your model gateway",
    "No analytics, and nothing reports to Octomerge",
  ],
  /** The fine print's sentence about it. */
  terms: "Enterprise licences are agreed and invoiced yearly. You run the servers, and Octomerge helps you install and upgrade.",
} as const;

/** Every plan has these, Free and Enterprise too: Enterprise's edition serves `otti` and `otti-browser`, not
 * `otti-macos-vm`. The chats line: they share a plan's storage with the workspace. */
const EVERY_PLAN_INCLUDES = ["Any number of computers", "Chats kept until you delete them", "Publishing a chat to the web", "The command line and your browser"] as const;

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

const UNIT: Readonly<Record<BillingInterval, string>> = { month: "month", year: "year" };

export type WorkspaceDefaults = { bytes: number; files: number };
/** Each project's history store: the installation's default cap, and the most a plan's cap may be. */
export type HistoryDefaults = { bytes: number; maxBytes: number };
/** What archived branches hold: the installation's default. */
export type ArchiveDefaults = { bytes: number };
type Defaults = { workspace: WorkspaceDefaults; history: HistoryDefaults; archive: ArchiveDefaults };
/** What billing offers here: Free, the individual plans and the Team plan, with the installation's defaults for the
 * workspace, each project's history and archived branches. */
export type HostedPlans = Defaults & { free: FreePlan; plans: readonly BillingPlan[]; team: TeamPlan };
/** The section's lead (null: as landing.html writes it) and what fills the cards' place. */
export type LandingPricing = { lead: string | null; plans: string };

/** The empty element that holds the cards' place. */
const PLANS_PLACEHOLDER = /<div\b[^>]*\bdata-pricing-plans\b[^>]*>\s*<\/div>/g;
/** The section's lead paragraph, which says how pricing stands. */
const PRICING_LEAD = /<p\b[^>]*\bdata-pricing-lead\b[^>]*>[\s\S]*?<\/p>/g;

const ENTITIES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (text: string) => text.replace(/[&<>"']/g, (character) => ENTITIES[character]!);
const icon = (name: string) => `<svg class="i" aria-hidden="true" focusable="false"><use href="/landing/assets/icons.svg#${escape(name)}"/></svg>`;
const price = (cents: number, interval: BillingInterval) => `${formatUsd(cents)}/${UNIT[interval]}`;
const item = (iconName: string, text: string) => `<li>${icon(iconName)}<span>${escape(text)}</span></li>`;
const cta = (to: { href: string; from: string }, label: string, variant = "") =>
  `<a class="tier__cta${variant}" href="${escape(to.href)}" data-from="${escape(to.from)}">${escape(label)}${icon("i-arrow-right")}</a>`;
const number = (value: number) => value.toLocaleString("en-US");
/** A plan's limits, every one of them, as its card lists them; `member`: each member's, on the Team plan. */
const limitItems = (limits: BillingPlanLimits, { workspace, history, archive }: Defaults, member = false) =>
  [
    item("i-bot", `${number(limits.maxParallelRuns)} agents at once${member ? " per member" : ""}${limits.maxWaitingRuns === null ? "" : `, up to ${number(limits.maxWaitingRuns)} more waiting`}`),
    item("i-database", `Storage${member ? " per member" : ""}: ${formatWorkspaceBytes(limits.workspaceMaxBytes ?? workspace.bytes)} for ${member ? "" : "your "}workspace and chats`),
    item("i-folder-tree", `Workspace${member ? " per member" : ""}: ${formatWorkspaceFiles(limits.workspaceMaxFiles ?? workspace.files)}`),
    item("i-box", `Projects: ${limits.maxProjects === null ? "no limit" : number(limits.maxProjects)}`),
    item("i-git-branch", `Project history: ${formatWorkspaceBytes(Math.min(limits.projectHistoryMaxBytes ?? history.bytes, history.maxBytes))} per project`),
    item("i-history", `Archived branches${member ? " per member" : ""}: ${formatWorkspaceBytes(limits.archiveMaxBytes ?? archive.bytes)}`),
  ].join("");

/** What a team without the Team plan shares, whatever plans its members have of their own: on each of those cards. */
const TEAM_SHARING_ITEM = item("i-users", `A team shares up to ${number(FREE_TEAM_SHARED_SESSIONS)} chats at a time`);

/** Otti's small cut (the footer's), naming Octomerge inside the customer's network. */
const OTTI =
  '<svg class="tier__chip-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M27.5 31A55.11 55.11 0 0 1 22 55M21.5 30A14.54 14.54 0 0 1 8 44.5M36.5 31A55.11 55.11 0 0 0 42 55M42.5 30A14.54 14.54 0 0 0 56 44.5" fill="none" stroke="#8b5cf6" stroke-width="5.6" stroke-linecap="round"/><path d="M16.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM2.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM36.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM50.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM16 20a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM23.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0ZM35.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0Z" fill="#06b6d4" fill-rule="evenodd"/></svg>';
/** A team's members, as the Teams section draws teammates: slate initials. Decoration only. */
const FACES = '<span class="tier__faces" aria-hidden="true"><span>A</span><span>P</span><span>S</span><span>+</span></span>';

/** Free: what an account has without a card or a plan of its own. Its card is the one drawn out (`tier--free`). */
function freeCard(free: FreePlan, defaults: Defaults): string {
  const id = `plan-${escape(free.id)}`;
  return [
    `<article class="tier tier--free" aria-labelledby="${id}">`,
    `<div class="tier__head"><h3 class="tier__name" id="${id}">${escape(free.name)}</h3></div>`,
    `<p class="tier__summary">${escape(free.summary)}</p>`,
    `<p class="tier__price"><span class="tier__amount">${escape(formatUsd(0))}</span></p>`,
    `<ul class="tier__limits">`,
    limitItems(free.limits, defaults),
    TEAM_SHARING_ITEM,
    `</ul>`,
    cta(CTA.free, "Get started"),
    `</article>`,
  ].join("");
}

/** Standard or Pro: one person's plan. A free trial has the offer's line. */
function planCard(plan: BillingPlan, defaults: Defaults): string {
  const id = `plan-${escape(plan.id)}`;
  const offer = plan.trialDays
    ? `<p class="tier__offer">${icon("i-sparkles")}<span><strong>${escape(`${plan.trialDays} days free`)}</strong>, then ${escape(price(plan.prices.month, "month"))}. Cancel before then and pay nothing.</span></p>`
    : "";
  return [
    `<article class="tier" aria-labelledby="${id}">`,
    `<div class="tier__head"><h3 class="tier__name" id="${id}">${escape(plan.name)}</h3></div>`,
    `<p class="tier__summary">${escape(plan.summary)}</p>`,
    `<p class="tier__price"><span class="tier__amount">${escape(formatUsd(plan.prices.month))}</span><span class="tier__unit">/${UNIT.month}</span> <span class="tier__alt">or ${escape(price(plan.prices.year, "year"))}</span></p>`,
    offer,
    `<ul class="tier__limits">`,
    limitItems(plan.limits, defaults),
    TEAM_SHARING_ITEM,
    `</ul>`,
    cta(planCta(plan), plan.trialDays ? `Start ${plan.trialDays}-day free trial` : `Choose ${plan.name}`),
    `</article>`,
  ].join("");
}

/** Team: one subscription for a team, per member, with each member's limits. */
function teamCard(team: TeamPlan, defaults: Defaults): string {
  const id = `plan-${escape(team.id)}`;
  return [
    `<article class="tier" aria-labelledby="${id}">`,
    `<div class="tier__head"><h3 class="tier__name" id="${id}">${escape(team.name)}</h3>${FACES}</div>`,
    `<p class="tier__summary">${escape(team.summary)}</p>`,
    `<p class="tier__price"><span class="tier__amount">${escape(formatUsd(team.seatPrices.month))}</span> <span class="tier__unit tier__unit--words">per person per ${UNIT.month}</span> <span class="tier__alt">or ${escape(formatUsd(team.seatPrices.year))} per person per ${UNIT.year}</span></p>`,
    `<p class="tier__note">${icon("i-user-round-plus")}<span>Add and remove members at any time. The bill follows.</span></p>`,
    `<ul class="tier__limits">`,
    item("i-users", "Share any number of chats, and whole branches and projects"),
    limitItems(team.limits, defaults, true),
    item("i-receipt", "One subscription and invoice"),
    `</ul>`,
    cta(CTA.team, "Start a team"),
    `</article>`,
  ].join("");
}

/** Enterprise, self-hosted: the terminal's ink, with the customer's network drawn around Octomerge and its database.
 * The wide card (billing off) sets what it is beside what it includes, in two parts. */
function enterpriseCard(wide: boolean): string {
  const id = `plan-${ENTERPRISE.id}`;
  const intro = [
    `<div class="tier__head"><h3 class="tier__name" id="${id}">${escape(ENTERPRISE.name)}</h3><span class="tier__tag">${icon("i-lock")}Self-hosted</span></div>`,
    `<p class="tier__summary">${escape(ENTERPRISE.summary)}</p>`,
    `<p class="tier__price"><span class="tier__amount">Custom</span> <span class="tier__alt">yearly licence</span></p>`,
    `<div class="tier__perimeter" role="img" aria-label="Octomerge and its PostgreSQL database, inside your network">`,
    `<span class="tier__perimeter-label">${icon("i-network")}your network</span>`,
    `<span class="tier__chip">${OTTI}Octomerge</span>`,
    `<span class="tier__chip">${icon("i-database")}PostgreSQL</span>`,
    `</div>`,
  ].join("");
  const offer = [
    `<ul class="tier__limits">${ENTERPRISE.includes.map((text) => item("i-check", text)).join("")}</ul>`,
    cta(CTA.enterprise, "Get in touch", " tier__cta--ink"),
  ].join("");
  return [
    `<article class="tier tier--ink${wide ? " tier--wide" : ""}" aria-labelledby="${id}">`,
    wide ? `<div class="tier__part">${intro}</div><div class="tier__part">${offer}</div>` : intro + offer,
    `</article>`,
  ].join("");
}

/**
 * The section where billing is on (`hosted`): the five plans, those for one person and those for teams and companies, and
 * their fine print. Where it's off (null): Enterprise alone, or nothing (ENTERPRISE_WITHOUT_BILLING).
 */
export function renderLandingPricing(hosted: HostedPlans | null): LandingPricing | null {
  if (!hosted) {
    if (!ENTERPRISE_WITHOUT_BILLING) return null;
    return { lead: null, plans: `<div class="plans plans--solo">${enterpriseCard(true)}<p class="plans__fine">${escape(ENTERPRISE.terms)}</p></div>` };
  }
  const { free, plans, team } = hosted;
  // The free trial's terms, for the plans that have one.
  const trials = plans.filter((plan) => plan.trialDays);
  const trialNames = trials.map((plan) => plan.name).join(" and ");
  const lead = `<p class="body">${escape(free.name)} is for one person. The paid plans have higher limits, monthly or yearly${trials.length ? `, and ${escape(trialNames)} ${trials.length === 1 ? "starts" : "start"} with ${trials[0]!.trialDays} days free` : ""}. You bring the computers and the models on every plan.</p>`;
  const includes = EVERY_PLAN_INCLUDES.map((text) => item("i-check", text)).join("");
  const trialTerms = trials.length
    ? `${trialNames} ${trials.length === 1 ? "starts" : "start"} with ${trials[0]!.trialDays} days free. Polar takes your card at checkout and charges it when the trial ends, unless you cancel before. One free trial per person. `
    : "";
  const group = (id: string, iconName: string, title: string, cards: string) =>
    `<div class="plans__group" role="group" aria-labelledby="${id}"><p class="plans__group-title" id="${id}">${icon(iconName)}${escape(title)}</p>${cards}</div>`;
  const cards = [
    `<div class="plans">`,
    `<div class="plans__grid">`,
    group("plans-individuals", "i-user-round", "For one person", freeCard(free, hosted) + plans.map((plan) => planCard(plan, hosted)).join("")),
    group("plans-teams", "i-building-2", "For teams and companies", teamCard(team, hosted) + enterpriseCard(false)),
    `</div>`,
    `<div class="plans__foot">`,
    `<div class="plans__includes"><p class="plans__includes-title">Every plan includes</p><ul>${includes}</ul></div>`,
    `<p class="plans__fine">Prices in US dollars. VAT is included where it applies, and US, Canadian and Indian sales tax is added at checkout. Payments, receipts and invoices by Polar, the merchant of record. ${escape(trialTerms)}14-day money-back guarantee. ${escape(ENTERPRISE.terms)}</p>`,
    `</div>`,
    `</div>`,
  ].join("");
  return { lead, plans: cards };
}

/**
 * The built landing document with its pricing: the lead `pricing` gives (else the lead as written) and its cards,
 * or no cards without `pricing`. A document without exactly one placeholder and one lead fails the build.
 */
export function addressLandingPricing(html: string, pricing: LandingPricing | null): string {
  const places = html.match(PLANS_PLACEHOLDER)?.length ?? 0;
  const leads = html.match(PRICING_LEAD)?.length ?? 0;
  if (places !== 1 || leads !== 1) throw new Error("src/landing/landing.html no longer holds one data-pricing-plans place and one data-pricing-lead lead: update src/landing/pricing.ts");
  // Replacer functions: the "$" of a price must never read as a replacement pattern.
  if (!pricing) return html.replace(PLANS_PLACEHOLDER, () => "");
  const lead = pricing.lead;
  return (lead === null ? html : html.replace(PRICING_LEAD, () => lead)).replace(PLANS_PLACEHOLDER, () => pricing.plans);
}
