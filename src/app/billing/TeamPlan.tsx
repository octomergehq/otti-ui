/**
 * The Team plan in the web app: its card (a price per member, Standard's limits for
 * each), the plan picker's Team panel (a team the account is an admin of, or a new one, then Polar's checkout for its
 * members), and the Team checkout that the picker and a team's Billing tab start. Prices come from the billing view's
 * `teamPlan`; the seats are the team's members, as the server counts them at checkout.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { ArrowRight, Bot, FolderTree, GitBranch, HardDrive, Loader2, Users } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Callout, STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { AppLink } from "@/app/teams/team-ui";
import type { BillingSurface, BillingTeamView, BillingView, TeamPlanView } from "../../../shared/billing";
import { formatUsd, formatWorkspaceBytes, formatWorkspaceFiles, type BillingInterval } from "../../../shared/billing-plans";
import { isValidTeamSlug, suggestTeamSlug, TEAM_NAME_MAX_LENGTH, TEAM_SLUG_HINT, teamBillingPath } from "../../../shared/teams";
import { refreshBilling, startTeamCheckout, type BillingRefusal } from "./billing-api";
import { IntervalToggle, NoticeCallout, type Notice } from "./billing-controls";
import { formatBillingDate, INTERVAL_ADVERB, INTERVAL_UNIT } from "./billing-format";

const plural = (count: number, one: string, many: string) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** "3 members × $30 = $90/month": what a team's members cost a period at the plan's price. */
export function teamCostText(plan: TeamPlanView, members: number, interval: BillingInterval): string {
  const price = plan.seatPrices[interval];
  return `${plural(members, "member", "members")} × ${formatUsd(price)} = ${formatUsd(price * members)}/${INTERVAL_UNIT[interval]}`;
}

/** The Team plan's card: the price per member, Standard's limits for each member, and how the bill follows the team. */
export function TeamPlanCard({ plan, interval, children }: { plan: TeamPlanView; interval: BillingInterval; children?: ReactNode }) {
  const id = useId();
  return (
    <article aria-labelledby={`${id}-name`} className="flex min-w-0 flex-col rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 id={`${id}-name`} className="text-lg font-semibold tracking-tight">
          {plan.name}
        </h3>
        <span className="inline-flex items-center gap-1 rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          <Users aria-hidden className="size-3" />
          Per member
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{plan.summary}</p>

      <p className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-4xl font-semibold tabular-nums tracking-tight">{formatUsd(plan.seatPrices[interval])}</span>
        <span className="text-sm text-muted-foreground">per member/{INTERVAL_UNIT[interval]}</span>
      </p>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Billed {INTERVAL_ADVERB[interval]} for every member of the team, admins included. Someone who joins or leaves changes the next invoice, prorated.
      </p>

      <ul className="mt-5 space-y-2 border-t pt-4 text-sm">
        <li className="flex min-w-0 items-start gap-2.5">
          <Bot aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>
            <span className="font-medium tabular-nums">{plan.limits.maxParallelRuns.toLocaleString("en-US")}</span> agents at once for each member
          </span>
        </li>
        <li className="flex min-w-0 items-start gap-2.5">
          <HardDrive aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Each member's storage: {formatWorkspaceBytes(plan.limits.workspaceBytes)} for their workspace and conversations</span>
        </li>
        <li className="flex min-w-0 items-start gap-2.5">
          <FolderTree aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Each member's workspace: {formatWorkspaceFiles(plan.limits.workspaceFiles)}</span>
        </li>
        <li className="flex min-w-0 items-start gap-2.5">
          <GitBranch aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>Project history: {formatWorkspaceBytes(plan.limits.projectHistoryBytes)} per project</span>
        </li>
      </ul>
      {children ? <div className="mt-5 min-w-0 border-t pt-5">{children}</div> : null}
    </article>
  );
}

/** A refusal of a Team checkout as the picker and the Billing tab say it. */
function teamRefusalNotice(refusal: BillingRefusal): Notice {
  switch (refusal.code) {
    case "already_subscribed":
    case "checkout_superseded":
      return { tone: "info", title: refusal.message };
    case "seats_full":
      return { tone: "warn", title: "There aren't enough free seats for the team right now", body: refusal.message };
    case "billing_unavailable":
    case "billing_not_offered":
      return { tone: "error", title: "Team checkout isn't available right now", body: refusal.message };
    default:
      return { tone: "error", title: "The checkout didn't start", body: refusal.message };
  }
}

