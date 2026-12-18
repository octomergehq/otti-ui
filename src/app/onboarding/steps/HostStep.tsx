/**
 * Step 2, Worker: connect the machine where agents
 * run commands and hold the workspace.
 *
 * The account's workers, then the same "Add a worker" flow the worker menus
 * and Settings → Workers open as a dialog (AddWorker.tsx), here in a panel of
 * the page and for a worker only: the copyable prompt that lets an agent set
 * one up (in a coding harness like Claude Code or Codex, or in any chat in
 * this app), the paired commands to install, sign in and start (or a one-time
 * enrollment token for a headless server), and the worker once it connects,
 * with what the product found on it. Its "Add another" starts another round.
 */
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddWorkerPanel } from "@/app/components/AddWorker";
import { estimatedServerNow } from "../../../../shared/external-freshness";
import { workspaceWorkers } from "../onboarding-state";
import { STEP_BUTTON, StepFooter, StepLead } from "../onboarding-ui";
import type { StepContext } from "../step-context";
import { WorkerFound, WorkersList } from "./host/workers";

export function HostStep({ ctx }: { ctx: StepContext }) {
  const payload = ctx.facts.workers;
  const workers = workspaceWorkers(payload);
  const now = estimatedServerNow(payload?.serverTime, ctx.facts.workersReadAt, Date.now());
  const hasWorker = workers.length > 0;

  return (
    <div className="min-w-0 space-y-5">
      <StepLead>Connect the machine where agents run commands and hold your workspace — your laptop, an existing server, or a fresh VPS.</StepLead>

      <WorkersList workers={workers} now={now} />

      <AddWorkerPanel
        label={hasWorker ? "Add another worker" : "Add a worker"}
        connectedDetails={(worker, serverNow) => <WorkerFound worker={worker} now={serverNow} />}
      />

      <StepFooter onBack={ctx.back} hint={hasWorker ? undefined : "Agents need a connected worker to run a task."}>
        {hasWorker ? (
          <Button type="button" className={STEP_BUTTON} onClick={() => ctx.next()}>
            Continue
            <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button type="button" variant="ghost" className={STEP_BUTTON} onClick={() => ctx.next()}>
            Set up later
          </Button>
        )}
      </StepFooter>
    </div>
  );
}
