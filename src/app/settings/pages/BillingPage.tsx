/**
 * Settings → Billing, where billing is on: the plan the
 * account has and why (a subscription with its price, period and status, a
 * comp, an administrator's exemption, or a team's Team plan), Polar's customer
 * portal for the rest (cancel, payment method, invoices and receipts, plan
 * change), and, on Free, the plan picker with the seat waitlist. Its
 * teams with their Team plan link each team's
 * Billing tab, where the team's admins manage it. The iPhone app, which offers
 * no plan, has no Billing.
 */
import { useState, type ReactNode } from "react";
import { ArrowRight, ExternalLink, Loader2 } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { OverFreeStorage, PlanPicker } from "@/app/billing/PlanPicker";
import { openBillingPortal, useBilling } from "@/app/billing/billing-api";
import { offersPlans } from "@/app/billing/plan-offers";
import { formatBillingDate, INTERVAL_ADVERB, isEntitled, planName, priceText, subscriptionStatus, teamPlanEndText } from "@/app/billing/billing-format";
import { AppLink } from "@/app/teams/team-ui";
import { useSidebarControls } from "@/app/sidebar/sidebar-context";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import type { BillingSubscriptionView, BillingView } from "../../../../shared/billing";
import { formatUsd, formatWorkspaceBytes } from "../../../../shared/billing-plans";
import { teamBillingPath } from "../../../../shared/teams";
import { EmptyState, ErrorState, LoadingState, SettingsCard, SettingsPage, SettingsSection, StatusBadge, TOUCH_BUTTON } from "../settings-ui";

/** Manage billing: a pre-authenticated link to Polar's customer portal, made per click. */
function ManageBillingButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    const result = await openBillingPortal();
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

/** The subscription: its plan and price, how it's billed, its status in words and its free trial while it runs. */
function SubscriptionCard({ subscription, view }: { subscription: BillingSubscriptionView; view: BillingView }) {
  const status = subscriptionStatus(subscription);
  const started = formatBillingDate(subscription.startedAt);
  // The free trial: Polar charges the price when it ends, unless it is cancelled.
  const trialEnds = subscription.status === "trialing" ? formatBillingDate(subscription.trialEnd ?? subscription.currentPeriodEnd) : null;
  return (
    <SettingsCard className="space-y-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="text-lg font-semibold tracking-tight">{planName(subscription.plan, view)}</p>
        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
      </div>
      <Facts
        items={[
          ["Price", <span className="tabular-nums">{trialEnds ? `$0 until ${trialEnds}, then ${priceText(subscription.amount, subscription.interval)}` : priceText(subscription.amount, subscription.interval)}</span>],
          ["Billed", INTERVAL_ADVERB[subscription.interval]],
          ["Status", <span className={cn(status.tone === "error" && "font-medium text-destructive", status.tone === "warn" && "text-amber-700 dark:text-amber-300")}>{status.text}</span>],
          ...(started ? ([["Since", started]] as Array<[string, ReactNode]>) : []),
        ]}
      />
      {trialEnds ? (
        <div className="space-y-1 border-t pt-3 text-sm">
          <p className="font-medium">{subscription.cancelAtPeriodEnd ? `Your free trial ends on ${trialEnds}, without a charge.` : `Free trial until ${trialEnds}.`}</p>
          <p className="text-muted-foreground">
            {subscription.cancelAtPeriodEnd
              ? "To keep the plan after it, resume it in Manage billing before then."
              : `Then Polar charges ${priceText(subscription.amount, subscription.interval)} to the card you gave at checkout, and every ${subscription.interval} after. Cancel in Manage billing before ${trialEnds} and you pay nothing; Polar emails you 3 days before.`}
          </p>
        </div>
      ) : null}
    </SettingsCard>
  );
}

