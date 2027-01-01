/**
 * Who is signed in to the desktop app, and where: the server (with a quiet way to another one: the app's server picker),
 * whether the sign-in has Full access (which running this computer's worker needs), the sign-in file that otti,
 * otti-worker and otti-browser on this computer share, and Sign out.
 */
import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { useLogOut } from "@/app/log-out";
import { SettingsSection, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { signInToApp } from "../after-sign-in";
import { desktop, desktopErrorText } from "../bridge";
import { clientName } from "../clients";
import { chooseServer } from "../sign-in";
import { setDesktopState, useDesktopAccount, useDesktopSignIn } from "../state";
import { WaitingForBrowser } from "../waiting-for-browser";
import { hostOf, Row, Rows } from "./parts";

export function AccountSection() {
  const account = useDesktopAccount();
  const signIn = useDesktopSignIn();
  const { logOut, pending: signingOut } = useLogOut();
  const [asking, setAsking] = useState(false);
  if (!account?.signedIn) return null;
  const user = account.user;
  const name = user?.name?.trim() || user?.email || "Your account";
  const waiting = signIn.state === "waiting" ? signIn : null;
  const worker = clientName("worker").toLowerCase();
  // An app from before the server picker offers it in its menu only.
  const canChooseServer = typeof desktop?.chooseServer === "function";

  // Full access: signing in again, authorized in the browser, adds what running a worker here needs.
  const addFullAccess = async () => {
    if (!desktop) return;
    setAsking(true);
    try {
      setDesktopState({ signIn: await signInToApp(desktop, null) });
    } catch (error) {
      setDesktopState({ signIn: { state: "failed", reason: "error", message: desktopErrorText(error) } });
    } finally {
      setAsking(false);
    }
  };

  return (
    <SettingsSection id="sign-in" title="Sign-in" description="The app's sign-in. The command-line tools on this computer use it too.">
      <Rows>
        <div className="flex min-w-0 flex-wrap items-center gap-3 py-3">
          <Avatar className="size-10">
            {user?.image ? <AvatarImage src={user.image} alt="" className="object-cover" /> : null}
            <AvatarFallback className="text-sm font-semibold uppercase text-muted-foreground">{name.slice(0, 1)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 basis-48">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-sm text-muted-foreground">
              {user?.handle ? <span className="font-medium text-foreground/80">@{user.handle} · </span> : null}
              {user?.email}
            </p>
          </div>
          {/* The app asks in a dialog of its own before it signs this computer out. */}
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={signingOut} onClick={() => void logOut()}>
            {signingOut ? <Loader2 aria-hidden className="animate-spin" /> : <LogOut aria-hidden />}
            Sign out…
          </Button>
        </div>
        <Row
          label="Server"
          note={
            <>
              <span className="font-medium text-foreground">{hostOf(account.baseUrl)}</span> · {account.baseUrl}
              {canChooseServer ? (
                <>
                  {" "}
                  {/* Another server is a deliberate choice: the app's own picker, which lists the servers this computer used. */}
                  <button type="button" className="rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" onClick={chooseServer}>
                    Change server…
                  </button>
                </>
              ) : null}
            </>
          }
        />
        <Row
          label="Access"
          note={
            account.canRunWorker
              ? "Full access: this computer can run commands and a browser for your agents."
              : `This sign-in can't run a ${worker} on this computer. Allow Full access in your browser to run one.`
          }
          control={
            account.canRunWorker || waiting ? null : (
              <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={asking} onClick={() => void addFullAccess()}>
                {asking ? <Loader2 aria-hidden className="animate-spin" /> : null}
                Allow Full access
              </Button>
            )
          }
        />
        {waiting ? (
          <WaitingForBrowser waiting={waiting} host={hostOf(account.baseUrl)} className="py-3" />
        ) : signIn.state === "failed" && !account.canRunWorker ? (
          <p role="alert" className="py-3 text-sm text-destructive">
            {signIn.reason === "error" ? "Couldn't ask for Full access. " : null}
            {signIn.message}
          </p>
        ) : null}
        {account.credentialFile ? (
          <Row label="Sign-in file" note={<code className="select-all break-all font-mono text-xs">{account.credentialFile}</code>} />
        ) : null}
      </Rows>
      {account.problem ? (
        <Callout tone="warn" title={`Can't reach ${hostOf(account.baseUrl)} right now`}>
          {account.problem}
        </Callout>
      ) : null}
    </SettingsSection>
  );
}
