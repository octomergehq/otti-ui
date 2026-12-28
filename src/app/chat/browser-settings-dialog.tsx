/**
 * A browser's settings (as the worker menu's machine settings), from the cog
 * on its row in the composer's browser menu and in Settings → Browser: which
 * browser it is, whether it is the account's default, whether its computer is
 * kept awake while agents work, the sign-in it uses and what else uses it, and
 * its danger zone: one action, Shut down or remove while it is connected,
 * Remove once it is offline.
 *
 * Access: lowering the sign-in's access happens here, with what it changes
 * shown first; raising it takes a sign-in on that computer, whose
 * paired `otti-browser auth` command is approved here (offered when the
 * sign-in no longer allows a browser, or none is listed). The danger zone's
 * form (browser-shutdown-dialog.tsx) asks what happens to the browser (shut
 * it down, so it stays listed, or remove it from your lists: chats that chose
 * it follow the default browser again, and removing the default asks which
 * browser becomes the default) and to its sign-in (keep it, take away only
 * Browser access, or sign the whole machine out). It replaced Disconnect and
 * Forget.
 *
 * The parts about the sign-in are the generic machine-settings ones
 * (components/machine-settings/), shared with the worker menu.
 */
import { useEffect, useState } from "react";
import { Chromium, Info, Loader2 } from "lucide-react";
import { chromeUpdate } from "@ricsam/r5d-api/chrome-update";
import { credentialAllows } from "@ricsam/r5d-api/credential-scopes";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { ConnectDialogBody, ConnectDialogContent, ConnectDialogFooter } from "@/app/components/connect-machine/ConnectDialog";
import { DangerZone, MachineSection, MachineSettingsHeader, type MachineTone } from "@/app/components/machine-settings/MachineSettingsFrame";
import { LowerAccessPanel, MachineAccessCard, RaiseAccess } from "@/app/components/machine-settings/MachineAccess";
import { ClientKeepAwakeField } from "@/app/components/KeepAwakeField";
import { useMachineSignIn, type MachineNamer } from "@/app/components/machine-settings/machine-sign-in";
import type { MachineUse } from "@ricsam/r5d-api/credential-uses";
import { ChromeUpdateNote, installCommandNames, shortVersion, signInCommand } from "@/app/settings/machines/client-info";
import { lastSeenText, machineReadNow } from "../../../shared/external-freshness";
import { BrowserShutdownDialog } from "./browser-shutdown-dialog";
import {
  browserDisplayNames,
  browserName,
  browserPolling,
  browserRowState,
  chromeText,
  compareBrowserRows,
  platformText,
  type BrowserRowState,
  type BrowserSummary,
} from "./browser-row";

const TONE: Record<BrowserRowState, MachineTone> = { ready: "ok", starting: "muted", stale: "warn", reconnecting: "warn", update: "error", offline: "muted" };