/**
 * A Team checkout for a team, from the picker or the team's Billing tab: `pending` names the team whose checkout is
 * starting; a refusal reads billing again and becomes `notice`.
 */
export function useTeamCheckout(surface: BillingSurface) {
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // Back from Polar's checkout through the browser's back-forward cache: the checkout may hold seats now.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setPending(null);
      void refreshBilling();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const checkout = async (team: string, interval: BillingInterval) => {
    setPending(team);
    setNotice(null);
    const result = await startTeamCheckout(team, { interval, surface });
    if (result.ok) return; // The page is going to Polar's checkout.
    setPending(null);
    await refreshBilling();
    setNotice(teamRefusalNotice(result.refusal));
  };
  return { pending, setPending, notice, setNotice, checkout };
}

/** Why Team checkout can't start now, where it can't: Team's products at Polar, or Polar itself. */
export function TeamUnavailable({ reason }: { reason: string | null }) {
  return (
    <Callout tone="warn" title="Team checkout isn't available right now">
      <p>{reason ?? "Try again later."}</p>
    </Callout>
  );
}

const NEW_TEAM = "\u0000new";

/** A team in the picker's list, with what it would cost or why it can't be chosen. */
function TeamChoiceDetail({ team, plan, interval }: { team: BillingTeamView; plan: TeamPlanView; interval: BillingInterval }) {
  const ended = team.subscription && !team.subscription.entitled ? formatBillingDate(team.subscription.endedAt ?? team.subscription.endsAt) : null;
  return (
    <span className="block truncate text-xs text-muted-foreground">
      <span className="font-mono">/t/{team.slug}</span> · {teamCostText(plan, team.memberCount, interval)}
      {team.subscription && !team.subscription.entitled ? ` · Team plan ${ended ? `ended ${ended}` : "ended"}` : ""}
    </span>
  );
}

/**
 * The plan picker's Team panel: the plan's card with the account's teams. A team it is an admin of and that has no
 * plan can be chosen, or a new team made here (the account becomes its admin); a covered team links its Billing tab;
 * one it is only a member of names who buys it. Continue makes the new team if needed, then opens Polar's checkout.
 */
