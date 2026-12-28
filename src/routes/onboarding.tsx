import { createFileRoute, redirect } from "@richie-router/react";
import { OnboardingPage } from "@/app/onboarding/OnboardingPage";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { OPEN_LLM_ROUTER_FLOW_PARAM, OPEN_LLM_ROUTER_RESULT_PARAM } from "../../shared/open-llm-router";

export const Route = createFileRoute("/onboarding")({
  // Open LLM Router was once connected in the setup too. A callback still on its way here goes on to Settings → Models,
  // with its query, where the connection is finished.
  beforeLoad: ({ location }) => {
    const search = location.search as Record<string, unknown>;
    if (OPEN_LLM_ROUTER_FLOW_PARAM in search || OPEN_LLM_ROUTER_RESULT_PARAM in search) throw redirect({ to: APP_ROUTE_PATHS.settingsModels, search, replace: true });
  },
  component: OnboardingPage,
});
