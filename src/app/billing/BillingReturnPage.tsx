/**
 * `/billing/return`: where Polar's checkout sends
 * the browser back, with `checkout_id`. The page asks the server to verify the
 * checkout with Polar (`verifyBillingCheckout`), which activates the plan at
 * once when it is paid. While Polar is still confirming the payment it asks
 * again, first after 2 seconds and then less often, for up to a minute; after
 * that the plan activates by itself (webhooks and reconciliation), and the page
 * says so.
 *
 * It continues where the checkout started (`surface`): the setup checklist's
 * Ready step, the app, or Settings → Billing. An expired or failed checkout
 * leads back to the plans there.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { ArrowRight, CircleAlert, CircleCheck, Clock, Loader2, RotateCcw } from "lucide-react";
import { client } from "@/api/client";
import { Button } from "@/components/ui/button";
import { authClient } from "@/platform-lib/auth-client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { billingCheckoutVerifyRequestSchema, type BillingSurface } from "../../../shared/billing";
import { billingRefusal, refreshBilling, rememberPlanIntent, useBillingOn } from "./billing-api";
import { formatBillingDate, planName, priceText } from "./billing-format";
import { BillingPageLoading, BillingSignIn } from "./billing-page-ui";
import { useDocumentTitle } from "@/app/document-title";
import { PRODUCT_NAME } from "@/app/product-name";

const POLL_FIRST_MS = 2000;
const POLL_MAX_MS = 10_000;
const POLL_FOR_MS = 60_000;

type VerifyResult = Awaited<ReturnType<typeof client.verifyBillingCheckout>>["payload"];
type ReturnState =
  | { kind: "verifying" }
  | { kind: "waiting"; result: VerifyResult }
  | { kind: "slow"; result: VerifyResult }
  | { kind: "succeeded"; result: VerifyResult }
  | { kind: "expired" | "failed"; result: VerifyResult }
  | { kind: "missing" }
  | { kind: "off" }
  | { kind: "error"; message: string };

/** Where each surface continues after a checkout, and where its plans are. A Team checkout started on `/plans` goes on
 * to the team's Billing tab, where its admin invites the members it pays for. */
const DESTINATIONS: Readonly<Record<BillingSurface, { next: string; plans: string }>> = {
  onboarding: { next: "Continue to your first task", plans: "Back to the Plan step" },
  plans: { next: "Continue", plans: "Back to the plans" },
  settings: { next: "Back to Settings → Billing", plans: "Back to Settings → Billing" },
  team: { next: "Back to the team's Billing", plans: "Back to the team's Billing" },
};

type Destination = { surface: BillingSurface; team: { slug: string } | null };

function useDestinations() {
  const navigate = useNavigate();
  const toTeam = (team: { slug: string }) => void navigate({ to: APP_ROUTE_PATHS.teamBilling, params: { team: team.slug } });
  return {
    next({ surface, team }: Destination) {
      if (surface === "onboarding") void navigate({ to: APP_ROUTE_PATHS.onboarding, hash: "ready" });
      else if (surface === "settings") void navigate({ to: APP_ROUTE_PATHS.settingsBilling });
      else if (team) toTeam(team);
      else void navigate({ to: APP_ROUTE_PATHS.home });
    },
    plans({ surface, team }: Destination) {
      // A Team checkout that didn't go through: the plan picker opens on Team again.
      if (team) rememberPlanIntent();
      if (surface === "onboarding") void navigate({ to: APP_ROUTE_PATHS.onboarding, hash: "plan" });
      else if (surface === "settings") void navigate({ to: APP_ROUTE_PATHS.settingsBilling });
      else if (surface === "team" && team) toTeam(team);
      else void navigate({ to: APP_ROUTE_PATHS.plans });
    },
  };
}

/** The checkout this return names, or null when it names none a checkout could have. */
function returnedCheckoutId(): string | null {
  const value = new URLSearchParams(window.location.search).get("checkout_id");
  return value && billingCheckoutVerifyRequestSchema.safeParse({ checkoutId: value }).success ? value : null;
}

