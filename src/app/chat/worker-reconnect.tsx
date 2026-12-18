/**
 * "Connect it again": while a worker or remote is disconnected, its settings
 * (machine-settings-dialog.tsx) show the command that connects it again,
 * `workerReconnectCommand`, the one Settings → Workers copies, to run on its
 * machine as the user it ran as. The steps it needs come first, in the Add
 * dialog's numbered steps: a worker npx started installs the CLIs, since the
 * command starts the installed one, and a machine whose sign-in no longer
 * lets it connect (narrowed, as Disconnect's "only this one" does) signs in
 * again with the paired `auth` command, approved here as in the Add dialog.
 * Whether it does is judged only on the sign-in lists read since the dialog
 * opened: lists cached before the machine registered name no sign-in for it.
 * Once the machine connects while the dialog is open, a line follows it
 * instead of the commands, as the header does: starting, connected again,
 * or not responding, until a machine that stopped shows as disconnected and
 * its commands come back.
 */
import { useEffect, useState, type ReactNode } from "react";
import { OTTI_COMMANDS } from "@ricsam/r5d-api/command-names";
import { servesUse, type MachineUse } from "@ricsam/r5d-api/credential-uses";
import type { client } from "@/api/client";
import { pairingProgress, useDevicePairing } from "@/app/components/PairedSignIn";
import { ConnectStatus } from "@/app/components/connect-machine/ConnectDialog";
import { CommandBlock, CommandStep, CommandSteps, StepNote, type CommandStepState } from "@/app/components/connect-machine/CommandSteps";
import { PairedCommand } from "@/app/components/connect-machine/PairedCommand";
import { MachineSection } from "@/app/components/machine-settings/MachineSettingsFrame";
import type { MachineSignIn } from "@/app/components/machine-settings/machine-sign-in";
import { hostInfoString, runsFromNpx, signInCommand, workerCommandNames, workerReconnectCommand } from "@/app/settings/machines/client-info";
import type { WorkerRowState } from "./worker-row";

type UserWorker = Awaited<ReturnType<typeof client.getUserWorkers>>["payload"]["workers"][number];

const TEXT = "text-xs leading-normal text-muted-foreground [overflow-wrap:anywhere]";

/**
 * The section, for `worker` in `state`; nothing while it is connected, unless
 * it connected since the dialog showed the section. `signIn`: the sign-in it
 * registered with, as the dialog's Access section reads it (`fresh`: its lists
 * were read since the dialog opened).
 */
export function WorkerReconnect({
  worker,
  state,
  use,
  signIn,
}: {
  worker: UserWorker;
  state: WorkerRowState;
  use: MachineUse;
  signIn: { signIn: MachineSignIn | null; loading: boolean; error: string | null; fresh: boolean };
}) {
  const offline = state === "offline";
  // Once shown, the section stays, to say that the machine connected.
  const [wasShown, setWasShown] = useState(offline);
  // Its sign-in no longer lets it connect (or isn't listed): it signs in again first. Judged on lists read since the
  // dialog opened, never on cached ones, which may predate the machine's registration. Once asked for, the step
  // stays, done once the sign-in serves it again.
  const lacksSignIn = signIn.fresh && !signIn.loading && !signIn.error && (!signIn.signIn || !servesUse(signIn.signIn.scopes, use));
  const [askedBefore, setAskedBefore] = useState(false);
  useEffect(() => {
    if (offline) setWasShown(true);
    if (offline && lacksSignIn) setAskedBefore(true);
  }, [offline, lacksSignIn]);
  // Derived as well as remembered, so the first render already shows them.
  const shown = wasShown || offline;
  const askedSignIn = askedBefore || (offline && lacksSignIn);
  const remote = !!worker.remote;
  // A remote signs in for Remote, the least that connects it (its settings raise it); a worker for Full access.
  const pairing = useDevicePairing({ client: "r5d-worker", remote }, { enabled: offline && askedSignIn });
  if (!shown) return null;

  const label = worker.label;
  if (!offline) {
    // A machine that stops answering is not responding for a while before it shows as disconnected.
    const waiting = state === "starting" || state === "stale";
    return (
      <MachineSection label="Connect it again" className="mt-4">
        <ConnectStatus tone={waiting ? "waiting" : "connected"}>
          <b>{label}</b>{" "}
          {state === "starting"
            ? "is starting…"
            : state === "stale"
              ? "is not responding. If it stopped, its command shows here again once it is disconnected."
              : "is connected again."}
        </ConnectStatus>
      </MachineSection>
    );
  }

  const command = workerReconnectCommand(worker);
  const names = workerCommandNames(worker);
  const npx = runsFromNpx(worker);
  const progress = pairingProgress(pairing);
  const signedIn = askedSignIn && (!!progress.approved || !lacksSignIn);
  // Each step in order, done or not; the first one not done is the next thing to do.
  const steps: Array<{ key: string; done: boolean; render: (number: number, state: CommandStepState) => ReactNode }> = [];
  if (npx)
    steps.push({
      key: "install",
      // Running the sign-in needs the installed CLI.
      done: askedSignIn && (progress.arrived || signedIn),
      render: (number, state) => (
        <CommandStep key="install" number={number} state={state} title="Install the CLIs">
          <CommandBlock command={worker.manualCliUpdateCommand} label="install command" />
          <StepNote>It ran from npx: its start below runs the installed {names.worker}.</StepNote>
        </CommandStep>
      ),
    });
  if (askedSignIn)
    steps.push({
      key: "sign-in",
      done: signedIn,
      render: (number, state) => (
        <CommandStep
          key="sign-in"
          number={number}
          state={state}
          title={
            progress.approved ? (
              <>
                Sign in again<span className="font-normal"> · approved for {progress.approved.deviceName}</span>
              </>
            ) : (
              "Sign in again"
            )
          }
        >
          <PairedCommand
            command={signInCommand("worker", { ...OTTI_COMMANDS, ...names }, remote)}
            pairing={pairing}
            label={remote ? "remote sign-in command" : "sign-in command"}
          />
        </CommandStep>
      ),
    });
  const next = steps.findIndex((step) => !step.done);
  const host = hostInfoString(worker.hostInfo, "hostname");
  const where = (
    <>
      in a terminal on {host ? <span className="font-medium text-foreground">{host}</span> : "its machine"}, as the user it ran as
    </>
  );
  return (
    <MachineSection label="Connect it again" className="mt-4">
      {steps.length === 0 ? (
        <div className="min-w-0">
          <p className={TEXT}>Run this {where}, and keep it running while agents use it.</p>
          <CommandBlock command={command} label="reconnect command" />
        </div>
      ) : (
        <div className="min-w-0">
          <p className={TEXT}>
            {askedSignIn && !signedIn ? <>Its sign-in no longer lets it connect. Run these {where}, and approve the sign-in here.</> : <>Run these {where}.</>}
          </p>
          <CommandSteps label={`Commands that connect ${label} again`} className="mt-3">
            {steps.map((step, index) => step.render(index + 1, step.done ? "done" : index === next ? "active" : "upcoming"))}
            <CommandStep number={steps.length + 1} state={next === -1 ? "active" : "upcoming"} title={remote ? "Start the remote" : "Start the worker"}>
              <CommandBlock command={command} label="reconnect command" />
              <StepNote>Keep it running while agents use it.</StepNote>
            </CommandStep>
          </CommandSteps>
        </div>
      )}
    </MachineSection>
  );
}
