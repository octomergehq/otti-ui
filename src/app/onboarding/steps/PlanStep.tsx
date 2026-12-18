/**
 * The Plan step, between Browser and Ready where billing
 * is on: agents run with a plan. The step shows the plan picker; its checkout
 * comes back to this page (`/onboarding#ready` once paid, `#plan` from
 * Polar's back link). It is done once the account may run agents: an
 * administrator, a comp, a subscription or a team's Team plan. Without one,
 * everything else in the checklist still works; Ready's first task waits for it.
 */
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanPicker } from "@/app/billing/PlanPicker";
import { formatBillingDate, formatBillingDateTime, planName, plansSummary, priceText } from "@/app/billing/billing-format";
import { canRunAgents, type OnboardingFacts } from "../onboarding-state";
import { STEP_BUTTON, StepFooter, StepLead } from "../onboarding-ui";
import type { StepContext } from "../step-context";

/** What the collapsed step says: the account's plan, its place for a seat, or the plans. */
export function planSummary(facts: OnboardingFacts): string {
  const view = facts.billing.view;
  if (!view) return "Agents run with a plan.";
  const { access, subscription, seats } = view;
  if (access.reason === "admin") return "Administrators don't need a plan.";
  if (access.reason === "comp") return `Comped by an administrator: ${planName(view.comp?.plan ?? access.plan ?? "", view)}.`;
  if (access.reason === "team") return access.team ? `On ${access.team.name}'s Team plan.` : "On a team's Team plan.";
  if (access.reason === "subscription") {
    // A free trial says until when it is free.
    if (subscription?.status === "trialing")
      return `${planName(subscription.plan, view)} · free until ${formatBillingDate(subscription.trialEnd ?? subscription.currentPeriodEnd) ?? "the trial ends"}`;
    return subscription ? `${planName(subscription.plan, view)} · ${priceText(subscription.amount, subscription.interval)}` : `${planName(access.plan ?? "", view)}.`;
  }
  if (subscription?.trialPaymentFailed) return "Your free trial's first payment failed: update your payment method.";
  if (seats.waitlist?.state === "waiting") return seats.waitlist.position !== null ? `You're #${seats.waitlist.position} in line for a seat.` : "You're in line for a seat.";
  const held = seats.waitlist?.state === "offered" ? (seats.waitlist.offerExpiresAt ?? seats.heldUntil) : seats.heldUntil;
  if (held) return `A seat is held for you until ${formatBillingDateTime(held)}.`;
  if (!seats.available) return "All seats are taken right now: join the waitlist for one.";
  return plansSummary(view);
}

export function PlanStep({ ctx }: { ctx: StepContext }) {
  const done = canRunAgents(ctx.facts);
  // The free trial a plan offers this account, if any.
  const trial = ctx.facts.billing.view?.plans.find((plan) => plan.trial) ?? null;
  return (
    <div className="min-w-0 space-y-5">
      {done ? null : (
        <StepLead>
          <strong>Agents run with a plan.</strong> Everything you set up stays yours; a plan lets agents start tasks on your workers, with your models.
          {trial?.trial ? ` Try ${trial.name} free for ${trial.trial.days} days: $0 today, and cancel any time before the trial ends.` : ""}
        </StepLead>
      )}
      <PlanPicker surface="onboarding" />
      <StepFooter onBack={ctx.back} hint={done ? undefined : "Your first task needs a plan."}>
        {done ? (
          <Button type="button" className={STEP_BUTTON} onClick={() => ctx.next()}>
            Continue
            <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button type="button" variant="ghost" className={STEP_BUTTON} onClick={() => ctx.next()}>
            Choose later
          </Button>
        )}
      </StepFooter>
    </div>
  );
}