function Outcome({
  icon,
  tone,
  title,
  children,
  actions,
}: {
  icon: typeof CircleCheck;
  tone: "ok" | "warn" | "error" | "busy";
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const Icon = icon;
  const ref = useRef<HTMLHeadingElement>(null);
  // The outcome is the page's news: it takes focus, so it is read out.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [title]);
  const iconClass =
    tone === "ok"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "warn"
        ? "text-amber-600 dark:text-amber-400"
        : tone === "error"
          ? "text-destructive"
          : "animate-spin text-muted-foreground";
  return (
    <section className="mx-auto w-full max-w-xl pb-16 pt-2 sm:pt-6">
      <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <Icon aria-hidden className={`size-9 ${iconClass}`} />
        <h1 ref={ref} tabIndex={-1} className="mt-4 text-2xl font-semibold tracking-tight outline-none">
          {title}
        </h1>
        {children ? <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div> : null}
        {actions ? <div className="mt-6 flex flex-col gap-2 sm:flex-row [&>*]:w-full sm:[&>*]:w-auto">{actions}</div> : null}
      </div>
    </section>
  );
}

export function BillingReturnPage() {
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const on = useBillingOn(signedIn);
  const checkoutId = useMemo(returnedCheckoutId, []);
  const [state, setState] = useState<ReturnState>({ kind: "verifying" });
  // Check again restarts the minute of asking.
  const [attempt, setAttempt] = useState(0);
  const destinations = useDestinations();
  useDocumentTitle("Your checkout");

  useEffect(() => {
    if (!signedIn || on !== true) return;
    if (!checkoutId) {
      setState({ kind: "missing" });
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    const started = Date.now();
    let answered = false;
    let delay = POLL_FIRST_MS;
    // Each question comes later than the one before (×1.5, at most 10 s), and twice as late after a failure (Polar busy
    // or rate-limiting: the sandbox's 100 requests a minute are shared by every installation that uses the same sandbox).
    const askAgain = (failed: boolean) => {
      if (failed) delay = Math.min(POLL_MAX_MS, delay * 2);
      timer = window.setTimeout(() => void verify(), delay);
      delay = Math.min(POLL_MAX_MS, Math.round(delay * 1.5));
    };
    const verify = async () => {
      try {
        const { payload } = await client.verifyBillingCheckout({ body: { checkoutId } });
        if (cancelled) return;
        answered = true;
        if (payload.status === "succeeded") {
          setState({ kind: "succeeded", result: payload });
          void refreshBilling();
          return;
        }
        if (payload.status === "expired" || payload.status === "failed") {
          setState({ kind: payload.status, result: payload });
          void refreshBilling();
          return;
        }
        // Processing (Polar confirms the payment) or open: ask again, for up to a minute.
        if (Date.now() - started >= POLL_FOR_MS) {
          setState({ kind: "slow", result: payload });
          void refreshBilling();
          return;
        }
        setState({ kind: "waiting", result: payload });
        askAgain(false);
      } catch (error) {
        if (cancelled) return;
        const refusal = billingRefusal(error, "Could not confirm your checkout with Polar.");
        if (refusal.code === "billing_not_offered") return setState({ kind: "off" });
        if (refusal.status === 404) return setState({ kind: "missing" });
        // A moment's failure while Polar confirms: keep asking within the minute.
        if (answered && Date.now() - started < POLL_FOR_MS) {
          askAgain(true);
          return;
        }
        setState({ kind: "error", message: refusal.message });
      }
    };
    setState({ kind: "verifying" });
    void verify();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [signedIn, on, checkoutId, attempt]);

  if (session.isPending) return <BillingPageLoading label="Confirming your checkout…" />;
  if (!signedIn)
    return (
      <BillingSignIn
        title="Sign in to finish your checkout"
        lead={`Sign in with the account you checked out with, and ${PRODUCT_NAME} confirms your plan.`}
        returnTo={`${window.location.pathname}${window.location.search}`}
      />
    );
  if (on === undefined) return <BillingPageLoading label="Confirming your checkout…" />;

  const shown: ReturnState = on ? state : { kind: "off" };
  switch (shown.kind) {
    case "verifying":
    case "waiting":
      return (
        <Outcome icon={Loader2} tone="busy" title="Confirming your checkout…">
          <p role="status">Polar is confirming your checkout. This usually takes a few seconds.</p>
        </Outcome>
      );
    case "slow":
      return (
        <Outcome
          icon={Clock}
          tone="warn"
          title="Polar is still confirming your checkout"
          actions={
            <>
              <Button type="button" className={STEP_BUTTON} onClick={() => destinations.next(shown.result)}>
                {shown.result.team && shown.result.surface === "plans" ? "Go to the team's Billing" : DESTINATIONS[shown.result.surface].next}
                <ArrowRight aria-hidden />
              </Button>
              <Button type="button" variant="outline" className={STEP_BUTTON} onClick={() => setAttempt((count) => count + 1)}>
                <RotateCcw aria-hidden />
                Check again
              </Button>
            </>
          }
        >
          <p>
            {shown.result.team ? `${shown.result.team.name}'s plan` : "Your plan"} activates by itself once Polar confirms the checkout: there's nothing more to do. Polar
            emails the receipt.
          </p>
        </Outcome>
      );
    case "succeeded":
      return shown.result.team ? (
        <Outcome
          icon={CircleCheck}
          tone="ok"
          title={`${shown.result.team.name} is on the Team plan`}
          actions={
            <Button type="button" className={STEP_BUTTON} onClick={() => destinations.next(shown.result)}>
              {shown.result.surface === "plans" ? "Go to the team's Billing" : DESTINATIONS[shown.result.surface].next}
              <ArrowRight aria-hidden />
            </Button>
          }
        >
          <p>Every member of {shown.result.team.name} runs agents now, with Standard's limits each. Invite the rest of your team: each member adds a seat to the bill, prorated.</p>
          <p>Polar emails the receipt. The team's admins manage its payment method and invoices on its Billing tab.</p>
        </Outcome>
      ) : shown.result.trial ? (
        // A free trial started: nothing was charged; Polar charges when it ends.
        <Outcome
          icon={CircleCheck}
          tone="ok"
          title="Your free trial has started"
          actions={
            <Button type="button" className={STEP_BUTTON} onClick={() => destinations.next(shown.result)}>
              {DESTINATIONS[shown.result.surface].next}
              <ArrowRight aria-hidden />
            </Button>
          }
        >
          <p>
            Welcome to {PRODUCT_NAME}{shown.result.access.plan ? ` ${planName(shown.result.access.plan)}` : ""}. Your agents can run now, on your workers with your models.
          </p>
          <p>
            Nothing is charged today. On {formatBillingDate(shown.result.trial.endsAt) ?? "the trial's last day"}, Polar charges {priceText(shown.result.trial.amount, shown.result.trial.interval)}{" "}
            unless you cancel before in Settings → Billing; it emails you 3 days before.
          </p>
        </Outcome>
      ) : (
        <Outcome
          icon={CircleCheck}
          tone="ok"
          title="You're subscribed"
          actions={
            <Button type="button" className={STEP_BUTTON} onClick={() => destinations.next(shown.result)}>
              {DESTINATIONS[shown.result.surface].next}
              <ArrowRight aria-hidden />
            </Button>
          }
        >
          <p>
            Welcome to {PRODUCT_NAME}{shown.result.access.plan ? ` ${planName(shown.result.access.plan)}` : ""}. Your agents can run now, on your workers with your models.
          </p>
          <p>Polar emails your receipt. Manage your plan, payment method and invoices any time in Settings → Billing.</p>
        </Outcome>
      );
    case "expired":
    case "failed":
      return (
        <Outcome
          icon={CircleAlert}
          tone="error"
          title={shown.kind === "expired" ? "This checkout expired" : "The payment didn't go through"}
          actions={
            <Button type="button" className={STEP_BUTTON} onClick={() => destinations.plans(shown.result)}>
              {DESTINATIONS[shown.result.surface].plans}
            </Button>
          }
        >
          <p>
            {shown.kind === "expired"
              ? "It wasn't paid in time, and nothing was charged. Start a new checkout from the plans."
              : "Polar couldn't take the payment. Start a new checkout from the plans, with the same card or another one."}
          </p>
        </Outcome>
      );
    case "missing":
      return (
        <Outcome
          icon={CircleAlert}
          tone="error"
          title="This checkout isn't yours or doesn't exist"
          actions={
            <Button type="button" variant="outline" className={STEP_BUTTON} onClick={() => destinations.plans({ surface: "plans", team: null })}>
              See the plans
            </Button>
          }
        >
          <p>If you paid with another {PRODUCT_NAME} account, sign in with that account to see its plan.</p>
        </Outcome>
      );
    case "off":
      return (
        <Outcome icon={CircleAlert} tone="warn" title="Plans aren't available here">
          <p>This installation runs agents without a plan.</p>
        </Outcome>
      );
    case "error":
      return (
        <Outcome
          icon={CircleAlert}
          tone="error"
          title="Your checkout couldn't be confirmed yet"
          actions={
            <Button type="button" variant="outline" className={STEP_BUTTON} onClick={() => setAttempt((count) => count + 1)}>
              <RotateCcw aria-hidden />
              Check again
            </Button>
          }
        >
          <p>{shown.message}</p>
          <p>If you paid, your plan activates by itself once Polar confirms the payment.</p>
        </Outcome>
      );
  }
}
