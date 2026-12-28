/**
 * Settings → Sign-in methods: Google, Apple and GitHub, which of them the
 * account signs in with, and **Connect** for another, once the person
 * confirmed it's them. Connect asks `POST /api/auth/sign-in-methods/connect`
 * where to go: to r5d's broker (auth.octomerge.dev), where the
 * new method signs in and is linked, and the browser comes back here with what
 * came of it (`?connected=` or `?connect_error=`), read once and then cleared
 * from the address. Only where the account signs in through r5d's broker (the
 * session's `signInMethods`); elsewhere the page says there is nothing here.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { CheckCircle2, ExternalLink, Info, Loader2, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { rewriteAddress } from "@/app/navigation/app-history";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { SignInMark } from "@/app/sign-in";
import { cn } from "@/lib/utils";
import { authClient } from "@/platform-lib/auth-client";
import {
  isConnectError,
  isSignInMethod,
  signInMethodLabel,
  signInMethodList,
  type ConnectError,
  type SignInMethod,
  type SignInMethodsView,
} from "../../../../shared/signup";
import { EmptyState, ErrorState, ListRow, LoadingState, SettingsPage, SettingsSection, StatusBadge, TOUCH_BUTTON, TOUCH_ICON_BUTTON } from "../settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { confirmedFetch } from "@/app/confirmation/questions";
import { toast } from "@/components/ui/toast";
import { CONFIRMATION_REQUIRED } from "../../../../shared/confirmation";
import { readJsonResponse } from "../../../../shared/http-response";

const CONNECT_PATH = "/api/auth/sign-in-methods/connect";
const RESULT_PARAMS = ["connected", "connect_error", "method"] as const;

/** What a connect came back with, from the page's address: an unknown reason reads as `failed`. */
type ConnectResult = { kind: "connected"; method: SignInMethod } | { kind: "refused"; error: ConnectError; method: SignInMethod | null };

function readConnectResult(search: string): ConnectResult | null {
  const params = new URLSearchParams(search);
  const connected = params.get("connected");
  if (isSignInMethod(connected)) return { kind: "connected", method: connected };
  if (!params.has("connect_error")) return null;
  const error = params.get("connect_error");
  const method = params.get("method");
  return { kind: "refused", error: isConnectError(error) ? error : "failed", method: isSignInMethod(method) ? method : null };
}

/** Removes the result from the address, so a reload doesn't show it again. */
function clearConnectResult() {
  const url = new URL(window.location.href);
  if (!RESULT_PARAMS.some((name) => url.searchParams.has(name))) return;
  for (const name of RESULT_PARAMS) url.searchParams.delete(name);
  rewriteAddress(`${url.pathname}${url.search}${url.hash}`);
}

type NoticeTone = "ok" | "info" | "warn" | "error";
const NOTICE_CLASSES: Record<NoticeTone, string> = {
  ok: "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
  info: "border-sky-500/40 bg-sky-500/10 text-sky-900 dark:text-sky-200",
  warn: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
};
const NOTICE_ICONS = { ok: CheckCircle2, info: Info, warn: TriangleAlert, error: TriangleAlert } as const;

/** Why a connect didn't connect `label`, and what to do about it. `host` is the broker's. */
function refusal(error: ConnectError, label: string, host: string): { tone: NoticeTone; text: ReactNode } {
  switch (error) {
    case "identity_own_person":
      // The broker's person of that method: it signed in on its own before. A sign-up that made no account released its
      // person, so it most likely made an r5d account, and the advice is for that account.
      return {
        tone: "warn",
        text: (
          <>
            This {label} account was set up as a separate account at {host}, so it can't be connected to this one: accounts are never merged. If you
            made an {PRODUCT_NAME} account with it and don't need it, delete that account first: sign in with {label}, delete it in{" "}
            <strong className="font-medium">Settings</strong>, then sign in to this account again and connect {label} here.
          </>
        ),
      };
    case "identity_linked":
      return { tone: "warn", text: `This ${label} account is a sign-in method of another ${PRODUCT_NAME} account, so it can't be connected to this one.` };
    case "method_taken":
      return { tone: "warn", text: `This account signs in with another ${label} account already. An account has one ${label} sign-in.` };
    case "other_person":
      return { tone: "warn", text: `You confirmed with a sign-in of another account, so ${label} wasn't connected. Confirm with one of this account's own methods.` };
    case "session_changed":
      return { tone: "warn", text: `Your sign-in at ${host} changed in this browser meanwhile, so ${label} wasn't connected. Try again.` };
    case "person_unknown":
    case "hint_invalid":
      return { tone: "warn", text: `${host} couldn't tell which account this is, so ${label} wasn't connected. Log out, sign in again, then connect ${label}.` };
    case "cancelled":
      return { tone: "info", text: `${label} wasn't connected: the sign-in was cancelled or didn't complete.` };
    case "unavailable":
      return { tone: "error", text: `${label} can't be connected right now. Try again in a moment.` };
    case "account_changed":
      return { tone: "warn", text: `This browser is signed in to another account now, so ${label} wasn't connected.` };
    case "failed":
      return { tone: "error", text: `${label} couldn't be connected. Try again.` };
  }
}

