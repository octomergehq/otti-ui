/**
 * `/plans`: the plan picker for an account that closed
 * the setup checklist, or whose plan ended; the run gate's refusals and the
 * seat email link here, and so does the landing page's free-trial button
 * (`?plan=standard`, through sign-in and sign-up). While the account's setup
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
  const hasPlan = !!billing?.access.canRunAgents;
  // Whether the checklist would open by itself after sign-in: not done, and not closed.
  const setup = useOnboardingLanding(signedIn && on === true) === "onboarding";
  useDocumentTitle(hasPlan ? "Your plan" : "Plans");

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
          <p>This installation runs agents without a plan.</p>
        </Callout>
      </BillingPageFrame>
    );
  return (
    <BillingPageFrame
      title={hasPlan ? "Your plan" : "Choose a plan"}
      lead={hasPlan ? undefined : "A plan lets agents run on your workers, with your models. Everything you set up stays yours, with or without one."}
      actions={setup ? <SetupButton /> : undefined}
    >
      <PlanPicker surface="plans" />
    </BillingPageFrame>
  );
}
