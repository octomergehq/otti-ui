/**
 * Sign-in and sign-up: what the server's auth routes (`/api/auth/providers`,
 * `/api/auth/signup`, `/api/auth/waitlist`, `/api/auth/session`) answer the
 * pages that work without a session, /signin, /welcome and /waitlist
 * (src/app/signup/), and Settings' account card and Sign-in methods.
 */
import type { ConfirmationWays } from "./confirmation";
import { attributionQuery, type Attribution } from "./attribution";

/** /signin chooses how to sign in when there are several ways; /welcome asks a newcomer for their handle; /waitlist shows a waiting person their entry. */
export const SIGNUP_PATHS = { signIn: "/signin", welcome: "/welcome", waitlist: "/waitlist" } as const;

/**
 * r5d's broker's sign-in methods, in its chooser's order: the values of the
 * hint `method` that r5d's sign-in buttons send, and of its ID tokens' claim
 * `method`. Equal ways to sign in: none of them grants repository access
 * (that is the separate GitHub grant).
 */
export const SIGN_IN_METHODS = ["google", "apple", "github"] as const;
export type SignInMethod = (typeof SIGN_IN_METHODS)[number];
export const isSignInMethod = (value: unknown): value is SignInMethod => typeof value === "string" && (SIGN_IN_METHODS as readonly string[]).includes(value);
const SIGN_IN_METHOD_LABELS: Record<SignInMethod, string> = { google: "Google", apple: "Apple", github: "GitHub" };
/** A list of methods as people read it: "Google", "Google or GitHub", "Google, Apple or GitHub" (`and` with `"and"`). */
export function signInMethodList(methods: readonly SignInMethod[], conjunction: "or" | "and" = "or"): string {
  const labels = methods.map((method) => SIGN_IN_METHOD_LABELS[method]);
  return labels.length < 2 ? labels.join("") : `${labels.slice(0, -1).join(", ")} ${conjunction} ${labels.at(-1)}`;
}

/** One of the installation's sign-in providers, as the sign-in pages show it. */
export type SignInProviderView = {
  /** Names it in `/api/auth/login?provider=`. */
  id: string;
  /** "Sign in with <label>", where it is one button. */
  label: string;
  /** How people sign in through it when it reports no method of its own, such as `github`. */
  method: string;
  /** The methods it offers now, each its own button that sends the hint
   * `method`: its configured `methods` that its discovery lists. Empty: one
   * button for the provider, named by `label`. */
  methods: SignInMethod[];
};

/** `GET /api/auth/providers`: the installation's sign-in providers, in the order the sign-in pages list them. */
export type SignInProvidersView = { providers: SignInProviderView[] };

/** One sign-in button: a provider and, when it offers several methods, one of them. */
export type SignInChoice = {
  /** `/api/auth/login?provider=`. */
  provider: string;
  /** The hint `/api/auth/login?method=` sends; null signs in through the provider as it chooses. */
  method: SignInMethod | null;
  /** "Continue with <label>". */
  label: string;
  /** Which mark the button shows: `google`, `apple`, `github`, or another method's generic mark. */
  mark: string;
};

/** The sign-in pages' buttons, in order: each provider's methods, or the provider itself when it offers none. */
export function signInChoices(providers: readonly SignInProviderView[]): SignInChoice[] {
  return providers.flatMap((provider): SignInChoice[] =>
    provider.methods.length
      ? provider.methods.map((method) => ({ provider: provider.id, method, label: SIGN_IN_METHOD_LABELS[method], mark: method }))
      : [{ provider: provider.id, method: null, label: provider.label, mark: provider.method }],
  );
}

/** How someone signed in: the provider, the method its sign-in reported
 * (r5d's broker's claim `method`, else the provider's own), and how pages name it. */
export type SignInView = { provider: SignInProviderView; method: string; label: string };

/** The button that signs in again the way `signIn` did: through its provider,
 * with its method while the provider offers it. Null when the provider no
 * longer offers that method: the person chooses again on /signin. */
export function signInAgainChoice(signIn: SignInView): SignInChoice | null {
  const { provider } = signIn;
  if (!provider.methods.length) return { provider: provider.id, method: null, label: signIn.label, mark: signIn.method };
  return isSignInMethod(signIn.method) && provider.methods.includes(signIn.method)
    ? { provider: provider.id, method: signIn.method, label: signIn.label, mark: signIn.method }
    : null;
}

