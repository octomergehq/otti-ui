/**
 * "Confirm it's you" by signing in again, where that is how the account confirms it: the installation's own sign-in asks
 * the person for a password, or no email can be sent. Elsewhere a passkey or an emailed code confirms it on the page
 * (src/app/confirmation/), except that deleting the account asks a session older than a week to sign in again too.
 *
 * Sessions stay signed in while they are used, so before the riskiest actions the server then asks a browser session for
 * a sign-in at its sign-in provider within the last 2 hours, and refuses with `recent_sign_in_required` otherwise. This
 * asks the person to sign in again, with their own sign-in methods:
 *
 * - in a browser, a sign-in at the provider that comes back to the same page (`POST /api/auth/confirm`, which asks the
 *   provider to sign the person in again instead of reusing its own session);
 * - inside the iPhone app, the app's sign-in sheet (`ottiPhone.signIn({ confirm: true })`), after which the page loads
 *   again where it was.
 *
 * Either way the page loads again: an action that a page asks to finish afterwards (`resume`) runs once the person is
 * back on it. Pages that exist for one of these actions say so before it (`RecentSignInNotice`). Inside the desktop app
 * the page has no browser session, and what only one may do opens in the browser (src/app/desktop/browser-only.ts), so
 * nothing here asks there.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { rewriteAddress } from "@/app/navigation/app-history";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { SignInMark } from "@/app/sign-in";
import { desktop } from "@/app/desktop/bridge";
import { PHONE_CONFIRM_BRIDGE_VERSION, phone, phoneErrorText } from "@/app/phone/bridge";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import { authClient } from "@/platform-lib/auth-client";
import { serverNow } from "@/platform-lib/server-clock";
import { CONFIRM_ERROR_PARAM, CONFIRM_PATH, isConfirmError, type ConfirmError, type SignInChoice } from "../../shared/signup";
import {
  askForRecentSignIn,
  recentSignInRequest,
  stopAskingForRecentSignIn,
  subscribeToRecentSignInRequests,
  type RecentSignInRequest,
} from "./recent-sign-in-requests";

export { askForRecentSignIn, isRecentSignInRefusal, type RecentSignInRequest } from "./recent-sign-in-requests";

/** This browser's recent sign-in: whether it counts now (the component renders again as it runs out), and the ways
 * to sign in again here. Always `recent` where nothing asks for it beforehand: inside the desktop app, and for an account
 * that confirms it's its person on the page. */
