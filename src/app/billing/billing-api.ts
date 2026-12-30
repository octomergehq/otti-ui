/**
 * The web app's reads and writes of billing: whether
 * billing is on here (`getSettings().installation.billing`), the account's
 * billing (`getBilling`, for banners, the composer, onboarding and Settings),
 * the plan picker's own read (`getBillingPlans`, which records `plan_viewed`
 * on the server: nothing is sent from the browser), and the actions: a Polar
 * checkout, the customer portal and the seat waitlist. Every change refreshes
 * the billing reads and the settings.
 *
 * A team's Team plan has its own read, the
 * team's Billing tab (`getTeamBilling`), and its own actions, which only the
 * team's admins use: its checkout, its portal and its switch of interval.
 *
 * Billing off (an edition without billing, or an installation without its
 * billing configuration) reads as `on: false`, and the app shows nothing of billing.
 */
import { HTTPError, isErrorResponse } from "@richie-rpc/client";
import { api, client, queryClient } from "@/api/client";
import { leaveFor } from "@/app/desktop/browser-only";
import { BILLING_REFUSAL_CODES, type BillingRefusalCode, type BillingSurface, type BillingView, type TeamBillingView } from "../../../shared/billing";
import type { BillingInterval, BillingPlanId } from "../../../shared/billing-plans";
import { isBillingPlanId } from "../../../shared/billing-plans";

export const BILLING_QUERY_KEY = ["getBilling"] as const;
/** The plan picker's read, per surface. */
export const billingPlansQueryKey = (surface: BillingSurface) => ["getBillingPlans", surface] as const;
/** A team's Billing tab's read. */
export const teamBillingQueryKey = (team: string) => ["getTeamBilling", team] as const;

/** Whether billing is on in this installation; undefined until the settings are read (or when they can't be). */
export function useBillingOn(enabled = true): boolean | undefined {
  return useBillingSettings(enabled).on;
}

function useBillingSettings(enabled: boolean) {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {}, enabled });
  return { on: settings.data?.status === 200 ? settings.data.payload.installation.billing : undefined, settings };
}

/**
 * The account's billing, read only where billing is on. `billing` is null
 * while it loads, where billing is off, and when it can't be read (`query`
 * says which; `settings` whether billing is on could be read). `poll` keeps it
 * current for the app-wide banners: a seat offer or a failed payment can
 * arrive at any time.
 */
export function useBilling({ enabled = true, poll = false }: { enabled?: boolean; poll?: boolean } = {}) {
  const { on, settings } = useBillingSettings(enabled);
  const query = api.getBilling.useQuery({
    queryKey: [...BILLING_QUERY_KEY],
    queryData: {},
    enabled: enabled && on === true,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchInterval: poll ? 5 * 60_000 : false,
  });
  const view = query.data?.status === 200 ? query.data.payload : null;
  return { on: on === undefined ? undefined : on && (view ? view.offered : true), billing: view?.offered ? view : null, query, settings };
}

/**
 * The plan picker's view: its own read (`getBillingPlans`), once per picker
 * shown and again after a change, and the account's billing (`getBilling`)
 * whenever that is newer, so a seat offered or a plan bought elsewhere shows
 * without another read of the plans (and another `plan_viewed`).
 */
