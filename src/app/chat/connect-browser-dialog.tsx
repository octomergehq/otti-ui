/**
 * "Connect a browser", opened from the browser menu's footer and its empty
 * state: the commands that connect a browser on the computer whose Chrome
 * agents should use, one step at a time, and the browser once it connects.
 *
 * 1. Install otti-browser: the pinned install `GET /user/browser` names for
 *    a new browser (`connect`), whatever the account's browsers run.
 * 2. Sign in on this computer: `auth` paired with this dialog, as
 *    Settings → Browser pairs it; the sign-in it starts appears here,
 *    approved by picking the code the terminal shows (PairedSignIn.tsx).
 * 3. Start it: it opens its own Chrome profile.
 *
 * Step 1 counts as done once a sign-in of the command arrives (running it
 * needs the installed CLI), step 2 once it is approved, and both once a
 * browser registers (whichever sign-in it used). The dialog follows the first
 * browser that registers a new instance after the round began (a new browser,
 * or one that was disconnected then): the client registers before it opens
 * Chrome and reports Chrome's version once Chrome is up, so the browser counts
 * as connected only then. A start that dies before Chrome opens says so under
 * step 3. Once connected, the dialog says so, shows the browser as the menu
 * will, and offers to use it in the chat whose menu opened it; should it stop
 * answering or disconnect after that, the dialog says that instead of still
 * announcing it.
 *
 * A browser on a Linux server runs in Docker, whose commands are the manual's:
 * the dialog links them.
 *
 * Built from the generic connect-machine pieces the worker menu's "Add a
 * worker or remote" shares; everything about browsers is here.
 */
import { useEffect, useState } from "react";
import { Chromium, Server } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { pairingProgress, useDevicePairing } from "@/app/components/PairedSignIn";
import { ConnectDialogBody, ConnectDialogContent, ConnectDialogFooter, ConnectDialogHeader, ConnectedCard, ConnectedPreview, ConnectStatus } from "@/app/components/connect-machine/ConnectDialog";
import { CommandBlock, CommandStep, CommandSteps, DoneSteps, StepNote, StepWaiting } from "@/app/components/connect-machine/CommandSteps";
import { ChipRow, LinkChip, RequirementChips } from "@/app/components/connect-machine/Chips";
import { PairedCommand } from "@/app/components/connect-machine/PairedCommand";
import { hostInfoString, installCommandNames, shortVersion, signInCommand } from "@/app/settings/machines/client-info";
import { userDocsUrl } from "@/app/user-docs";
import { machineReadNow, observedLiveness } from "../../../shared/external-freshness";
import { BROWSER_REQUIREMENTS } from "../../../shared/client-requirements";
import { BrowserRow, browserDisplayNames, browserPolling, browserRowState, chromeText, platformText, sharedHostLabel, type BrowserSummary } from "./browser-row";

/** A browser's connection, to tell a new one from the one there was: its running instance while connected. */
const connectionKey = (browser: BrowserSummary, now: number) => (observedLiveness(browser, now) === "disconnected" ? "" : browser.instanceId);

/**
 * One round of the dialog, from the commands to the connected browser; "Add
 * another" starts the next round.
 */
