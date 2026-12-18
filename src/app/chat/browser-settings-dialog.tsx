/**
 * A browser's settings (as the worker menu's machine settings), from the cog
 * on its row in the composer's browser menu and in Settings → Browser: which
 * browser it is, whether it is the account's default, the sign-in it uses and
 * what else uses it, and Disconnect, or Forget once it is offline.
 *
 * Access: lowering the sign-in's access happens here, with what it changes
 * shown first; raising it takes a sign-in on that computer, whose
 * paired `otti-browser auth` command is approved here (offered when the
 * sign-in no longer allows a browser, or none is listed). Disconnect signs the
 * browser out, or takes away only Browser access when otti or a worker on
 * that machine shares the sign-in. Forget also takes an offline browser off
 * your lists (`forgetUserClient`, kind browser): chats that chose it follow
 * the default browser again, and forgetting the default asks which browser
 * becomes the default.
 *
 * The parts about the sign-in are the generic machine-settings ones
 * (components/machine-settings/), shared with the worker menu.
 */
import { useEffect, useId, useState } from "react";
import { Chromium, Info, Loader2 } from "lucide-react";
import { credentialAllows } from "@ricsam/r5d-api/credential-scopes";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { ConnectDialogBody, ConnectDialogContent, ConnectDialogFooter } from "@/app/components/connect-machine/ConnectDialog";
import { DangerZone, MachineSection, MachineSettingsHeader, type MachineTone } from "@/app/components/machine-settings/MachineSettingsFrame";
import { LowerAccessPanel, MachineAccessCard, RaiseAccess } from "@/app/components/machine-settings/MachineAccess";
import { MachineSignOutDialog, type SignOutAction } from "@/app/components/machine-settings/MachineSignOutDialog";
import { canKeepSignIn } from "@/app/components/machine-settings/SignInChoices";
import { useMachineSignIn, type MachineNamer } from "@/app/components/machine-settings/machine-sign-in";
import type { MachineUse } from "@ricsam/r5d-api/credential-uses";
import { installCommandNames, shortVersion, signInCommand } from "@/app/settings/machines/client-info";
import { lastSeenText } from "../../../shared/external-freshness";
import {
  browserDisplayNames,
  browserName,
  browserPolling,
  browserQueryNow,
  browserRowState,
  chromeText,
  compareBrowserRows,
  platformText,
  type BrowserRowState,
  type BrowserSummary,
} from "./browser-row";

const TONE: Record<BrowserRowState, MachineTone> = { ready: "ok", starting: "muted", stale: "warn", reconnecting: "warn", update: "error", offline: "muted" };

/** Which browser becomes the default when the default is forgotten: the others, connected ones first. */
function SuccessorChoice({ browsers, value, onChange, nameOf }: { browsers: BrowserSummary[]; value: string; onChange: (id: string) => void; nameOf: (browser: BrowserSummary) => string }) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="text-[12.5px] font-semibold text-foreground">
        Default browser from now on
      </label>
      <select id={id} className="h-11 w-full min-w-0 rounded-md border bg-background px-3 text-sm md:h-9" value={value} onChange={(event) => onChange(event.target.value)}>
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
  const now = browserQueryNow(payload?.serverTime, browsersQuery);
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
  const [signOut, setSignOut] = useState<SignOutAction | null>(null);
  const setDefault = api.setDefaultUserBrowser.useMutation();
  // Forgetting the default asks which browser becomes the default.
  const others = (payload?.browsers ?? []).filter((candidate) => candidate.id !== browserId).sort(compareBrowserRows(now));
  const [successorId, setSuccessorId] = useState<string | null>(null);
  const successor = others.find((candidate) => candidate.id === successorId)?.id ?? others[0]?.id ?? null;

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
  // The sign-in can't connect a browser any more (it was narrowed), or none is listed (revoked): a sign-in on that computer gives it Browser access again.
  const needsSignIn = !signIn.loading && !signIn.error && (!signIn.signIn || !credentialAllows(signIn.signIn.scopes, "browser"));
  const raise = needsSignIn ? (
    <RaiseAccess title="Give it Browser access again" command={signInCommand("browser", names)} pairingKind={{ client: "r5d-browser" }}>
      {switchInstall ? (
        <>
          This browser runs an install from before {names.browser}. First install {names.browser} on that computer with{" "}
          <code className="font-mono text-[11.5px]">{switchInstall}</code>. Then run this there (with the same{" "}
          <code className="font-mono text-[11.5px]">--config</code>, if it started with one), approve the sign-in here, and start it again with {names.browser}.
        </>
      ) : (
        <>
          Run this on that computer (with the same <code className="font-mono text-[11.5px]">--config</code>, if it started with one), then approve the sign-in here.
        </>
      )}{" "}
      Settings never add access: a sign-in on the computer itself does.
    </RaiseAccess>
  ) : null;
  const forgettingDefault = browser.default && others.length > 0;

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
            <DangerZone title={`Disconnect ${name}`} actionLabel="Disconnect…" disabled={signIn.loading} onAction={() => setSignOut("disconnect")}>
              Signs it out: it disconnects at once, and can&apos;t reconnect until someone signs in on that computer again. Chats that use it fail their browser
              actions until they switch to another browser.
            </DangerZone>
          ) : (
            <DangerZone title={`Forget ${name}`} actionLabel="Forget…" disabled={signIn.loading} onAction={() => setSignOut("forget")}>
              Removes it from your lists and signs it out{canKeepSignIn(signIn.signIn, use) ? ", unless you keep its sign-in" : ""}. Chats that chose it use the
              default browser again{browser.default ? ", and you choose the new default" : ""}. Chats keep the history of what ran there.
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
      <MachineSignOutDialog
        use={use}
        action={signOut}
        signIn={signIn.signIn}
        nameOf={nameOf}
        onOpenChange={(open) => {
          if (!open) setSignOut(null);
        }}
        forget={() =>
          client.forgetUserClient({
            params: { kind: "browser", id: browser.id },
            body: browser.default && successor ? { defaultBrowserId: successor } : {},
          })
        }
        againHint={
          <>
            To use {name} again, sign in on that computer again: <b>Connect a browser</b> in the browser menu shows how.
          </>
        }
        onDone={() => {
          // Chats that used it now follow the default.
          void queryClient.invalidateQueries({ queryKey: ["getChatSessionBrowser"] });
          onClose();
        }}
      >
        {signOut === "forget" && forgettingDefault && successor ? (
          <SuccessorChoice browsers={others} value={successor} onChange={setSuccessorId} nameOf={displayName} />
        ) : null}
      </MachineSignOutDialog>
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