function BrowserSettingsBody({
  browserId,
  chat,
  from,
  onClose,
}: {
  browserId: string;
  chat: { browserId: string | null; badge: string } | null;
  from: "menu" | "settings";
  onClose: () => void;
}) {
  const browsersQuery = api.getUserBrowsers.useQuery({ queryKey: ["getUserBrowsers"], queryData: {}, ...browserPolling(3000) });
  const payload = browsersQuery.data?.status === 200 ? browsersQuery.data.payload : null;
  const browser = payload?.browsers.find((candidate) => candidate.id === browserId) ?? null;
  // This browser's own view: the command a sign-in on
  // its computer runs, otti-browser, which one installed before the front
  // doors installs first (`switchesToFrontDoor`, `installCommand`).
  const viewQuery = api.getUserBrowser.useQuery({ queryKey: ["getUserBrowser", browserId], queryData: { query: { browserId } } });
  const own = viewQuery.data?.status === 200 && viewQuery.data.payload.id === browserId ? viewQuery.data.payload : null;
  const names = installCommandNames(own);
  const switchInstall = own?.switchesToFrontDoor ? (browser?.identity?.launch?.installer === "npm" ? own.npmInstallCommand : own.installCommand) : null;
  // States as of the list's last read (opened, the dialog shows the cached list until it reads again: see browser-selector.tsx).
  const now = machineReadNow(payload?.serverTime, browsersQuery);
  const displayName = browserDisplayNames(payload?.browsers ?? []);
  const name = browser ? displayName(browser) : null;
  const use: MachineUse | null = browser ? { kind: "browser", label: browser.label, name: name ?? undefined } : null;
  // Other browsers on the same sign-in are named by their host, as the menu names them.
  const nameOf: MachineNamer = (other) => {
    if (other.kind !== "browser") return undefined;
    const match = payload?.browsers.find((candidate) => candidate.label === other.label);
    return match ? displayName(match) : undefined;
  };
  // Read again every few seconds: a sign-in on the computer may change its access while this is open.
  const signIn = useMachineSignIn(use, { refetchInterval: 5000 });
  const [lowering, setLowering] = useState(false);
  const [ending, setEnding] = useState(false);
  const setDefault = api.setDefaultUserBrowser.useMutation();
  // Removing the default asks which browser becomes the default: the others, connected ones first.
  const others = (payload?.browsers ?? []).filter((candidate) => candidate.id !== browserId).sort(compareBrowserRows(now));

  if (!browser || !use || !name) {
    return (
      <>
        <ConnectDialogBody>
          <DialogTitle className="text-[17px] font-semibold">Browser settings</DialogTitle>
          <DialogDescription className="flex items-center gap-2 text-[13px]">
            {payload ? (
              "This browser isn't one of yours any more."
            ) : browsersQuery.error ? (
              "Could not load your browsers."
            ) : (
              <>
                <Loader2 aria-hidden className="size-3.5 animate-spin" />
                Loading its settings…
              </>
            )}
          </DialogDescription>
        </ConnectDialogBody>
        <ConnectDialogFooter status={null}>
          <DialogClose asChild>
            <Button type="button">Done</Button>
          </DialogClose>
        </ConnectDialogFooter>
      </>
    );
  }

  const state = browserRowState(browser, now);
  const seen = lastSeenText(browser.heartbeatAt, now);
  const version = browser.identity?.packageVersion ?? null;
  // The title is the host; the label, which tells browsers on one host apart, leads the line under it.
  const host = browserName(browser);
  const label = browser.label !== host ? browser.label : null;
  const details = [label, platformText(browser.hostInfo), chromeText(browser), version ? shortVersion(version) : null].filter(Boolean).join(" · ");
  const subtitle =
    state === "offline"
      ? [label, "Disconnected", seen].filter(Boolean).join(" · ")
      : state === "reconnecting"
        ? [label, "Reconnecting", seen].filter(Boolean).join(" · ")
        : state === "stale"
          ? [label, "Not responding", seen].filter(Boolean).join(" · ")
          : state === "starting"
            ? [label, "Connected · starting its Chrome…"].filter(Boolean).join(" · ")
            : state === "update"
              ? `Update required · ${details}`
              : details || "Connected";
  const thisChat = !!chat && chat.browserId === browser.id;
  const badge = [browser.default ? "Default" : null, thisChat ? chat.badge : null].filter(Boolean).join(" · ") || "Browser";
  const live = state !== "offline" && state !== "reconnecting";
  const newerChrome = live ? chromeUpdate(browser) : null;
  // The sign-in can't connect a browser any more (it was narrowed), or none is listed (revoked): a sign-in on that computer gives it Browser access again.
  const needsSignIn = !signIn.loading && !signIn.error && (!signIn.signIn || !credentialAllows(signIn.signIn.scopes, "browser"));
  const raise = needsSignIn ? (
    <RaiseAccess title="Give it Browser access again" command={signInCommand("browser", names)} pairingKind={{ client: "r5d-browser" }}>
      {switchInstall ? (
        <>
          This browser runs an earlier install. First install the current one on that computer with{" "}
          <code className="font-mono text-[11.5px]">{switchInstall}</code>. Then run this there (with the same{" "}
          <code className="font-mono text-[11.5px]">--config</code>, if it started with one), approve the sign-in here, and start it again with{" "}
          <code className="font-mono text-[11.5px]">{names.browser} start</code>.
        </>
      ) : (
        <>
          Run this on that computer (with the same <code className="font-mono text-[11.5px]">--config</code>, if it started with one), then approve the sign-in here.
        </>
      )}{" "}
      Settings never add access: a sign-in on the computer itself does.
    </RaiseAccess>
  ) : null;

  const makeDefault = async () => {
    try {
      await setDefault.mutateAsync({ params: { browserId: browser.id }, body: {} });
      toast(`${name} is the default browser`, { description: "New chats, and chats that haven't chosen a browser, use it." });
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not confirm the default browser."), "Refresh to check the default browser before retrying.");
    } finally {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["getUserBrowsers"] }), queryClient.invalidateQueries({ queryKey: ["getUserBrowser"] }), queryClient.invalidateQueries({ queryKey: ["getChatSessionBrowser"] })]);
    }
  };

  return (
    <>
      <ConnectDialogBody className="gap-0">
        <MachineSettingsHeader icon={Chromium} tone={TONE[state]} title={host} badge={badge} subtitle={subtitle} />
        {newerChrome ? (
          <MachineSection label="Chrome update available" className="mt-4">
            <ChromeUpdateNote update={newerChrome} className="text-[12.5px] leading-normal" />
          </MachineSection>
        ) : null}
        <MachineSection label="Default browser" className="mt-4">
          {browser.default ? (
            <p className="text-[12.5px] leading-normal text-muted-foreground">New chats, and chats that haven&apos;t chosen a browser in their composer, use this one.</p>
          ) : (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <p className="min-w-0 flex-1 text-[12.5px] leading-normal text-muted-foreground">
                {live
                  ? "Make it the browser new chats, and chats that haven't chosen one, use."
                  : state === "reconnecting"
                    ? "It is reconnecting: chats that follow the default can't use it until it is back."
                    : "It is disconnected: chats that follow the default can't use it until it is back."}
              </p>
              <Button type="button" variant="outline" size="sm" disabled={setDefault.isPending} onClick={() => void makeDefault()}>
                {setDefault.isPending ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : null}
                Make default
              </Button>
            </div>
          )}
        </MachineSection>
        {browser.keepAwake ? (
          <MachineSection className="mt-4">
            <ClientKeepAwakeField kind="browser" id={browser.id} keepAwake={browser.keepAwake} />
          </MachineSection>
        ) : null}
        <MachineSection label="Access" className="mt-4">
          {lowering && signIn.signIn ? (
            <LowerAccessPanel
              use={use}
              signIn={signIn.signIn}
              nameOf={nameOf}
              onCancel={() => setLowering(false)}
              onDone={() => {
                setLowering(false);
                void signIn.refetch();
              }}
            />
          ) : (
            <MachineAccessCard use={use} signIn={signIn.signIn} loading={signIn.loading} error={signIn.error} onLower={() => setLowering(true)} raise={raise} nameOf={nameOf} />
          )}
        </MachineSection>
        <div className="mt-5">
          {live ? (
            <DangerZone title={`Shut down or remove ${name}`} actionLabel="Shut down or remove…" disabled={signIn.loading} onAction={() => setEnding(true)}>
              Stop it now and keep it on your lists, or remove it from your lists. You choose what happens to its sign-in.
              {browser.shutdown ? (
                <span role="status" className="mt-1 block [overflow-wrap:anywhere]">
                  It was asked to shut down and hasn&apos;t stopped yet.
                </span>
              ) : null}
            </DangerZone>
          ) : (
            <DangerZone title={`Remove ${name}`} actionLabel="Remove…" disabled={signIn.loading} onAction={() => setEnding(true)}>
              Takes it off your lists, and you choose what happens to its sign-in. Chats that chose it use the default browser again
              {browser.default && others.length ? ", and you choose the new default" : ""}. Chats keep the history of what ran there.
            </DangerZone>
          )}
        </div>
      </ConnectDialogBody>
      <ConnectDialogFooter
        status={
          from === "menu" ? (
            <p className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
              <Info aria-hidden className="size-4 shrink-0" />
              The same settings are in Settings → Browser.
            </p>
          ) : null
        }
      >
        <DialogClose asChild>
          <Button type="button">Done</Button>
        </DialogClose>
      </ConnectDialogFooter>
      <BrowserShutdownDialog
        open={ending}
        onOpenChange={setEnding}
        browser={browser}
        live={live}
        use={use}
        name={name}
        signIn={signIn.signIn}
        nameOf={nameOf}
        others={others}
        browserName={displayName}
        // A removed browser has no settings left; one that was shut down stays, disconnected.
        onDone={(action) => {
          if (action === "remove") onClose();
        }}
      />
    </>
  );
}

/**
 * The dialog, open while `browserId` names one of the account's browsers.
 * `chat`: the browser of the chat whose menu opened it, and how its header
 * badge calls that chat ("This chat", or "New chat" in New Chat). `from`:
 * where it opened, the browser menu (whose footer then says Settings →
 * Browser has the same settings) or Settings.
 */
export function BrowserSettingsDialog({
  browserId,
  onOpenChange,
  chat = null,
  from = "menu",
}: {
  browserId: string | null;
  onOpenChange: (open: boolean) => void;
  chat?: { browserId: string | null; badge: string } | null;
  from?: "menu" | "settings";
}) {
  // The last browser shown stays while the dialog closes.
  const [shown, setShown] = useState(browserId);
  useEffect(() => {
    if (browserId) setShown(browserId);
  }, [browserId]);
  return (
    <Dialog open={browserId !== null} onOpenChange={onOpenChange}>
      <ConnectDialogContent className="sm:max-w-[560px]">
        {shown ? <BrowserSettingsBody key={shown} browserId={shown} chat={chat} from={from} onClose={() => onOpenChange(false)} /> : null}
      </ConnectDialogContent>
    </Dialog>
  );
}
