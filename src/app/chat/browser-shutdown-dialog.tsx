/**
 * Shut down or remove a browser, from the danger zone of its settings
 * (browser-settings-dialog.tsx). One form asks what happens:
 *
 * - **To the browser**, while it is connected: shut it down (otti-browser
 *   stops on that computer as Ctrl+C stops it, Chrome left open unless it
 *   started with --close-browser-on-exit, and it stays on your lists,
 *   disconnected, until it starts again) or remove it (it stops too, and leaves every list; chats that chose
 *   it follow the default browser again). One that is offline can only be
 *   removed. A connected browser whose release can't be shut down from here
 *   can't be either: it is updated, or stopped on its computer, first.
 * - **Which browser becomes the default**, when removing the default while
 *   others remain.
 * - **To its sign-in** (SignInChoices.tsx): keep it (chosen first for a
 *   shutdown, and when anything else uses it), take away only Browser access,
 *   or sign the whole computer out.
 *
 * The dialog does it in that order: it asks the server to shut the browser
 * down (`shutdownUserBrowser`) and waits until it stopped (its stop report
 * ends its lease at once), then forgets it for a removal
 * (`forgetUserClient`, kind browser), then changes its sign-in. Its Chrome
 * profile, sign-ins and downloads stay on that computer. Nothing blocks it
 * afterwards: a service that starts it again (launchd, a container's restart
 * policy) brings it back if its sign-in still allows it, which the form says.
 */
import { useEffect, useId, useState } from "react";
import { HardDrive, ListX, Loader2, Power, RotateCcw } from "lucide-react";
import { describeCredentialScopes } from "@ricsam/r5d-api/credential-scopes";
import type { MachineUse } from "@ricsam/r5d-api/credential-uses";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { FormSectionTitle, MachineActionChoice, type MachineAction } from "@/app/components/machine-settings/ChoiceCards";
import { narrowSignIn, refreshMachineLists, revokeSignIn, type MachineNamer, type MachineSignIn } from "@/app/components/machine-settings/machine-sign-in";
import { Consequence, SignInChoices, signInIntro, useSignInChoice } from "@/app/components/machine-settings/SignInChoices";
import type { BrowserSummary } from "./browser-row";

/** How long the dialog waits for a browser to stop once it was asked: it takes the request within seconds. */
const STOP_WAIT_MS = 45_000;

