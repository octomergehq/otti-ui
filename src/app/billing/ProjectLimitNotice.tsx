/**
 * Free's limit on projects, said where someone is about to make one: New project shows it in place of its form. The
 * server refuses another project anyway (402 `project_limit`), wherever it is asked for, and names the plans.
 */
import { Link } from "@richie-router/react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { useBilling } from "./billing-api";
import { offersPlans } from "./plan-offers";

/** The person's own projects at their plan's limit, or null: below it, without a limit, or not known yet. A team's count
 * for the team. */
export function useProjectLimitReached(): { limit: number; count: number } | null {
  const { billing } = useBilling();
  const limit = billing?.access.reason === "free" ? (billing.freePlan?.limits.projects ?? null) : null;
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: limit !== null });
  const count = projects.data?.payload.filter((project) => !project.team).length ?? 0;
  return limit !== null && count >= limit ? { limit, count } : null;
}

export function ProjectLimitNotice({ limit, count }: { limit: number; count: number }) {
  const { billing } = useBilling();
  return (
    <Callout
      tone="info"
      role="status"
      title={`${billing?.freePlan?.name ?? "Free"} holds ${limit} projects, and you have ${count}.`}
      actions={
        offersPlans ? (
          <Button asChild size="sm" variant="outline">
            <Link to={APP_ROUTE_PATHS.plans}>See the plans</Link>
          </Button>
        ) : null
      }
    >
      <p>{offersPlans ? "Delete one you no longer need, or choose a plan without a limit on projects." : "Delete one you no longer need."}</p>
    </Callout>
  );
}
