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
 *
 * Inside the desktop app the step is this computer first, which the app
 * connects with one button (desktop/ComputerHere.tsx); that flow is one step
 * further away, for a server or another computer. In an app whose own can't
 * hold projects (for Windows until 0.1.17), the step says what can, and leads
 * with that flow.
 */
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddWorkerPanel } from "@/app/components/AddWorker";
import { machineReadNow } from "../../../../shared/external-freshness";
import { ComputerHere, computerState } from "../desktop/ComputerHere";
import { NO_NEED_TO_WAIT, OtherWays } from "../desktop/parts";
import { browserComing } from "../desktop/BrowserHere";
import type { SetupHere } from "../desktop/setup-here";
import { WindowsComputers } from "../desktop/Windows";
import { workspaceWorkers } from "../onboarding-state";
import { STEP_BUTTON, StepFooter, StepLead } from "../onboarding-ui";
import type { StepContext } from "../step-context";
import { WorkerFound, WorkersList } from "./host/workers";

export function HostStep({ ctx }: { ctx: StepContext }) {
  const payload = ctx.facts.workers;
  const workers = workspaceWorkers(payload);
  const now = machineReadNow(payload?.serverTime, ctx.facts.workersRead);
  const hasWorker = workers.length > 0;
  const { here } = ctx;
  if (here?.keepsProjects) return <ThisComputerStep ctx={ctx} here={here} />;

  return (
    <div className="min-w-0 space-y-5">
      {here ? (
        <WindowsComputers />
      ) : (
        <StepLead>Connect the computer your agents work on: your own, or a server.</StepLead>
      )}

      <WorkersList workers={workers} now={now} {...(here ? { heading: "Your computers" } : {})} />

      <AddWorkerPanel
        label={hasWorker ? "Add another worker" : "Add a worker"}
        connectedDetails={(worker, serverNow) => <WorkerFound worker={worker} now={serverNow} />}
      />

      <StepFooter onBack={ctx.back} hint={hasWorker || here ? undefined : "Agents need a connected worker to run a task."}>
        <Onward ctx={ctx} onward={hasWorker} />
      </StepFooter>
    </div>
  );
}

/** Continue once the step has what it is for, or is on its way to it without anything more from the person; else Set up
 * later. Continue leads past the browser's step while this computer's browser needs nothing there. */
function Onward({ ctx, onward }: { ctx: StepContext; onward: boolean }) {
  return onward ? (
    <Button type="button" className={STEP_BUTTON} onClick={() => (ctx.here && browserComing(ctx.here) ? ctx.go("project") : ctx.next())}>
      Continue
      <ArrowRight aria-hidden />
    </Button>
  ) : (
    <Button type="button" variant="ghost" className={STEP_BUTTON} onClick={() => ctx.next()}>
      Set up later
    </Button>
  );
}

function ThisComputerStep({ ctx, here }: { ctx: StepContext; here: SetupHere }) {
  const [others, setOthers] = useState(false);
  const computer = computerState(here, ctx.facts);
  const own = here.worker.status?.label;
  const elsewhere = workspaceWorkers(ctx.facts.workers).filter((worker) => worker.label !== own);
  const now = machineReadNow(ctx.facts.workers?.serverTime, ctx.facts.workersRead);
  const ready = elsewhere.length > 0 || (computer.connected && computer.git !== "missing");
  const onItsWay = computer.underWay && computer.git !== "missing" && here.worker.phase !== "asking";
  return (
    <div className="min-w-0 space-y-5">
      <StepLead>They run their commands on this computer and keep your projects on it.</StepLead>
      <ComputerHere here={here} facts={ctx.facts} />
      <WorkersList workers={elsewhere} now={now} heading="Your other computers" />
      <OtherWays summary="Use a server or another computer" open={others} onOpenChange={setOthers}>
        <AddWorkerPanel connectedDetails={(worker, serverNow) => <WorkerFound worker={worker} now={serverNow} />} />
      </OtherWays>
      <StepFooter onBack={ctx.back} hint={onItsWay && !ready ? NO_NEED_TO_WAIT : undefined}>
        <Onward ctx={ctx} onward={ready || onItsWay} />
      </StepFooter>
    </div>
  );
}