/** The account's teams with their Team plan, each linking its Billing tab, and the way to buy Team for a team. */
function TeamsSection({ view }: { view: BillingView }) {
  const sidebar = useSidebarControls();
  const plan = view.teamPlan;
  if (!plan) return null;
  return (
    <SettingsSection
      title="Team plan"
      description={`One plan for a whole team: ${formatUsd(plan.seatPrices.month)} per person per month, with Standard's limits for each member and any number of shared chats. A team's admins buy and manage it on its Billing tab.`}
      actions={
        view.access.reason === "free" ? null : (
          <Button asChild variant="outline" className={TOUCH_BUTTON}>
            <AppLink href={`${APP_ROUTE_PATHS.plans}?plan=team`}>
              Get it for a team
              <ArrowRight aria-hidden />
            </AppLink>
          </Button>
        )
      }
    >
      {view.teams.length ? (
        <ul className="divide-y rounded-lg border">
          {view.teams.map((team) => {
            const status = team.subscription ? subscriptionStatus(team.subscription) : null;
            return (
              <li key={team.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 p-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{team.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {team.memberCount} {team.memberCount === 1 ? "member" : "members"} · {team.role === "admin" ? "admin" : "member"}
                  </span>
                </span>
                {team.subscription?.entitled && status ? (
                  <StatusBadge tone={status.tone} title={status.text}>
                    Team plan{status.label === "Active" ? "" : ` · ${status.label}`}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="muted">No plan</StatusBadge>
                )}
                <AppLink href={teamBillingPath(team.slug)} className="text-xs font-medium text-primary underline-offset-4 hover:underline">
                  Billing
                </AppLink>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          You aren't in a team yet.{" "}
          {sidebar ? (
            <button
              type="button"
              onClick={() => sidebar.openTeams()}
              className="cursor-pointer font-medium text-primary underline-offset-4 hover:underline"
            >
              Create one
            </button>
          ) : (
            <AppLink href={APP_ROUTE_PATHS.teams} className="font-medium text-primary underline-offset-4 hover:underline">
              Create one
            </AppLink>
          )}{" "}
          to share work and pay for it on one bill.
        </p>
      )}
    </SettingsSection>
  );
}

function BillingContent({ view }: { view: BillingView }) {
  const { access, subscription, comp, portal } = view;
  const current = subscription && isEntitled(subscription) ? subscription : null;
  // A team's Team plan that covers the account beside a plan of its own: the own plan still bills it.
  const alsoCovered = current && access.reason !== "comp" ? (view.teams.find((team) => team.subscription?.entitled) ?? null) : null;
  // The day the account's own plan ends, cancelled: Free follows, unless a comp or a team's plan does.
  const endsOn = current?.cancelAtPeriodEnd && access.reason === "subscription" && !alsoCovered ? (formatBillingDate(current.endsAt ?? current.currentPeriodEnd) ?? "the end of this period") : null;
  return (
    <>
      <SettingsSection title="Plan">
        {current?.status === "past_due" ? (
          <Callout tone="error" role="alert" title="Your last payment failed." actions={portal ? <ManageBillingButton /> : null}>
            <p>Update your payment method to keep your plan. Polar tries the payment again meanwhile.</p>
          </Callout>
        ) : null}
        {access.reason === "admin" ? (
          <Callout tone="ok" title="Administrators don't need a plan.">
            <p>Your agents run with this installation's defaults.</p>
          </Callout>
        ) : null}
        {access.reason === "comp" ? (
          <Callout tone="ok" title={`An administrator gave you ${planName(comp?.plan ?? access.plan ?? "", view)}.`}>
            <p>
              {comp && formatBillingDate(comp.grantedAt) ? `Since ${formatBillingDate(comp.grantedAt)}. ` : ""}
              {current ? "Your subscription below still bills you: cancel it in Polar's portal if you no longer need it." : "You pay nothing for it."}
            </p>
          </Callout>
        ) : null}
        {access.reason === "team" && access.team ? (
          <Callout tone="ok" title={`You're on ${access.team.name}'s Team plan.`}>
            <p>
              The team pays for your plan, with Standard's limits.{teamPlanEndText(view)} Its admins manage it on the team's{" "}
              <AppLink href={teamBillingPath(access.team.slug)} className="font-medium underline underline-offset-4">
                Billing tab
              </AppLink>
              .
            </p>
          </Callout>
        ) : null}
        {alsoCovered ? (
          <Callout tone="info" title={`${alsoCovered.name}'s Team plan covers you too.`}>
            <p>Your own plan below still bills you: cancel it in Polar's portal if you no longer need it.</p>
          </Callout>
        ) : null}
        {current ? <SubscriptionCard subscription={current} view={view} /> : null}
        {endsOn && view.freePlan ? (
          <>
            <p className="text-sm text-muted-foreground">
              You go on with Free after {endsOn}: {view.freePlan.limits.maxParallelRuns} agents at once and {formatWorkspaceBytes(view.freePlan.limits.workspaceBytes)} of storage.
            </p>
            <OverFreeStorage view={view} from={endsOn} />
          </>
        ) : null}
        {access.reason === "subscription" && !current ? (
          <Callout tone="ok" title={`You're on ${planName(access.plan ?? "", view)}`}>
            <p>Your agents run on your workers with your models.</p>
          </Callout>
        ) : null}
        {access.reason === "free" ? <PlanPicker surface="settings" /> : null}
      </SettingsSection>

      <TeamsSection view={view} />

      {portal ? (
        <SettingsSection
          title="Payments and invoices"
          description="Polar, the merchant of record, keeps your payment method, invoices and receipts. In its portal you can also cancel your plan or change it."
          actions={<ManageBillingButton variant="outline" />}
        >
          <p className="text-xs text-muted-foreground">The portal opens at polar.sh and comes back here.</p>
        </SettingsSection>
      ) : null}
    </>
  );
}

export function BillingPage() {
  const { on, billing, query, settings } = useBilling();
  if (!offersPlans)
    return (
      <SettingsPage title="Billing">
        <EmptyState>Billing isn't available in the app.</EmptyState>
      </SettingsPage>
    );
  if (on === false)
    return (
      <SettingsPage title="Billing">
        <EmptyState>This installation has no plans: there's nothing to pay for.</EmptyState>
      </SettingsPage>
    );
  return (
    <SettingsPage title="Billing" description="Your plan and its payments.">
      {billing ? (
        <BillingContent view={billing} />
      ) : (on === undefined ? settings.isError : query.isError) ? (
        <ErrorState
          message={apiErrorMessage(on === undefined ? settings.error : query.error, "Could not load your plan.")}
          onRetry={() => void (on === undefined ? settings.refetch() : query.refetch())}
        />
      ) : (
        <LoadingState label="Loading your plan…" />
      )}
    </SettingsPage>
  );
}