/** Where a sign-in starts: through `provider` with the hint `method` when
 * given; otherwise through the installation's only provider, or the /signin
 * chooser when there are several ways to sign in. It returns to `returnTo`, a
 * path of this origin. `attribution` is where the visit came from, as the
 * landing page's sign-in link carried it. */
export function signInUrl(options: { provider?: string | null; method?: SignInMethod | null; returnTo?: string; attribution?: Attribution } = {}): string {
  const query = new URLSearchParams();
  if (options.provider) query.set("provider", options.provider);
  if (options.provider && options.method) query.set("method", options.method);
  query.set("returnTo", options.returnTo ?? "/");
  for (const [name, value] of attributionQuery(options.attribution ?? {})) query.set(name, value);
  return `/api/auth/login?${query}`;
}

/** r5d's own chooser of the ways to sign in, returning to `returnTo`. */
export function signInChooserUrl(returnTo = "/"): string {
  return `${SIGNUP_PATHS.signIn}?${new URLSearchParams({ returnTo })}`;
}

/** Whether an email address is an Apple Hide My Email relay address,
 * whose local part Apple makes up: it says nothing about the person. Apple
 * forwards mail sent to it, from senders registered for r5d, to their own
 * address. */
export function isAppleRelayAddress(email: string): boolean {
  return /@privaterelay\.appleid\.com$/i.test(email.trim());
}

/** What choosing a handle leads to: the waitlist, the app at once (a pending
 * team invitation names them, or sign-up is open), or nothing (sign-up needs
 * an invitation and none names them any more). */
export type SignUpNext = "waitlist" | "invitation" | "open" | "closed";

/** A newcomer's verified sign-in, waiting for their handle. */
export type PendingSignUpView = {
  /** The name their sign-in reports; null when it reports none (Apple shares
   * a name only at the first consent): their handle then names the account. */
  name: string | null;
  email: string;
  image: string | null;
  /** How they signed in. */
  signIn: SignInView;
  /** Their username there (`preferred_username`, GitHub's only); null when it sent none. */
  username: string | null;
  /** A free handle made from that username, else their email (their name for
   * an Apple Hide My Email address); null when there is nothing to make one
   * from or none was free. */
  handle: string | null;
  next: SignUpNext;
  /** Whether /welcome asks the optional "How did you hear about r5d?" (shared/analytics.ts `HEARD_FROM`): where the
   * installation records the funnel's analytics. */
  asksHeardFrom: boolean;
};

/** Whether a handle can be theirs, as they type it. */
export type HandleCheck = { handle: string; available: boolean; reason?: "invalid" | "taken"; message?: string };

/** The account exists: admitted, with a session and where to go, or waiting, to /waitlist. */
export type SignUpCompletion = { status: "admitted" | "waiting"; location: string };

/** /welcome's "Already have an r5d account?" ended the sign-up: where to sign in to that account. */
export type SignUpCancellation = { location: string };

/** A waiting person's own entry; `admitted` once an administrator or an invitation let them in. */
export type WaitlistEntryView = {
  name: string;
  email: string;
  handle: string;
  image: string | null;
  /** How they signed in in this browser; null when the installation no longer has that provider. */
  signIn: SignInView | null;
  state: "waiting" | "admitted";
  /** Whether admission is announced by email, so the page promises the invite to their address: false where the
   * installation has no email configuration. */
  admissionEmail: boolean;
};

/** What `GET /api/auth/session` adds about the signed-in browser:
 * how this browser's session signed in, and the account's sign-in methods for
 * Settings → Sign-in methods, or null; its recent sign-in; and how its person
 * confirms it's them (shared/confirmation.ts). The last two are null where the
 * page has no browser session. */
export type SessionSignInView = {
  signIn: SignInView | null;
  signInMethods: SignInMethodsView | null;
  recentSignIn: RecentSignInView | null;
  confirmation: ConfirmationWays | null;
};

/**
 * A recent sign-in, which confirms it's the person where the installation's own
 * sign-in provider asks them for a password, or no email can be sent. Sessions
 * stay while they are used, so before the riskiest actions a browser session
 * must have signed in there within the last 2 hours: otherwise the server
 * refuses with `RECENT_SIGN_IN_REQUIRED`, and the page asks the person to sign
 * in again ("Confirm it's you", `CONFIRM_PATH`). Deleting an account asks it of
 * a session older than a week everywhere, since the sign-in service forgets the
 * person only with a sign-in of theirs.
 *
 * `until`: when this session's last sign-in stops counting as recent (an ISO
 * time), null when it doesn't count now. `choices`: how the person signs in
 * again here, their own methods that the provider offers now; none when this
 * session can't sign in again in this browser.
 */