export function useRecentSignIn(): { recent: boolean; choices: SignInChoice[]; ready: boolean } {
  const session = authClient.useSession();
  const view = session.data?.recentSignIn ?? null;
  const until = view?.until ? Date.parse(view.until) : null;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (until === null) return;
    const left = until - serverNow();
    if (left <= 0) return;
    const timer = window.setTimeout(() => setTick((tick) => tick + 1), Math.min(left + 100, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [until]);
  if (desktop) return { recent: true, choices: [], ready: true };
  const asked = session.data?.confirmation?.methods[0] === "sign_in";
  return { recent: !session.isPending && (!asked || (until !== null && until > serverNow())), choices: view?.choices ?? [], ready: !session.isPending };
}

/** Asks first when this browser's sign-in isn't recent: `guard(request)` is true when the action may go on now. */
export function useRecentSignInGuard(): (request?: RecentSignInRequest) => boolean {
  const { recent } = useRecentSignIn();
  return (request = {}) => {
    if (recent) return true;
    askForRecentSignIn(request);
    return false;
  };
}

/** Where a confirmation keeps the action to finish, for this tab, while the person signs in again. */
const RESUME_KEY = "r5d:recent-sign-in:resume";
/** How long after leaving the page an action is still finished on coming back. */
const RESUME_MS = 15 * 60_000;
type Resume = { path: string; key: string; at: number };

function rememberResume(key: string | undefined): void {
  try {
    if (key) window.sessionStorage.setItem(RESUME_KEY, JSON.stringify({ path: window.location.pathname, key, at: Date.now() } satisfies Resume));
    else window.sessionStorage.removeItem(RESUME_KEY);
  } catch {}
}

function forgetResume(): void {
  try {
    window.sessionStorage.removeItem(RESUME_KEY);
  } catch {}
}

/** Runs `run` once when the person is back on this page from the confirmation that a key under `prefix` asked for
 * (`prefix`, or `prefix:<rest>`, which `run` gets), with a recent sign-in. `prefix` null: nothing to finish here yet. */
export function useResumeAfterRecentSignIn(prefix: string | null, run: (rest: string) => void): void {
  const { recent } = useRecentSignIn();
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!prefix || !recent) return;
    let stored: Partial<Resume> | null = null;
    try {
      stored = JSON.parse(window.sessionStorage.getItem(RESUME_KEY) ?? "null") as Partial<Resume> | null;
    } catch {
      stored = null;
    }
    if (!stored || typeof stored.key !== "string" || stored.path !== window.location.pathname || typeof stored.at !== "number") return;
    if (Date.now() - stored.at > RESUME_MS) {
      forgetResume();
      return;
    }
    const rest = stored.key === prefix ? "" : stored.key.startsWith(`${prefix}:`) ? stored.key.slice(prefix.length + 1) : null;
    if (rest === null) return;
    forgetResume();
    latest.current(rest);
  }, [prefix, recent]);
}

/** Why signing in again didn't confirm it, in words. */
const CONFIRM_ERROR_TEXT: Record<ConfirmError, string> = {
  cancelled: "Signing in again was cancelled, so nothing was confirmed.",
  unavailable: "Signing in again isn't available right now. Try again in a moment.",
  failed: "Signing in again didn't work. Try again.",
  account_changed: "This browser is signed in to another account now, so nothing was confirmed.",
  other_person: "That sign-in was another account's, so nothing was confirmed. Sign in again with your own.",
  not_fresh: "Your sign-in provider didn't sign you in again, so nothing was confirmed. Try again.",
};

/** A confirmation that came back without confirming (`?confirm_error=`): said once, and taken off the address. */
function useConfirmErrorNotice(): void {
  useEffect(() => {
    const url = new URL(window.location.href);
    const value = url.searchParams.get(CONFIRM_ERROR_PARAM);
    if (value === null) return;
    url.searchParams.delete(CONFIRM_ERROR_PARAM);
    rewriteAddress(`${url.pathname}${url.search}${url.hash}`);
    forgetResume();
    toast.error("Couldn't confirm it's you", isConfirmError(value) ? CONFIRM_ERROR_TEXT[value] : CONFIRM_ERROR_TEXT.failed);
  }, []);
}