export function usePlanPickerView(surface: BillingSurface) {
  const plans = api.getBillingPlans.useQuery({
    queryKey: [...billingPlansQueryKey(surface)],
    queryData: { query: { surface } },
    staleTime: Infinity,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const billing = api.getBilling.useQuery({
    queryKey: [...BILLING_QUERY_KEY],
    queryData: {},
    enabled: plans.data?.status === 200,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const fromPlans = plans.data?.status === 200 ? plans.data.payload : null;
  const fromBilling = billing.data?.status === 200 ? billing.data.payload : null;
  const view = fromPlans && fromBilling && billing.dataUpdatedAt > plans.dataUpdatedAt ? fromBilling : fromPlans;
  return { view, query: plans };
}

/** Reads billing again everywhere after a change: the account's, every plan picker's, the teams' Billing tabs, and the
 * settings. A change of a team's members or of its plan changes who it covers, so the team pages call it too. */
export async function refreshBilling(view?: BillingView) {
  if (view) queryClient.setQueryData([...BILLING_QUERY_KEY], { status: 200, payload: view });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [...BILLING_QUERY_KEY] }),
    queryClient.invalidateQueries({ queryKey: ["getBillingPlans"] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamBilling"] }),
    queryClient.invalidateQueries({ queryKey: ["getSettings"] }),
  ]);
}

/** A team's Billing tab: whether the Team plan covers the team and, for its admins, how it is billed. */
export function useTeamBilling(team: string, enabled = true) {
  return api.getTeamBilling.useQuery({
    queryKey: [...teamBillingQueryKey(team)],
    queryData: { params: { team } },
    enabled,
    retry: false,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
}

const PLAN_INTENT_KEY = "r5d:billing:plan-intent";

/** What the plan picker opens on: a plan for the account itself, or the Team plan. */
export type PlanIntent = BillingPlanId | "team";
const isPlanIntent = (value: unknown): value is PlanIntent => value === "team" || isBillingPlanId(value);

/**
 * What the plan picker opens on: `/plans?plan=team` (the landing page's Team card links there, through sign-in and
 * sign-up) on the Team plan, and `/plans?plan=standard` (its free-trial button) on the plans for the account with
 * Standard chosen. This tab remembers it for its session, so the setup checklist's Plan step opens on it too. A
 * checkout started, or a choice of the other audience, forgets it.
 */
export function readPlanIntent(): PlanIntent | null {
  try {
    const asked = new URLSearchParams(window.location.search).get("plan");
    if (isPlanIntent(asked)) {
      window.sessionStorage.setItem(PLAN_INTENT_KEY, asked);
      return asked;
    }
    const kept = window.sessionStorage.getItem(PLAN_INTENT_KEY);
    return isPlanIntent(kept) ? kept : null;
  } catch {
    return null;
  }
}

export function forgetPlanIntent() {
  try {
    window.sessionStorage.removeItem(PLAN_INTENT_KEY);
  } catch {
    /* Storage may be unavailable: nothing was remembered. */
  }
}

/** Opens the plan picker on Team again in this tab: a Team checkout that didn't go through goes back to it. */
export function rememberPlanIntent() {
  try {
    window.sessionStorage.setItem(PLAN_INTENT_KEY, "team");
  } catch {
    /* Storage may be unavailable: the picker opens on the plans for the account. */
  }
}

/** A refusal of the billing API: its code, when it gave one, and the server's readable reason. */
export type BillingRefusal = { status: number | null; code: BillingRefusalCode | null; message: string };

const isRefusalCode = (value: unknown): value is BillingRefusalCode => typeof value === "string" && (BILLING_REFUSAL_CODES as readonly string[]).includes(value);

export function billingRefusal(error: unknown, fallback: string): BillingRefusal {
  const status = isErrorResponse(error) || error instanceof HTTPError ? error.status : null;
  const body = isErrorResponse(error) ? error.payload : error instanceof HTTPError ? error.body : null;
  const record = (body && typeof body === "object" ? body : {}) as { error?: unknown; code?: unknown };
  const message = typeof record.error === "string" && record.error ? record.error : error instanceof Error && error.message && status === null ? error.message : fallback;
  return { status, code: isRefusalCode(record.code) ? record.code : null, message };
}

/** Where an action that leaves for Polar went: there, or refused. `leaving`: this page is going; inside the desktop app
 * Polar opens in the browser and the page stays. */
export type PolarHandoff = { ok: true; leaving: boolean } | { ok: false; refusal: BillingRefusal };

/** A checkout's handoff: as `PolarHandoff`, or held back because Polar took the free trial off it (its email had one
 * before): the picker says so first, and `url` continues to Polar's checkout. */
export type CheckoutHandoff = PolarHandoff | { ok: "trial_refused"; url: string };

/** Starts a Polar checkout and goes there. */
export async function startCheckout(request: { plan: BillingPlanId; interval: BillingInterval; surface: BillingSurface }): Promise<CheckoutHandoff> {
  try {
    const { payload } = await client.createBillingCheckout({ body: request });
    forgetPlanIntent();
    if (payload.trialRefused) return { ok: "trial_refused", url: payload.url };
    return { ok: true, leaving: await leaveFor(payload.url) };
  } catch (error) {
    return { ok: false, refusal: billingRefusal(error, "The checkout could not be started. Try again.") };
  }
}

/** Opens Polar's customer portal (cancel, payment method, invoices, plan change): a pre-authenticated link, made per click. */
export async function openBillingPortal(): Promise<PolarHandoff> {
  try {
    const { payload } = await client.createBillingPortalSession({ body: {} });
    return { ok: true, leaving: await leaveFor(payload.url) };
  } catch (error) {
    return { ok: false, refusal: billingRefusal(error, "The billing portal could not be opened. Try again.") };
  }
}

/** Starts a Polar checkout of the Team plan for a team (its admins only) and goes there: the seats are its members. */
export async function startTeamCheckout(team: string, request: { interval: BillingInterval; surface: BillingSurface }): Promise<PolarHandoff> {
  try {
    const { payload } = await client.createTeamBillingCheckout({ params: { team }, body: request });
    forgetPlanIntent();
    return { ok: true, leaving: await leaveFor(payload.url) };
  } catch (error) {
    return { ok: false, refusal: billingRefusal(error, "The checkout could not be started. Try again.") };
  }
}

/** Opens Polar's customer portal for a team's billing, as one of its billing managers (its admins only). */
export async function openTeamBillingPortal(team: string): Promise<PolarHandoff> {
  try {
    const { payload } = await client.createTeamBillingPortalSession({ params: { team }, body: {} });
    return { ok: true, leaving: await leaveFor(payload.url) };
  } catch (error) {
    return { ok: false, refusal: billingRefusal(error, "The billing portal could not be opened. Try again.") };
  }
}

/** Switches a team's Team plan between monthly and yearly billing; answers the team's Billing tab, or a refusal. */
export async function changeTeamInterval(team: string, interval: BillingInterval): Promise<{ ok: true; view: TeamBillingView } | { ok: false; refusal: BillingRefusal }> {
  try {
    const { payload } = await client.changeTeamBillingInterval({ params: { team }, body: { interval } });
    queryClient.setQueryData([...teamBillingQueryKey(team)], { status: 200, payload });
    await refreshBilling();
    return { ok: true, view: payload };
  } catch (error) {
    await refreshBilling();
    return { ok: false, refusal: billingRefusal(error, "The billing period didn't change. Try again.") };
  }
}

export async function joinSeatWaitlist(surface: BillingSurface): Promise<BillingRefusal | null> {
  try {
    const { payload } = await client.joinBillingWaitlist({ body: { surface } });
    await refreshBilling(payload);
    return null;
  } catch (error) {
    const refusal = billingRefusal(error, "Could not join the waitlist. Try again.");
    await refreshBilling();
    return refusal;
  }
}

export async function leaveSeatWaitlist(): Promise<BillingRefusal | null> {
  try {
    const { payload } = await client.leaveBillingWaitlist({});
    await refreshBilling(payload);
    return null;
  } catch (error) {
    const refusal = billingRefusal(error, "Could not leave the waitlist. Try again.");
    await refreshBilling();
    return refusal;
  }
}