export function TeamPlanPanel({ view, surface, interval, onInterval }: { view: BillingView; surface: BillingSurface; interval: BillingInterval; onInterval: (interval: BillingInterval) => void }) {
  const plan = view.teamPlan;
  const { pending, setPending, notice, setNotice, checkout } = useTeamCheckout(surface);
  const buyable = view.teams.filter((team) => team.role === "admin" && !team.subscription?.entitled);
  const covered = view.teams.filter((team) => team.subscription?.entitled);
  const memberOnly = view.teams.filter((team) => team.role !== "admin" && !team.subscription?.entitled);
  const [choice, setChoice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slugInput, setSlugInput] = useState<string | null>(null);
  const groupId = useId();
  if (!plan) return null;

  // The choice, kept valid as the teams change: a team that got a plan or went away falls back to the first one left.
  const selected = choice === NEW_TEAM || (choice && buyable.some((team) => team.slug === choice)) ? choice : (buyable[0]?.slug ?? NEW_TEAM);
  const chosen = buyable.find((team) => team.slug === selected) ?? null;
  const slug = slugInput ?? suggestTeamSlug(name);
  const slugProblem = slug && !isValidTeamSlug(slug) ? TEAM_SLUG_HINT : null;
  const newTeamReady = !!name.trim() && !!slug && !slugProblem;
  const available = view.teamCheckout.available;
  const busy = pending !== null;
  const disabled = !available || busy || (selected === NEW_TEAM ? !newTeamReady : !chosen);

  const go = async () => {
    if (disabled) return;
    if (chosen) {
      await checkout(chosen.slug, interval);
      return;
    }
    // A new team first: the account becomes its admin and its only member, then the checkout for one seat.
    setPending(NEW_TEAM);
    setNotice(null);
    let created: { slug: string };
    try {
      created = (await client.createTeam({ body: { name: name.trim(), slug } })).payload;
    } catch (cause) {
      setPending(null);
      setNotice({ tone: "error", title: "The team wasn't created", body: apiErrorMessage(cause, "Try again.") });
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["listTeams"] });
    setChoice(created.slug);
    setName("");
    setSlugInput(null);
    await checkout(created.slug, interval);
  };

  return (
    <div className="min-w-0 space-y-5">
      <NoticeCallout notice={notice} />
      {!available ? <TeamUnavailable reason={view.teamCheckout.reason} /> : null}
      <IntervalToggle value={interval} onChange={onInterval} disabled={busy} />
      <TeamPlanCard plan={plan} interval={interval}>
        <fieldset className="min-w-0 space-y-3" disabled={busy}>
          <legend className="mb-3 text-sm font-medium">Which team?</legend>
          <div className="min-w-0 space-y-2">
            {buyable.map((team) => (
              <label key={team.slug} className={cn("flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors", selected === team.slug ? "border-primary bg-primary/5" : "hover:bg-muted/40")}>
                <input type="radio" name={`${groupId}-team`} className="mt-1 size-4 shrink-0 accent-current" checked={selected === team.slug} onChange={() => setChoice(team.slug)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{team.name}</span>
                  <TeamChoiceDetail team={team} plan={plan} interval={interval} />
                </span>
              </label>
            ))}
            <label className={cn("flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors", selected === NEW_TEAM ? "border-primary bg-primary/5" : "hover:bg-muted/40")}>
              <input type="radio" name={`${groupId}-team`} className="mt-1 size-4 shrink-0 accent-current" checked={selected === NEW_TEAM} onChange={() => setChoice(NEW_TEAM)} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">A new team</span>
                <span className="block text-xs text-muted-foreground">You become its admin; invite the others after checkout.</span>
              </span>
            </label>
          </div>
          {selected === NEW_TEAM ? (
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-medium">
                Team name
                <Input value={name} maxLength={TEAM_NAME_MAX_LENGTH} onChange={(event) => setName(event.target.value)} placeholder="Acme platform" />
              </label>
              <label className="grid gap-1.5 text-xs font-medium">
                URL
                <span className="flex items-center gap-1">
                  <span className="font-mono text-xs text-muted-foreground">/t/</span>
                  <Input value={slug} onChange={(event) => setSlugInput(event.target.value.toLowerCase())} placeholder="acme-platform" className="font-mono" />
                </span>
              </label>
              <p className={cn("text-xs sm:col-span-2", slugProblem ? "text-destructive" : "text-muted-foreground")}>
                {slugProblem ?? "The URL is permanent: team pages and branch links use it."}
              </p>
            </div>
          ) : null}
          {covered.length || memberOnly.length ? (
            <ul className="min-w-0 space-y-1 text-xs text-muted-foreground">
              {covered.map((team) => (
                <li key={team.slug} className="truncate">
                  <span className="font-medium text-foreground">{team.name}</span> is on the Team plan ·{" "}
                  <AppLink href={teamBillingPath(team.slug)} className="font-medium text-primary underline-offset-4 hover:underline">
                    its Billing
                  </AppLink>
                </li>
              ))}
              {memberOnly.map((team) => (
                <li key={team.slug} className="truncate">
                  <span className="font-medium text-foreground">{team.name}</span>: its admins buy the Team plan for it.
                </li>
              ))}
            </ul>
          ) : null}
        </fieldset>

        <div className="mt-5 space-y-3">
          <p className="text-sm">
            {selected === NEW_TEAM ? (
              <>
                Just you for now: <span className="font-medium tabular-nums">{teamCostText(plan, 1, interval)}</span>. Each member you invite adds{" "}
                {formatUsd(plan.seatPrices[interval])}/{INTERVAL_UNIT[interval]}, prorated.
              </>
            ) : chosen ? (
              <>
                {chosen.name}: <span className="font-medium tabular-nums">{teamCostText(plan, chosen.memberCount, interval)}</span>.
              </>
            ) : null}
          </p>
          <Button type="button" className={cn(STEP_BUTTON, "w-full sm:w-auto")} disabled={disabled} title={!available ? (view.teamCheckout.reason ?? undefined) : undefined} onClick={() => void go()}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
            {pending === NEW_TEAM ? "Creating the team…" : busy ? "Opening checkout…" : "Continue to checkout"}
            {busy ? null : <ArrowRight aria-hidden />}
          </Button>
        </div>
      </TeamPlanCard>
    </div>
  );
}
