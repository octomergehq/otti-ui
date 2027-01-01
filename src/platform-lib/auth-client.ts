import { useQuery } from "@tanstack/react-query";
import { readJsonResponse } from "../../shared/http-response";
import { signInUrl, type SessionSignInView } from "../../shared/signup";
import { accountDeletionResultSchema, type AccountDeletionResult } from "../../shared/account-deletion";
import { PRODUCT_NAME } from "@/app/product-name";
import { confirmedFetch } from "@/app/confirmation/questions";
import { desktop } from "@/app/desktop/bridge";
import { readDesktopSession } from "@/app/desktop/session";
import { phone } from "@/app/phone/bridge";
import { noteServerTime } from "./server-clock";

type Account = { id: string; name: string; email: string; image: string | null; handle: string };
/** This browser's session: its account, how it signed in, the account's
 * sign-in methods (Settings' account card and Sign-in methods), its recent
 * sign-in (src/app/recent-sign-in.tsx) and how its person confirms it's them
 * (src/app/confirmation/). */
type Session = { user: Account; subject: string } & SessionSignInView;
/** A sign-out: r5d's session ended. `endSession` is where the browser
 * goes next to end the sign-in provider's own session too, returning to `/`;
 * absent when there is none to end (the provider has no end-session endpoint,
 * or the session is older than r5d's OIDC sign-in). */
export type SignOutResult = { signedOut: boolean; endSession?: string };

/** A refused or failed step of an account's deletion: the server's words, and its code when it gave one. */
export class AccountDeletionError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) {
    super(message);
  }
}

async function authRequest<T>(path: string, method = "GET"): Promise<T> {
  const response = await fetch(`/api/auth/${path}`, { method, credentials: "same-origin" });
  const body = await readJsonResponse<{ error?: string } & T>(response, "Authentication request failed");
  if (!response.ok) throw new Error(body.error ?? "Authentication request failed");
  return body as T;
}

/** The product shell uses the current environment's own session cookie. Inside the desktop app the page has
 * no browser session: the app's sign-in is the session (src/app/desktop/session.ts). */
export const authClient = {
  useSession() {
    return useQuery({
      queryKey: ["auth", "session"],
      queryFn: async (): Promise<Session | null> => {
        if (desktop) return await readDesktopSession();
        const response = await fetch("/api/auth/session", { credentials: "same-origin" });
        noteServerTime(response);
        if (response.status === 401) return null;
        const body = await readJsonResponse<{ error?: string; user: Account; subject: string } & Partial<SessionSignInView>>(response, "Could not read your session");
        if (!response.ok) throw new Error(body.error ?? "Could not read your session");
        return {
          user: body.user,
          subject: body.subject,
          signIn: body.signIn ?? null,
          signInMethods: body.signInMethods ?? null,
          recentSignIn: body.recentSignIn ?? null,
          confirmation: body.confirmation ?? null,
        };
      },
      retry: false,
      staleTime: 30_000,
    });
  },
  signIn: {
    /** Starts this installation's sign-in, returning to `callbackURL`: its
     * only way to sign in, or the /signin chooser when there are several
     * (such as Google, Apple and GitHub). A page that offers
     * the ways to sign in shows them with SignInButtons (src/app/sign-in.tsx). */
    async social(
      options: { callbackURL?: string },
      _callbacks?: { onError?: (context: { error: { message: string } }) => void },
    ) {
      // The desktop app signs in through the system browser, never with a web sign-in in its window; the
      // iPhone app with one approved in the system's sign-in sheet, which gives its web view this browser's session.
      if (desktop) {
        await desktop.signIn();
        return;
      }
      if (phone) {
        await phone.signIn();
        return;
      }
      window.location.assign(signInUrl({ returnTo: options.callbackURL ?? "/" }));
    },
  },
  /** Ends this browser's session. The caller decides whether to follow `endSession`. Inside the desktop app it
   * asks in a native dialog and signs this computer out; `signedOut` is false when the person cancelled. Inside the
   * iPhone app the app signs the phone out, which ends this session with it, and shows its sign-in again. */
  async signOut(): Promise<SignOutResult> {
    if (desktop) return { signedOut: !(await desktop.signOut()).signedIn };
    if (phone) return { signedOut: (await phone.signOut()).signedOut };
    return await authRequest<SignOutResult>("logout", "POST");
  },
  /** Ends every browser session of the account, this one included. */
  async revokeSessions(): Promise<{ error?: { message: string }; endSession?: string }> {
    const result = await authRequest<SignOutResult>("logout-all", "POST");
    return result.endSession ? { endSession: result.endSession } : {};
  },
  /** One step of the signed-in account's deletion from Settings → Delete account, confirmed by its handle:
   * `continuing` asks for the same request again, `deleted` means the account is gone and this browser signed out.
   * The person confirms it's them first, on the page.
   * A refusal throws AccountDeletionError. */
  async deleteAccount(handle: string): Promise<AccountDeletionResult> {
    const response = await confirmedFetch("/api/auth/delete-account", { method: "POST", body: { handle } });
    const body = await readJsonResponse<{ error?: string; code?: string }>(response, "Your account couldn't be deleted");
    if (!response.ok) throw new AccountDeletionError(response.status, body.error ?? "Your account couldn't be deleted", body.code);
    const parsed = accountDeletionResultSchema.safeParse(body);
    if (!parsed.success) throw new AccountDeletionError(response.status, `${PRODUCT_NAME}'s answer wasn't understood. Reload the page to see what is left.`);
    return parsed.data;
  },
};

export const { signIn, signOut, useSession } = authClient;
