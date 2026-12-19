/**
 * The sign-in inside the desktop app: a device code the person approves in the system browser (the app opens the
 * server's approval page there). The web app never shows its web sign-in or the landing page inside the app. The
 * sign-in is the computer's shared otti sign-in: otti, otti-worker and otti-browser on this computer use it too.
 *
 * So the computer may be signed in already, with a sign-in that can't show the chats: a remote's (Remote) or a
 * browser's (Browser). The page then says so, and signing in adds access to that same sign-in: the approval page asks
 * for Full access and the person may choose less. Full access also gives a remote on this computer what a worker
 * gets, which the page says before anything is approved.
 *
 * A new install uses the app's default server, so the page asks for no server. Holding the logo for a moment (a
 * pointer, a finger, or Enter or Space on it) shows the app's server picker, for people who mean to use another one;
 * the app's Server menu shows it too (Other Server…; Change Server… in apps from before it).
 */
import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { CREDENTIAL_SCOPE_LABELS, credentialAllows, normalizeCredentialScopes, type CredentialScope } from "@ricsam/r5d-api/credential-scopes";
import { Button } from "@/components/ui/button";
import { Logo } from "@/bin-components/logo";
import { cn } from "@/lib/utils";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";
import { desktop, desktopErrorText, type ServerAccount } from "./bridge";
import { useHold } from "./hold";
import { desktopSignInShowsChats, type ChatAccessRefusal } from "./session";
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

/** Scopes as people read them in a sentence: "Browser and Remote". */
function scopeList(scopes: readonly CredentialScope[]): string {
  const labels = scopes.map((scope) => CREDENTIAL_SCOPE_LABELS[scope]);
  if (labels.length < 2) return labels[0] ?? "nothing";
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/** Why this computer's sign-in can't show the chats, and what signing in here changes. */
function LimitedSignInNote({ account, refusal, approved }: { account: ServerAccount; refusal: ChatAccessRefusal | null; approved: boolean }) {
  const scopes = normalizeCredentialScopes(account.scopes ?? []);
  const who = account.user?.email ?? "your account";
  // A sign-in that connects only its enrolled worker: there is no sign-in of this computer to add access to.
  if (refusal?.enrollment)
    return (
      <Callout tone="warn" title="This computer's sign-in can't show your chats">
        {refusal.detail}
      </Callout>
    );
  if (approved)
    return (
      <Callout tone="error" title="That approval didn't include your chats">
        {refusal?.detail ?? `This computer's sign-in allows ${scopeList(scopes)}. Sign in again and choose otti or Full access on the approval page.`}
      </Callout>
    );
  // What a remote gets follows the sign-in it connected with: Full access gives it what a worker gets.
  const remoteHere = !!refusal || credentialAllows(scopes, "remote");
  return (
    <Callout tone="warn" title="Your chats need more access">
      {refusal
        ? `This computer's sign-in as ${who} doesn't show your chats.`
        : `This computer is signed in as ${who} with ${scopeList(scopes)} only, which doesn't show your chats.`}{" "}
      Signing in adds access to that sign-in. Your browser asks for Full access, which also runs this computer's worker
      {remoteHere ? " and gives a remote on this computer what a worker gets, your secrets included. To keep a remote as it is, choose otti there instead." : "."}
    </Callout>
  );
}

/** The app's sign-in. `refusal`: the server refused the sign-in the app has for the chats, although the app's account
 * didn't say so. */
export function DesktopSignIn({ refusal = null }: { refusal?: ChatAccessRefusal | null }) {
  const account = useDesktopAccount();
  const signIn = useDesktopSignIn();
  const [starting, setStarting] = useState(false);
  useDocumentTitle("Sign in");
  const server = account?.baseUrl ?? "";
  // Signed in on this computer already, with a sign-in that can't show the chats.
  const limited = account?.signedIn ? !!refusal || !desktopSignInShowsChats(account) : false;
  const approved = signIn.state === "approved";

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
          {account && limited ? <LimitedSignInNote account={account} refusal={refusal} approved={approved} /> : null}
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
          ) : approved && !limited ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> Signed in. Opening {PRODUCT_NAME}…
            </div>
          ) : refusal?.enrollment ? null : (
            <Button type="button" className="w-full" disabled={starting} onClick={() => void start()}>
              {starting ? <Loader2 className="animate-spin" /> : null}
              {signIn.state === "failed" ? "Try again" : approved ? "Sign in again" : "Sign in with your browser"}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
