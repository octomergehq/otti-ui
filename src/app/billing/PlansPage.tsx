/**
 * `/plans`: the plan picker. What meets one of Free's limits links here, and
 * so do the seat email and the public site's free-trial and Team buttons
 * (`?plan=standard`, `?plan=team`, through sign-in and sign-up). While the account's setup
 * checklist isn't done and wasn't closed, Set up your workspace leads into it:
 * a checkout left or abandoned comes back here.
 * Signed out, it asks to sign in and comes back. Where billing is off it only
 * says that plans aren't available.
 */
import { Link } from "@richie-router/react";
import { ArrowRight } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { authClient } from "@/platform-lib/auth-client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Callout, STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { useOnboardingLanding } from "@/app/onboarding/onboarding-state";
import { ErrorState } from "@/app/settings/settings-ui";
import { useBilling } from "./billing-api";
import { offersPlans } from "./plan-offers";
import { BillingPageFrame, BillingPageLoading, BillingSignIn } from "./billing-page-ui";
import { PlanPicker } from "./PlanPicker";
import { useDocumentTitle } from "@/app/document-title";

/** Into the setup checklist. */
function SetupButton() {
  return (
    <Button asChild type="button" variant="outline" size="sm" className={STEP_BUTTON}>
      <Link to={APP_ROUTE_PATHS.onboarding}>
        Set up your workspace
        <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}

export function PlansPage() {
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const { on, billing, settings } = useBilling({ enabled: signedIn });
  const hasPlan = !!billing && billing.access.reason !== "free";
  // Whether the checklist would open by itself after sign-in: not done, and not closed.
  const setup = useOnboardingLanding(signedIn && on === true) === "onboarding";
  useDocumentTitle(hasPlan ? "Your plan" : "Plans");

  if (!offersPlans)
    return (
      <BillingPageFrame title="Plans" narrow>
        <Callout
          tone="info"
          title="Plans aren't available in the app"
          actions={
            <Button asChild type="button" variant="outline" size="sm" className={STEP_BUTTON}>
              <Link to={APP_ROUTE_PATHS.newChat}>Start a task</Link>
            </Button>
          }
        />
      </BillingPageFrame>
    );
  if (session.isPending) return <BillingPageLoading label="Loading the plans…" />;
  if (!signedIn) return <BillingSignIn title="Choose a plan" lead="Sign in to see the plans and choose one for your account." returnTo={APP_ROUTE_PATHS.plans} />;
  if (on === undefined) {
    if (settings.isError)
      return (
        <BillingPageFrame title="Plans">
          <ErrorState message={apiErrorMessage(settings.error, "Could not load your settings.")} onRetry={() => void settings.refetch()} />
        </BillingPageFrame>
      );
    return <BillingPageLoading label="Loading the plans…" />;
  }
  if (!on)
    return (
      <BillingPageFrame title="Plans" narrow>
        <Callout
          tone="info"
          title="Plans aren't available here"
          actions={
            <Button asChild type="button" variant="outline" size="sm" className={STEP_BUTTON}>
              <Link to={APP_ROUTE_PATHS.newChat}>Start a task</Link>
            </Button>
          }
        >
          <p>This installation has no plans.</p>
        </Callout>
      </BillingPageFrame>
    );
  return (
    <BillingPageFrame
      title={hasPlan ? "Your plan" : "Plans"}
      actions={setup ? <SetupButton /> : undefined}
    >
      <PlanPicker surface="plans" />
    </BillingPageFrame>
  );
}
