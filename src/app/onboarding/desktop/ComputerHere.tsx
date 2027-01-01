/**
 * This computer as where agents work, in the setup inside the desktop app: one button installs and starts its worker,
 * which the app runs, and the step says how far it is until the computer is connected. Then it says what it is called
 * in chats, and what is wrong with its Git, if anything: a worker runs the system's own, and only reports which one it
 * found once it runs.
 */
import { useEffect, useRef } from "react";
import { Link } from "@richie-router/react";
import { Monitor } from "lucide-react";
import { WORKER_MINIMUM_GIT, WORKER_MINIMUM_GIT_TEXT } from "@ricsam/r5d-api/worker-state";
import { queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import type { DesktopPlatform } from "@/app/desktop/bridge";
import { FirstPlaceSelect } from "@/app/desktop/client-place";
import { WorkerFolderLine } from "@/app/desktop/worker-folder";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { CopyCommand } from "@/app/settings/settings-ui";
import { machineReadNow, observedLiveness } from "../../../../shared/external-freshness";
import type { AccountWorker, OnboardingFacts } from "../onboarding-state";
import { Callout, NameCode, STEP_BUTTON } from "../onboarding-ui";
import { gitMissing } from "./client-log";
import { StartTasks, Trouble, TryAgain, useFollowed } from "./parts";
import type { SetupHere } from "./setup-here";

export type ComputerState = {
  /** This computer's own worker as the server lists it, and whether it is connected now. */
  worker: AccountWorker | null;
  connected: boolean;
  /** Started here and on its way. */
  underWay: boolean;
  git: "missing" | "old" | null;
};

export function computerState(here: SetupHere, facts: OnboardingFacts): ComputerState {
  const { phase, status, run, problem } = here.worker;
  const label = status?.label ?? null;
  const worker = label ? (facts.workers?.workers.find((candidate) => candidate.label === label) ?? null) : null;
  const now = machineReadNow(facts.workers?.serverTime, facts.workersRead);
  const connected = phase === "running" && !!worker && observedLiveness(worker, now) === "connected";
  const tools = worker?.identity?.tools;
  return {
    worker,
    connected,
    underWay: phase === "asking" || phase === "installing" || phase === "starting" || (phase === "running" && !connected),
    git: gitMissing(problem) || (phase !== "off" && gitMissing(run)) || (connected && tools && tools.git === null) ? "missing" : connected && isOldGit(tools?.git) ? "old" : null,
  };
}

/** Whether agents can work on this computer, or will be able to without anything more from the person. */
export const computerComing = (here: SetupHere, computer: ComputerState): boolean =>
  here.keepsProjects && computer.git !== "missing" && (computer.connected || (computer.underWay && here.worker.phase !== "asking"));

function isOldGit(version: string | null | undefined): boolean {
  const [major, minor] = (version ?? "").split(".").map(Number);
  if (major === undefined || minor === undefined || Number.isNaN(major) || Number.isNaN(minor)) return false;
  return major < WORKER_MINIMUM_GIT.major || (major === WORKER_MINIMUM_GIT.major && minor < WORKER_MINIMUM_GIT.minor);
}

/** Reads the account's machines again as soon as the app says one runs, rather than at the next poll. */
function useListedOnceRunning(phase: string, queryKey: string) {
  const before = useRef(phase);
  useEffect(() => {
    if (phase === "running" && before.current !== "running") void queryClient.invalidateQueries({ queryKey: [queryKey] });
    before.current = phase;
  }, [phase, queryKey]);
}

export function ComputerHere({ here, facts }: { here: SetupHere; facts: OnboardingFacts }) {
  const { phase, status, problem, start, restart } = here.worker;
  const computer = computerState(here, facts);
  const followed = useFollowed(phase);
  const tasks = { label: "Connecting this computer", asks: here.asks, phase, takes: "a minute or two", last: "Connect" };
  useListedOnceRunning(phase, "getUserWorkers");

  if (computer.git === "missing") return <GitMissing platform={here.platform} again={phase === "running" ? restart : start} />;
  if (computer.connected && computer.worker) {
    const name = (
      <>
        Its name in your chats is <NameCode>{computer.worker.label}</NameCode>
      </>
    );
    return (
      <div className="min-w-0 space-y-3">
        {followed ? (
          <StartTasks {...tasks} done={<>Connected. {name}</>} />
        ) : (
          <Callout tone="ok" role="status" title="This computer is connected">
            <p>{name}</p>
          </Callout>
        )}
        {computer.git === "old" ? <GitOld platform={here.platform} version={computer.worker.identity?.tools?.git ?? ""} again={restart} /> : null}
      </div>
    );
  }
  if (computer.underWay) return <StartTasks {...tasks} />;
  if (!here.fullAccess)
    return (
      <Trouble
        title="The app isn't allowed to run agents on this computer"
        actions={
          <Button asChild variant="outline" size="sm" className={STEP_BUTTON}>
            <Link to={APP_ROUTE_PATHS.settingsThisComputer} hash="sign-in">
              Allow it
            </Link>
          </Button>
        }
      >
        <p>You approved its sign-in with less than Full access.</p>
      </Trouble>
    );
  if (phase === "failed")
    return (
      <Trouble title="This computer didn't connect" actions={<TryAgain onClick={start} />}>
        <p className="select-text break-words">{problem}</p>
        <FirstPlaceSelect className="mt-2" />
        <WorkerFolderLine status={status} className="mt-1" />
      </Trouble>
    );
  return (
    <div className="space-y-2">
      <Button type="button" size="lg" disabled={phase !== "off"} className={STEP_BUTTON} onClick={start}>
        <Monitor aria-hidden />
        Use this computer
      </Button>
      <FirstPlaceSelect />
      <WorkerFolderLine status={status} />
    </div>
  );
}

function GitMissing({ platform, again }: { platform: DesktopPlatform; again: () => void }) {
  return (
    <Trouble title="Git is missing on this computer" actions={<TryAgain onClick={again} />}>
      {platform === "darwin" ? (
        <p>macOS asks to install the command line developer tools, which bring Git. Choose Install there, wait until it's done, then try again.</p>
      ) : platform === "win32" ? (
        <p>Agents keep your projects with it. The app downloads it when you try again.</p>
      ) : (
        <>
          <p>Agents keep your projects with it. Install it, then try again. On Ubuntu and Debian:</p>
          <CopyCommand command="sudo apt install git" label="command" />
        </>
      )}
    </Trouble>
  );
}

function GitOld({ platform, version, again }: { platform: DesktopPlatform; version: string; again: () => void }) {
  return (
    <Callout tone="info" title={`Git ${version} on this computer is old`} actions={<TryAgain onClick={again}>Check again</TryAgain>}>
      <p>
        Files over 128 MB stay on this computer until you update to Git {WORKER_MINIMUM_GIT_TEXT} or newer
        {platform === "darwin" ? ": in System Settings, open General, then Software Update, and update the Command Line Tools." : "."}
      </p>
    </Callout>
  );
}