export type RecentSignInView = { until: string | null; choices: SignInChoice[] };

/** How long a sign-in counts as recent. */
export const RECENT_SIGN_IN_SECONDS = 2 * 60 * 60;
/** The code of the server's refusal of one of the riskiest actions for want of a recent sign-in. */
export const RECENT_SIGN_IN_REQUIRED = "recent_sign_in_required";
/** Where signing in again to confirm it's you starts: a form this origin's page posts, with `method` (a
 * `SignInChoice`'s, none for a provider's own) and `returnTo`, the path of this origin it comes back to. */
export const CONFIRM_PATH = "/api/auth/confirm";
/** The query parameter that a confirmation which didn't confirm adds to the page it comes back to. */
export const CONFIRM_ERROR_PARAM = "confirm_error";
/** Why signing in again didn't confirm it's you: `cancelled` at the provider, the provider `unavailable` (or too
 * many sign-ins started), `account_changed` (this browser signed out or in as someone else meanwhile),
 * `other_person` (the provider signed in someone else), `not_fresh` (the provider reused an older sign-in instead of
 * signing in again), or anything else (`failed`). */
export const CONFIRM_ERRORS = ["cancelled", "unavailable", "failed", "account_changed", "other_person", "not_fresh"] as const;
export type ConfirmError = (typeof CONFIRM_ERRORS)[number];
export const isConfirmError = (value: unknown): value is ConfirmError => typeof value === "string" && (CONFIRM_ERRORS as readonly string[]).includes(value);

/** Settings → Sign-in methods: r5d's broker's methods and which of them
 * the account signs in with. Only for an account that signs in through r5d's
 * broker, from a broker whose discovery lists its methods. */
export type SignInMethodsView = {
  /** Each method to show, in the broker's order: those it offers now, and those the account has that it doesn't. */
  methods: { method: SignInMethod; label: string; connected: boolean; offered: boolean }[];
  /** Whether `connected` is the broker's own list, as this browser's sign-in reported it (the ID token's claim
   * `methods`). False: only the methods this account was seen signing in with, so others may be connected too. */
  complete: boolean;
  /** Whether **Connect** works here: the broker links through a sign-in request (`link_parameter_supported`) and this
   * browser's session kept its ID token, which names the account to the broker. */
  connect: boolean;
  /** The broker's own page of the account's methods, which returns to Settings → Sign-in methods. */
  manageUrl: string;
};

/** Where Settings → Sign-in methods lives, which a connect returns to. */
export const SIGN_IN_METHODS_PATH = "/settings/sign-in-methods";

/** Why connecting a method from Settings didn't connect it, as the page
 * that a connect returns to names it (`?connect_error=`): r5d's broker's
 * `link_error`, else what r5d found. `cancelled`: cancelled at the broker, or
 * a step there didn't complete; `unavailable`: the broker or the method's
 * provider failed; `account_changed`: this browser is no longer signed in to
 * the account that started it; `failed`: anything else. */
export const CONNECT_ERRORS = [
  "identity_own_person",
  "identity_linked",
  "method_taken",
  "other_person",
  "session_changed",
  "person_unknown",
  "hint_invalid",
  "cancelled",
  "unavailable",
  "account_changed",
  "failed",
] as const;
export type ConnectError = (typeof CONNECT_ERRORS)[number];
export const isConnectError = (value: unknown): value is ConnectError => typeof value === "string" && (CONNECT_ERRORS as readonly string[]).includes(value);

/** The method of an installation's test users, as their admission records
 * it: they never sign in through a provider, and a browser gets a session of
 * theirs only from the tooling that made them. */
export const TEST_USER_METHOD = "test-user";

/** How a sign-in method is named to people (`account_admissions.method`, a
 * session's or a sign-up's method): r5d's broker's methods by their names
 * (`github` is GitHub), a provider's own method by that provider's label
 * (Keycloak's), test users as such, anything else capitalized. */
export function signInMethodLabel(method: string | null | undefined, providers: readonly { label: string; method: string }[] = []): string {
  if (isSignInMethod(method)) return SIGN_IN_METHOD_LABELS[method];
  const provider = method ? providers.find((candidate) => candidate.method === method) : undefined;
  if (provider) return provider.label;
  if (method === TEST_USER_METHOD) return "Test user";
  return method ? method.charAt(0).toUpperCase() + method.slice(1) : "Unknown";
}