/** Waits until the browser `id` is disconnected (or gone); false when it still runs after `STOP_WAIT_MS`. */
async function stopped(id: string): Promise<boolean> {
  const deadline = Date.now() + STOP_WAIT_MS;
  for (;;) {
    const response = await client.getUserBrowsers({}).catch(() => null);
    const browser = response?.status === 200 ? response.payload.browsers.find((candidate) => candidate.id === id) : undefined;
    if (response?.status === 200 && (!browser || browser.liveness === "disconnected")) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/** Which browser becomes the default when the default is removed: the others, connected ones first. */
function SuccessorChoice({ browsers, value, onChange, nameOf, disabled }: { browsers: BrowserSummary[]; value: string; onChange: (id: string) => void; nameOf: (browser: BrowserSummary) => string; disabled: boolean }) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-foreground">
        Default browser from now on
      </label>
      <select id={id} disabled={disabled} className="h-11 w-full min-w-0 rounded-md border bg-background px-3 text-sm md:h-9" value={value} onChange={(event) => onChange(event.target.value)}>
        {browsers.map((browser) => (
          <option key={browser.id} value={browser.id}>
            {nameOf(browser)}
            {browser.liveness === "disconnected" ? " (disconnected)" : ""}
          </option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground">New chats, and chats that haven&apos;t chosen a browser, use it.</p>
    </div>
  );
}

/**
 * The dialog, open while `open`. `browser`: the browser, `live` whether it is
 * connected (as its settings judge it), `use` and `name` what texts call it;
 * `signIn` its sign-in (null when none is listed). `others`: the account's
 * other browsers, connected ones first, from which a removed default's
 * successor is chosen, named as `browserName` says. `onDone` runs once it
 * finished, with what it did.
 */
export function BrowserShutdownDialog({
  open,
  onOpenChange,
  browser,
  live,
  use,
  name,
  signIn,
  nameOf,
  others,
  browserName,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  browser: BrowserSummary;
  live: boolean;
  use: MachineUse;
  name: string;
  signIn: MachineSignIn | null;
  nameOf: MachineNamer;
  others: BrowserSummary[];
  browserName: (browser: BrowserSummary) => string;
  onDone: (action: MachineAction) => void;
}) {
  const supported = browser.shutdownSupported === true;
  const [chosenAction, setAction] = useState<MachineAction>("shutdown");
  // One that is offline has nothing to shut down.
  const action: MachineAction = live ? chosenAction : "remove";
  const shutdown = action === "shutdown";
  const choice = useSignInChoice({ use, signIn, keep: true, active: open, preferKeep: shutdown });
  const [successorId, setSuccessorId] = useState<string | null>(null);
  const successor = others.find((candidate) => candidate.id === successorId)?.id ?? others[0]?.id ?? null;
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Each opening starts from the choices that fit.
  useEffect(() => {
    if (!open) return;
    setAction("shutdown");
    setSuccessorId(null);
    setError(null);
  }, [open]);
  // Connected, it is shut down first: a release that can't be has neither choice here.
  const possible = !live || supported;
  const choosingSuccessor = !shutdown && browser.default && !!successor;
  const way = signIn && choice.choosing ? choice.way : "keep";
  const plan = way === "keep" ? null : choice.plan;

  const confirm = async () => {
    if (busy || !possible) return;
    setBusy(true);
    setError(null);
    try {
      if (live) {
        setStep(`Asking ${name} to shut down…`);
        await client.shutdownUserBrowser({ params: { browserId: browser.id }, body: {} });
        setStep(`Waiting for ${name} to stop…`);
        if (!(await stopped(browser.id)))
          throw new Error(
            `${name} hasn't stopped yet, so nothing else changed. It may not be responding: try again once it is, or stop it on that computer${shutdown ? "" : " and remove it once it is offline"}.`,
          );
      }
      if (!shutdown) {
        setStep(`Taking ${name} off your lists…`);
        await client.forgetUserClient({ params: { kind: "browser", id: browser.id }, body: choosingSuccessor && successor ? { defaultBrowserId: successor } : {} });
      }
      if (signIn && plan) {
        setStep(plan.action === "narrow" ? "Taking away its access…" : "Revoking its sign-in…");
        if (plan.action === "narrow") await narrowSignIn(signIn, plan.keeps);
        else await revokeSignIn(signIn);
      }
      toast(shutdown ? `Shut down ${name}` : `Removed ${name}`, {
        description: !signIn
          ? undefined
          : !plan
            ? `Its sign-in “${signIn.name}” is unchanged.`
            : plan.action === "narrow"
              ? `${signIn.name} keeps ${describeCredentialScopes(plan.keeps)}.`
              : `Revoked the sign-in “${signIn.name}”.`,
      });
      refreshMachineLists();
      // Chats that used a removed browser follow the default now.
      void queryClient.invalidateQueries({ queryKey: ["getChatSessionBrowser"] });
      onOpenChange(false);
      onDone(action);
    } catch (cause) {
      refreshMachineLists();
      setError(apiErrorMessage(cause, shutdown ? `Could not shut down ${name}.` : `Could not remove ${name}.`));
    } finally {
      setBusy(false);
      setStep(null);
    }
  };

  const keptAndRestarted = shutdown && way === "keep";
  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      {/* One column no wider than the panel: a long name wraps instead of widening it; a panel taller than the screen scrolls. */}
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-[500px]">
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="text-[16.5px] [overflow-wrap:anywhere]">{live ? `Shut down or remove ${name}?` : `Remove ${name}?`}</AlertDialogTitle>
          <AlertDialogDescription className="text-[13px] [overflow-wrap:anywhere]">
            {!live
              ? "It is offline: removing it takes it off your lists."
              : supported
                ? "It is connected. Choose what happens to it and to its sign-in."
                : "It runs a release that can't be shut down from here. Update it, or stop it on that computer and remove it once it is offline. Access above can also take its access away."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {live ? (
          <MachineActionChoice
            name={name}
            value={action}
            onChange={setAction}
            disabled={busy || !supported}
            shutdown={{
              body: "The browser client stops on that computer, as Ctrl+C stops it: Chrome stays open, unless the client started with --close-browser-on-exit (as the browser container does). It stays on your lists, and chats that use it fail their browser actions until it starts again or they switch browsers.",
            }}
            remove={{
              body: `It stops and leaves your lists. Chats that chose it use the default browser again${browser.default && others.length ? ", and you choose the new default" : ""}; they keep the history of what ran there.`,
            }}
          />
        ) : (
          <ul className="flex flex-col gap-1.5">
            <Consequence icon={ListX}>
              It leaves your lists. Chats that chose it use the default browser again{browser.default && others.length ? ", and you choose the new default" : ""}; they keep the
              history of what ran there.
            </Consequence>
          </ul>
        )}

        {possible && choosingSuccessor && successor ? <SuccessorChoice browsers={others} value={successor} onChange={setSuccessorId} nameOf={browserName} disabled={busy} /> : null}

        {possible ? (
          <>
            <ul className="flex flex-col gap-1.5">
              {live ? <Consequence icon={Power}>Its browser actions in progress finish first; it takes no new ones.</Consequence> : null}
              <Consequence icon={HardDrive}>Its Chrome profile stays on that computer, with its sign-ins and downloads.</Consequence>
            </ul>

            <div className="flex min-w-0 flex-col gap-2">
              <FormSectionTitle>Its sign-in</FormSectionTitle>
              {signIn ? (
                <SignInChoices
                  use={use}
                  signIn={signIn}
                  choice={choice}
                  nameOf={nameOf}
                  gerund={shutdown ? "Shutting it down" : "Removing it"}
                  leaving="can't reconnect."
                  keepNote={
                    shutdown ? (
                      <>
                        <b>{name}</b> connects again when it starts on that computer.
                      </>
                    ) : (
                      <>
                        <b>{name}</b> comes back if it starts again with that sign-in.
                      </>
                    )
                  }
                  lead={signInIntro(signIn)}
                  disabled={busy}
                />
              ) : (
                <p className="text-[13px] text-muted-foreground">Its sign-in isn&apos;t listed: it may have been revoked already. Settings → CLI &amp; API lists your sign-ins.</p>
              )}
            </div>

            <ul className="flex flex-col gap-1.5">
              <Consequence icon={RotateCcw}>
                {keptAndRestarted
                  ? "If a service keeps it running on that computer (launchd, a container's restart policy), it starts again there and connects: stop that service too."
                  : way === "keep"
                    ? "If a service starts it on that computer (launchd, a container's restart policy), remove that too: otherwise it connects again and is back on your lists."
                    : "If a service starts it on that computer (launchd, a container's restart policy), remove that too: otherwise it keeps trying to connect and is refused."}
              </Consequence>
            </ul>
          </>
        ) : null}

        {step ? (
          <p role="status" className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            {step}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{possible ? "Cancel" : "Close"}</AlertDialogCancel>
          {possible ? (
            <Button
              type="button"
              variant="destructive"
              // A long name wraps inside the button rather than pushing it out of the panel.
              className="h-auto min-h-9 min-w-0 shrink whitespace-normal text-center [overflow-wrap:anywhere]"
              disabled={busy}
              onClick={() => void confirm()}
            >
              {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
              {shutdown ? "Shut down" : "Remove"} {name}
              {signIn && choice.choosing && way === "whole" && choice.shared ? " and sign the machine out" : ""}
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