function ConnectBrowserFlow({
  onAddAnother,
  onUse,
  useLabel,
  currentBrowserId,
}: {
  onAddAnother: () => void;
  onUse?: (browser: BrowserSummary) => void;
  useLabel: string;
  currentBrowserId: string | null;
}) {
  // A new browser's commands (`connect`): this environment's first install, whatever the account's browsers run.
  const viewQuery = api.getUserBrowser.useQuery({ queryKey: ["getUserBrowser", null], queryData: { query: {} } });
  const commands = viewQuery.data?.status === 200 ? (viewQuery.data.payload.connect ?? null) : null;
  const browsersQuery = api.getUserBrowsers.useQuery({ queryKey: ["getUserBrowsers"], queryData: {}, ...browserPolling(3000) });
  const payload = browsersQuery.data?.status === 200 ? browsersQuery.data.payload : null;
  // States as of the list's last read: opened, the dialog shows the cached list until it reads again (see browser-selector.tsx).
  const now = machineReadNow(payload?.serverTime, browsersQuery);
  // The commands this environment's install gives the computer.
  const names = installCommandNames(commands);

  // The browsers there were as the round began, each with its connection then: from a list read since
  // (a cached one could predate a browser's restart, which would then look like this round's connection).
  const [roundStartedAt] = useState(() => Date.now());
  const [before, setBefore] = useState<ReadonlyMap<string, string> | null>(null);
  useEffect(() => {
    if (payload && !before && browsersQuery.dataUpdatedAt >= roundStartedAt) setBefore(new Map(payload.browsers.map((browser) => [browser.id, connectionKey(browser, now)])));
  }, [payload, before, now, browsersQuery.dataUpdatedAt, roundStartedAt]);

  // The browser this round connects: one that registered a new instance since the round began. It is
  // connected once its Chrome is up (the client reports Chrome's version then, after registering), so a
  // start that fails to open Chrome is never announced as connected.
  const fresh =
    before && payload
      ? payload.browsers.filter((browser) => {
          const key = connectionKey(browser, now);
          return key !== "" && before.get(browser.id) !== key;
        })
      : [];
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  const arrived = arrivedId ? (payload?.browsers.find((browser) => browser.id === arrivedId) ?? null) : null;
  const arrivedState = arrived ? browserRowState(arrived, now) : null;
  const [readyOnce, setReadyOnce] = useState(false);
  // Follow the first browser that connects, or another one when it stopped before its Chrome started.
  const nextId = !readyOnce && (!arrived || arrivedState === "offline") ? (fresh.find((browser) => browser.id !== arrivedId)?.id ?? null) : null;
  useEffect(() => {
    if (nextId) setArrivedId(nextId);
  }, [nextId]);
  useEffect(() => {
    if (arrivedState === "ready" || arrivedState === "update") setReadyOnce(true);
  }, [arrivedState]);
  // Its host name, with its label when another browser runs on the same host.
  const name = arrived ? browserDisplayNames(payload?.browsers ?? [])(arrived) : null;

  const pairing = useDevicePairing({ client: "r5d-browser" }, { enabled: !readyOnce });
  const progress = pairingProgress(pairing);
  // A browser that registered is installed and signed in, whichever sign-in it used.
  const installed = progress.arrived || !!progress.approved || !!arrived;
  const signedIn = !!progress.approved || !!arrived;

  if (arrived && readyOnce && name) {
    const hostname = hostInfoString(arrived.hostInfo, "hostname");
    const version = arrived.identity?.packageVersion ?? hostInfoString(arrived.hostInfo, "version");
    const summary = [platformText(arrived.hostInfo), chromeText(arrived)].filter(Boolean).join(" · ");
    // It may stop again after it connected: say so rather than keep announcing it.
    const away = arrivedState === "stale" || arrivedState === "reconnecting" || arrivedState === "offline";
    // Where the menu was opened: a chat (or New Chat) that doesn't use this browser yet gets Use, while it can work.
    const usable = !!onUse && arrived.id !== currentBrowserId && (arrivedState === "ready" || arrivedState === "stale");
    const preview = (
      <ConnectedPreview>
        <BrowserRow browser={arrived} label={sharedHostLabel(payload?.browsers ?? [])(arrived)} now={now} />
      </ConnectedPreview>
    );
    return (
      <>
        <ConnectDialogBody>
          <ConnectDialogHeader
            icon={Chromium}
            title="Connect a browser"
            description={
              arrivedState === "offline"
                ? "The browser connected, then disconnected. Start it again on that computer; its output there says why it stopped."
                : arrivedState === "stale" || arrivedState === "reconnecting"
                  ? "The browser connected, then stopped answering. If it doesn't come back, check the start command's output on that computer."
                  : "Done: the browser is connected and ready for agents."
            }
          />
          <DoneSteps
            label="Steps done"
            items={[
              { key: "installed", title: "Installed", detail: version ? shortVersion(version) : undefined },
              { key: "signed-in", title: "Signed in", detail: [hostname ? `on ${hostname}` : null, "Browser access"].filter(Boolean).join(" · ") },
              { key: "started", title: "Started", detail: `as ${arrived.label}` },
            ]}
          />
          {away ? (
            <section className="flex min-w-0 flex-col gap-3 rounded-[10px] border p-3.5">
              {preview}
              {arrivedState === "offline" ? <CommandBlock command={commands?.startCommand ?? null} label="start command" placeholder="Loading the start command…" loading={!commands} className="mt-0" /> : null}
            </section>
          ) : (
            <ConnectedCard title={<>{name} is connected</>} subtitle={summary || undefined}>
              {preview}
              <p className="text-xs leading-normal text-muted-foreground">
                Its Chrome window is open on that computer: sign in there to the sites agents should use.
                {arrived.default ? " It is your default browser: new chats, and chats that haven't chosen one, use it." : ""}
              </p>
            </ConnectedCard>
          )}
        </ConnectDialogBody>
        <ConnectDialogFooter
          status={
            away || arrivedState === "starting" ? (
              <ConnectStatus tone="waiting">
                <b>{name}</b>{" "}
                {arrivedState === "offline"
                  ? "disconnected"
                  : arrivedState === "reconnecting"
                    ? "is reconnecting"
                    : arrivedState === "stale"
                      ? "is not responding"
                      : "is starting its Chrome…"}
              </ConnectStatus>
            ) : (
              <ConnectStatus tone="connected">
                <b>{name}</b> is connected{arrived.id === currentBrowserId ? "; this chat uses it" : ""}
              </ConnectStatus>
            )
          }
        >
          <Button type="button" variant="outline" onClick={onAddAnother}>
            Add another
          </Button>
          {usable ? (
            <Button type="button" onClick={() => onUse(arrived)}>
              {useLabel}
            </Button>
          ) : (
            <DialogClose asChild>
              <Button type="button">Done</Button>
            </DialogClose>
          )}
        </ConnectDialogFooter>
      </>
    );
  }

  const step = !installed ? 1 : !signedIn ? 2 : 3;
  const state = (number: number) => (number < step ? "done" : number === step ? "active" : "upcoming") as "done" | "active" | "upcoming";
  // Registered, but its Chrome isn't up: starting, or it stopped before Chrome opened.
  const failedStart = !!arrived && (arrivedState === "stale" || arrivedState === "offline");
  return (
    <>
      <ConnectDialogBody>
        <ConnectDialogHeader
          icon={Chromium}
          title="Connect a browser"
          description="Agents get a Chrome profile of their own on your computer, in its own windows: they click and type there without moving your pointer. Run these commands on that computer."
        />
        <RequirementChips items={BROWSER_REQUIREMENTS} />
        <CommandSteps label="Commands to run on the computer">
          <CommandStep number={1} state={state(1)} title="Install">
            <CommandBlock command={commands?.installCommand ?? null} label="install command" placeholder="Loading this environment's version…" loading={!commands} />
          </CommandStep>
          <CommandStep
            number={2}
            state={state(2)}
            title={
              progress.approved ? (
                <>
                  Sign in on this computer<span className="font-normal"> · approved for {progress.approved.deviceName}</span>
                </>
              ) : (
                "Sign in on this computer"
              )
            }
          >
            <PairedCommand command={signInCommand("browser", names)} pairing={pairing} />
            <StepNote>
              If this computer is signed in already, this adds Browser access to that sign-in.
            </StepNote>
          </CommandStep>
          <CommandStep number={3} state={state(3)} title="Start it">
            <CommandBlock command={commands?.startCommand ?? null} label="start command" placeholder="Loading the start command…" loading={!commands} />
            <StepNote>It opens its own Chrome window: sign in there to the sites agents should use. Keep it running; it updates itself.</StepNote>
            {arrived && arrivedState === "starting" ? (
              <StepWaiting>
                <b className="font-medium text-foreground">{name}</b> connected; waiting for its Chrome to open…
              </StepWaiting>
            ) : null}
            {failedStart ? (
              <p role="alert" className="mt-2 text-xs leading-normal text-destructive">
                {name} connected, but its Chrome didn&apos;t open. The start command&apos;s output on that computer says why; once that&apos;s fixed, run it again.
              </p>
            ) : null}
          </CommandStep>
        </CommandSteps>
        <ChipRow lead="Or">
          <LinkChip href={userDocsUrl("get-started/browser-container")} icon={Server} external>
            Run it on a Linux server
          </LinkChip>
        </ChipRow>
      </ConnectDialogBody>
      <ConnectDialogFooter
        status={
          <ConnectStatus tone="waiting">
            {pairing.pending ? (
              "Waiting for you to approve the sign-in"
            ) : arrived && arrivedState === "starting" ? (
              <>
                Waiting for <b>{name}</b>&apos;s Chrome to open…
              </>
            ) : failedStart ? (
              <>
                <b>{name}</b> stopped before its Chrome opened
              </>
            ) : (
              "Waiting for a browser to connect…"
            )}
          </ConnectStatus>
        }
      >
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Close
          </Button>
        </DialogClose>
      </ConnectDialogFooter>
    </>
  );
}

/**
 * The dialog. `onUse` makes the connected browser the one the chat that
 * opened it uses (`useLabel`, "Use in this chat"); without it, the dialog
 * ends with Done. `currentBrowserId`: the browser that chat uses already,
 * which needs no Use.
 */
export function ConnectBrowserDialog({
  open,
  onOpenChange,
  onUse,
  useLabel = "Use in this chat",
  currentBrowserId = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUse?: (browser: BrowserSummary) => void | Promise<void>;
  useLabel?: string;
  currentBrowserId?: string | null;
}) {
  const [round, setRound] = useState(0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectDialogContent>
        <ConnectBrowserFlow
          key={round}
          onAddAnother={() => setRound((current) => current + 1)}
          onUse={
            onUse
              ? (browser) => {
                  void onUse(browser);
                  onOpenChange(false);
                }
              : undefined
          }
          useLabel={useLabel}
          currentBrowserId={currentBrowserId}
        />
      </ConnectDialogContent>
    </Dialog>
  );
}