/** The page to come back to: this one, without a confirmation's earlier answer. */
function returnPath(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete(CONFIRM_ERROR_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

const choiceKey = (choice: SignInChoice) => `${choice.provider}:${choice.method ?? ""}`;

/** "Confirm it's you": the dialog that has the person sign in again. Rendered once, by the app's layout. */
export function RecentSignInDialog() {
  const request = useSyncExternalStore(subscribeToRecentSignInRequests, recentSignInRequest, () => null);
  const { choices } = useRecentSignIn();
  const [pending, setPending] = useState<string | null>(null);
  useReloadHold(pending !== null && "leaving");
  const [error, setError] = useState("");
  // Inside the iPhone app: whether the app can confirm in its sheet (bridge version 2); null while it says.
  const [appConfirms, setAppConfirms] = useState<boolean | null>(null);
  useConfirmErrorNotice();
  useEffect(() => {
    if (!request) return;
    setError("");
    if (!phone) return;
    let live = true;
    phone
      .info()
      .then((info) => live && setAppConfirms(info.bridgeVersion >= PHONE_CONFIRM_BRIDGE_VERSION))
      .catch(() => live && setAppConfirms(false));
    return () => {
      live = false;
    };
  }, [request]);
  // Back from the browser's back-forward cache, the page that left for the sign-in can be used again.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(null);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const close = () => {
    if (pending) return;
    stopAskingForRecentSignIn();
  };
  const confirmInApp = async (choice: SignInChoice) => {
    if (!phone || pending) return;
    rememberResume(request?.resume);
    setPending(choiceKey(choice));
    setError("");
    try {
      const result = await phone.signIn({ provider: choice.provider, method: choice.method, confirm: true });
      // Approved: the app loads this page again with the session that the new sign-in confirmed.
      if (result.state === "approved") return;
      if (result.state === "failed") setError(result.error);
    } catch (caught) {
      setError(phoneErrorText(caught));
    }
    forgetResume();
    setPending(null);
  };

  const what = request?.what;
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-muted-foreground" aria-hidden />
            Confirm it's you
          </DialogTitle>
          <DialogDescription>{what ? `Sign in again to ${what}.` : "Sign in again to go on."}</DialogDescription>
        </DialogHeader>
        {phone && appConfirms === false ? (
          <p className="text-sm text-muted-foreground">Update the app to confirm it's you here, or do this in a browser.</p>
        ) : !choices.length ? (
          <p className="text-sm text-muted-foreground">This session can't sign in again here. Sign out, then sign in again to do this.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {request?.unsaved ? (
              <p className="text-sm text-amber-800 dark:text-amber-300">Changes you haven't saved on this page are lost when you sign in again: save them first.</p>
            ) : null}
            {choices.map((choice) =>
              phone ? (
                <Button
                  key={choiceKey(choice)}
                  variant="outline"
                  className="h-11 justify-center gap-2"
                  disabled={pending !== null || appConfirms === null}
                  onClick={() => void confirmInApp(choice)}
                >
                  {pending === choiceKey(choice) ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <SignInMark mark={choice.mark} />}
                  Continue with {choice.label}
                </Button>
              ) : (
                // A form this page posts: the browser leaves for the provider's sign-in and comes back to this page.
                <form
                  key={choiceKey(choice)}
                  method="post"
                  action={CONFIRM_PATH}
                  onSubmit={(event) => {
                    if (pending) {
                      event.preventDefault();
                      return;
                    }
                    rememberResume(request?.resume);
                    setPending(choiceKey(choice));
                  }}
                >
                  {choice.method ? <input type="hidden" name="method" value={choice.method} /> : null}
                  <input type="hidden" name="returnTo" value={returnPath()} />
                  <Button type="submit" variant="outline" className="h-11 w-full justify-center gap-2" disabled={pending !== null}>
                    {pending === choiceKey(choice) ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <SignInMark mark={choice.mark} />}
                    Continue with {choice.label}
                  </Button>
                </form>
              ),
            )}
          </div>
        )}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={close} disabled={pending !== null}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A page that exists for one of the riskiest actions (approving a sign-in or an app's access, deleting the account)
 * says before it that the person signs in again first, while their sign-in isn't recent; nothing once it is. The page
 * keeps its own action unavailable meanwhile (`useRecentSignIn().recent`).
 */
export function RecentSignInNotice({ what, resume, className }: { what: string; resume?: string; className?: string }) {
  const { recent, ready } = useRecentSignIn();
  if (recent || !ready || desktop) return null;
  return (
    <Callout
      tone="info"
      title="Confirm it's you first"
      className={className}
      actions={
        <Button size="sm" onClick={() => askForRecentSignIn({ what, ...(resume ? { resume } : {}) })}>
          <ShieldCheck className="size-4" aria-hidden />
          Confirm it's you
        </Button>
      }
    >
      Sign in again to {what}: {PRODUCT_NAME} asks for a sign-in from the last 2 hours first.
    </Callout>
  );
}
