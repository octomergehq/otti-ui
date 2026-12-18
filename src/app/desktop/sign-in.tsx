/**
 * The sign-in inside the desktop app: a device code the person approves in the system browser (the app opens the
 * server's approval page there). The web app never shows its web sign-in or the landing page inside the app. The
 * sign-in is the computer's shared otti sign-in: otti, otti-worker and otti-browser on this computer use it too.
 *
 * A new install uses the app's default server, so the page asks for no server. Holding the logo for a moment (a
 * pointer, a finger, or Enter or Space on it) shows the app's server picker, for people who mean to use another one;
 * the app menu's Change Server… shows it too.
 */
import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/bin-components/logo";
import { cn } from "@/lib/utils";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";
import { desktop, desktopErrorText } from "./bridge";
import { useHold } from "./hold";
import { setDesktopState, useDesktopAccount, useDesktopSignIn } from "./state";

const hostOf = (origin: string) => {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
};

/** The window's top edge, which moves the window (the macOS title bar is part of the page). */
export function DesktopDragStrip() {
  return <div aria-hidden className="fixed inset-x-0 top-0 z-50 h-12 [-webkit-app-region:drag]" />;
}

/** Shows the app's server picker (an app without one, from before it, offers it in its menu only). */
export function chooseServer(): void {
  if (typeof desktop?.chooseServer === "function") void desktop.chooseServer().catch(() => undefined);
}

/** The logo; holding it shows the app's server picker. */
function HeldLogo() {
  const { holding, props } = useHold(chooseServer);
  return (
    <button
      type="button"
      aria-label={`${PRODUCT_NAME}. Hold to change the server.`}
      className="mb-5 block cursor-default select-none rounded-md [-webkit-app-region:no-drag] [-webkit-touch-callout:none] [touch-action:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-4"
      {...props}
    >
      <Logo className={cn("pointer-events-none h-10 w-auto transition-transform ease-linear", holding ? "scale-90 duration-[1500ms]" : "duration-200")} />
    </button>
  );
}

export function DesktopSignIn() {
  const account = useDesktopAccount();
  const signIn = useDesktopSignIn();
  const [starting, setStarting] = useState(false);
  useDocumentTitle("Sign in");
  const server = account?.baseUrl ?? "";

  const start = async () => {
    if (!desktop) return;
    setStarting(true);
    try {
      setDesktopState({ signIn: await desktop.signIn() });
    } catch (error) {
      setDesktopState({ signIn: { state: "failed", reason: "error", message: desktopErrorText(error) } });
    } finally {
      setStarting(false);
    }
  };

  const waiting = signIn.state === "waiting" ? signIn : null;
  return (
    <section className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-16 text-foreground">
      <DesktopDragStrip />
      <div className="w-full max-w-[420px] rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <HeldLogo />
        <h1 className="text-balance text-2xl font-semibold leading-8 tracking-tight">Sign in to {PRODUCT_NAME}</h1>
        <p className="mt-1.5 text-muted-foreground">
          You approve the sign-in in your browser. otti, otti-worker and otti-browser on this computer share it.
        </p>

        <div className="mt-5 space-y-4">
          {account?.problem ? (
            <Callout tone="warn" title={`Can't reach ${hostOf(server)} right now`}>
              {account.problem}
            </Callout>
          ) : null}
          {signIn.state === "failed" ? (
            <Callout tone="error" title={signIn.reason === "denied" ? "The sign-in was denied" : signIn.reason === "expired" ? "The code expired" : "Couldn't sign in"}>
              {signIn.message}
            </Callout>
          ) : null}
          {waiting ? (
            <div className="space-y-3" role="status">
              <p className="text-sm">
                Your browser opened {hostOf(server)}'s approval page. Approve the sign-in there if it shows this code:
              </p>
              <div className="rounded-lg border border-border bg-muted/40 py-3 text-center font-mono text-2xl font-semibold tracking-[0.2em] select-all">{waiting.userCode}</div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Waiting for the approval…
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => void desktop?.openExternal(waiting.verificationUriComplete)}>
                  <ExternalLink /> Open the page again
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => void desktop?.cancelSignIn()}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : signIn.state === "approved" ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> Signed in. Opening {PRODUCT_NAME}…
            </div>
          ) : (
            <Button type="button" className="w-full" disabled={starting} onClick={() => void start()}>
              {starting ? <Loader2 className="animate-spin" /> : null}
              {signIn.state === "failed" ? "Try again" : "Sign in with your browser"}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