function ConnectNotice({ result, view, host, onDismiss }: { result: ConnectResult; view: SignInMethodsView | null; host: string; onDismiss: () => void }) {
  const label = result.method ? signInMethodLabel(result.method) : "That method";
  let tone: NoticeTone;
  let text: ReactNode;
  if (result.kind === "connected") {
    const connected = view?.methods.filter((entry) => entry.connected).map((entry) => entry.method) ?? [];
    tone = "ok";
    text = `${label} is connected. You can sign in with ${signInMethodList(connected.length ? connected : [result.method])} now.`;
  } else ({ tone, text } = refusal(result.error, label, host));
  const Icon = NOTICE_ICONS[tone];
  return (
    <div role={tone === "ok" || tone === "info" ? "status" : "alert"} className={cn("flex min-w-0 items-start gap-3 rounded-lg border py-2 pl-4 pr-1 text-sm", NOTICE_CLASSES[tone])}>
      <Icon aria-hidden className="mt-2.5 size-4 shrink-0 md:mt-2" />
      <p className="min-w-0 flex-1 py-1.5 leading-relaxed">{text}</p>
      <Button type="button" variant="ghost" size="icon" className={cn(TOUCH_ICON_BUTTON, "shrink-0")} aria-label="Dismiss" onClick={onDismiss}>
        <X aria-hidden className="size-4" />
      </Button>
    </div>
  );
}

/** A method's line under its name. */
function detail(entry: SignInMethodsView["methods"][number], view: SignInMethodsView, signedInWith: string | null, host: string): string {
  if (entry.connected) {
    if (!entry.offered) return `Not offered at ${host} now`;
    return signedInWith === entry.method ? "This browser signed in with it" : "Signs in to this account";
  }
  return view.connect ? "Not connected" : `Not connected · connect it at ${host}`;
}

export function SignInMethodsPage() {
  const session = authClient.useSession();
  // A connect's result: read once; the address is cleaned.
  const [result, setResult] = useState(() => readConnectResult(window.location.search));
  const [connecting, setConnecting] = useState<SignInMethod | null>(null);
  useEffect(() => clearConnectResult(), []);
  useEffect(() => {
    // Back from the broker without finishing, from the back-forward cache: the page shows again as it was.
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setConnecting(null);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  const connect = async (method: SignInMethod) => {
    setConnecting(method);
    try {
      const response = await confirmedFetch(CONNECT_PATH, { method: "POST", body: { method } });
      const answer = await readJsonResponse<{ location?: string; error?: string; code?: string }>(response, "Try again.");
      if (response.ok && answer.location) return window.location.assign(answer.location);
      // Without a confirmation the person stopped it themselves.
      if (answer.code !== CONFIRMATION_REQUIRED) toast.error(`${signInMethodLabel(method)} couldn't be connected`, answer.error ?? "Try again.");
    } catch (error) {
      toast.error(`${signInMethodLabel(method)} couldn't be connected`, error instanceof Error ? error.message : "Try again.");
    }
    setConnecting(null);
  };
  const view = session.data?.signInMethods ?? null;
  const signedInWith = session.data?.signIn?.method ?? null;
  const host = view ? new URL(view.manageUrl).host : `${PRODUCT_NAME}'s sign-in`;

  return (
    <SettingsPage
      title="Sign-in methods"
      description="Sign in to this account with any of these: they all open the same account."
      docs={{ page: "get-started/sign-in", anchor: "one-account-several-ways-to-sign-in" }}
    >
      {result ? <ConnectNotice result={result} view={view} host={host} onDismiss={() => setResult(null)} /> : null}
      <SettingsSection
        title="Google, Apple and GitHub"
        description={
          view?.connect
            ? `Connect opens ${host}, ${PRODUCT_NAME}'s sign-in: if it asks, confirm it's you with a method this account has, then sign in with the one to connect.`
            : undefined
        }
      >
        {session.isError ? (
          <ErrorState message="Could not load your sign-in methods." onRetry={() => void session.refetch()} />
        ) : session.isPending ? (
          <LoadingState label="Loading sign-in methods…" />
        ) : !view ? (
          <EmptyState>This account doesn't sign in through {PRODUCT_NAME}'s sign-in service, so it has no sign-in methods to connect here.</EmptyState>
        ) : (
          <div className="space-y-3">
            <ul aria-label="Sign-in methods" className="divide-y overflow-hidden rounded-lg border bg-card">
              {view.methods.map((entry) => (
                <li key={entry.method}>
                  <ListRow
                    leading={
                      <span aria-hidden className="flex size-9 items-center justify-center rounded-lg border bg-background">
                        <SignInMark mark={entry.method} className="size-4" />
                      </span>
                    }
                    title={entry.label}
                    badges={entry.connected ? <StatusBadge tone="ok">Connected</StatusBadge> : null}
                    subtitle={detail(entry, view, signedInWith, host)}
                    trailing={
                      !entry.connected && entry.offered && view.connect ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className={TOUCH_BUTTON}
                          disabled={connecting !== null}
                          aria-label={`Connect ${entry.label}`}
                          onClick={() => void connect(entry.method)}
                        >
                          {connecting === entry.method ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
                          Connect
                        </Button>
                      ) : null
                    }
                  />
                </li>
              ))}
            </ul>
            <div className="space-y-2 text-sm text-muted-foreground">
              {!view.complete ? <p>A method you connected somewhere else shows here after you next sign in.</p> : null}
              <p>
                A Google, Apple or GitHub account that has an {PRODUCT_NAME} account of its own can't be connected until that account is deleted, and a connected
                method can't be removed yet.
                Signing in with GitHub gives {PRODUCT_NAME} no access to your repositories: that is{" "}
                <Link to={APP_ROUTE_PATHS.settingsGit} className="font-medium text-primary underline-offset-4 hover:underline">
                  Settings → Git
                </Link>
                .
              </p>
              <p>
                <a href={view.manageUrl} className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
                  {view.connect ? `Your sign-in methods at ${host}` : `Connect a method at ${host}`}
                  <ExternalLink aria-hidden className="size-3.5" />
                </a>
              </p>
            </div>
          </div>
        )}
      </SettingsSection>
    </SettingsPage>
  );
}
