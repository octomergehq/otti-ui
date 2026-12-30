/**
 * The sign-in inside the iPhone app: "Continue with Google", "Continue with Apple" and "Continue with GitHub" (the
 * installation's ways to sign in, as the web sign-in pages offer them). A tap opens that sign-in in the system's
 * sign-in sheet, which closes by itself once the person signed in there, with the app signed in: the sign-in carries a
 * one-time code that the app redeems in its web view for this browser session, and the page reloads signed in. "Sign in
 * with a code" shows a code to approve on another device instead, and where the server has a sign-in for app review,
 * a field for its review code. The web app never shows its web sign-in or the landing page inside the app: sign-in
 * providers refuse sign-ins inside an app's web view.
 *
 * Holding the logo for a moment shows the app's prompt for another server (a self-hosted installation, or one to try a
 * change on).
 */
import { useEffect, useId, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { rewriteAddress } from "@/app/navigation/app-history";
import { Logo } from "@/bin-components/logo";
import { cn } from "@/lib/utils";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";
import { useHold } from "@/app/desktop/hold";
import { SignInMark, useSignInProviders } from "@/app/sign-in";
import { signInChoices, type SignInChoice } from "../../../shared/signup";
import { phone, phoneErrorText, type PhoneEvent, type PhoneSignIn as PhoneSignInState, type PhoneSignInOptions } from "./bridge";
import { LegalLinks } from "./legal-links";

/** The address's mark of a sign-in whose code the server refused (`app-sign-in=failed`), on the page the app was on. */
const FAILED_PARAM = "app-sign-in";

/** Whether the server sent the page here after refusing the app's sign-in code; and forgets that mark. */
function takeRefusedCode(): boolean {
  const url = new URL(window.location.href);
  if (url.searchParams.get(FAILED_PARAM) !== "failed") return false;
  url.searchParams.delete(FAILED_PARAM);
  rewriteAddress(`${url.pathname}${url.search}${url.hash}`);
  return true;
}

/** The logo; holding it shows the app's prompt for another server. */
function HeldLogo() {
  const { holding, props } = useHold(() => void phone?.chooseServer().catch(() => undefined));
  return (
    <button
      type="button"
      aria-label={`${PRODUCT_NAME}. Hold to change the server.`}
      className="mb-5 block cursor-default select-none rounded-md [-webkit-touch-callout:none] [touch-action:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-4"
      {...props}
    >
      <Logo className={cn("pointer-events-none h-10 w-auto transition-transform ease-linear", holding ? "scale-90 duration-[1500ms]" : "duration-200")} />
    </button>
  );
}

type Shown = PhoneSignInState | { state: "expired" } | { state: "refused" } | null;

/** The review code of app review, where the server has a sign-in for it: it approves this sign-in for the review
 * account, and the app collects it as any approval made on another device. */
function ReviewCode({ userCode }: { userCode: string }) {
  const id = useId();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ sending: boolean; error: string | null }>({ sending: false, error: null });
  const offered = useQuery({
    queryKey: ["auth", "device", "review"],
    queryFn: async () => {
      const response = await fetch("/api/auth/device/review", { credentials: "same-origin" });
      return response.ok && ((await response.json()) as { offered?: unknown }).offered === true;
    },
    retry: false,
  });
  if (!offered.data) return null;
  const send = async (event: FormEvent) => {
    event.preventDefault();
    setSent({ sending: true, error: null });
    try {
      const response = await fetch("/api/auth/device/review", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode, reviewCode: code }),
      });
      // Approved: the app collects it within a few seconds and loads the signed-in page.
      if (response.ok) return;
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
      setSent({ sending: false, error: typeof body?.error === "string" ? body.error : "Couldn't sign in" });
    } catch {
      setSent({ sending: false, error: "Couldn't reach the server" });
    }
  };
  return (
    <form className="space-y-2 border-t border-border pt-3" onSubmit={(event) => void send(event)}>
      <Label htmlFor={id}>App Review code</Label>
      <Input id={id} value={code} onChange={(event) => setCode(event.target.value)} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} />
      <Button type="submit" variant="outline" className="w-full" disabled={!code.trim() || sent.sending}>
        {sent.sending ? <Loader2 aria-hidden className="animate-spin" /> : null}
        Sign in
      </Button>
      {sent.error ? (
        <p role="alert" className="text-sm text-destructive">
          {sent.error}
        </p>
      ) : null}
    </form>
  );
}

/** Which sign-in is being opened: a provider's choice (its key), a code, or the installation's own choice. */
type Opening = string | "code" | "default" | null;
const choiceKey = (choice: SignInChoice) => `${choice.provider}:${choice.method ?? ""}`;

/** The app's sign-in, while this web view has no session. */
export function PhoneSignIn() {
  useDocumentTitle("Sign in");
  const [shown, setShown] = useState<Shown>(() => (takeRefusedCode() ? { state: "refused" } : null));
  const [opening, setOpening] = useState<Opening>(null);
  const providers = useSignInProviders();
  const choices = providers.data ? signInChoices(providers.data) : [];

  // A sign-in with a code is approved on another device: the app says so with an event.
  useEffect(() => {
    if (!phone) return;
    return phone.on((event: PhoneEvent) => {
      if (event.type === "sign-in") setShown(event.signIn.state === "cancelled" ? null : event.signIn);
    });
  }, []);

  const start = async (options: PhoneSignInOptions, which: Exclude<Opening, null>) => {
    if (!phone || opening) return;
    setOpening(which);
    setShown(null);
    try {
      const result = await phone.signIn(options);
      setShown(result.state === "cancelled" ? null : result);
    } catch (error) {
      setShown({ state: "failed", error: phoneErrorText(error) });
    } finally {
      setOpening(null);
    }
  };

  const elsewhere = shown?.state === "elsewhere" ? shown : null;
  const approved = shown?.state === "approved";
  return (
    <section className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-16 text-foreground">
      <div className="w-full max-w-[420px] rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <HeldLogo />
        <h1 className="text-balance text-2xl font-semibold leading-8 tracking-tight">Sign in to {PRODUCT_NAME}</h1>

        <div className="mt-5 space-y-4">
          {shown?.state === "refused" ? (
            <Callout tone="error" title="That sign-in didn't finish">
              Its sign-in was used already, expired, or was revoked. Sign in again.
            </Callout>
          ) : shown?.state === "expired" ? (
            <Callout tone="warn" title="The code expired">
              Nobody approved the sign-in in time. Sign in again.
            </Callout>
          ) : shown?.state === "failed" ? (
            <Callout tone="error" title="Couldn't sign in">
              {shown.error}
            </Callout>
          ) : null}
          {approved ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> Signed in. Opening {PRODUCT_NAME}…
            </div>
          ) : elsewhere ? (
            <div className="space-y-3" role="status">
              <p className="text-sm">
                On another device where you are signed in, open <span className="break-all font-medium">{elsewhere.verificationUri}</span> and enter this
                code.
              </p>
              <div className="select-all rounded-lg border border-border bg-muted/40 py-3 text-center font-mono text-2xl font-semibold tracking-[0.2em]">{elsewhere.userCode}</div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Waiting for the approval…
              </div>
              <ReviewCode userCode={elsewhere.userCode} />
              <Button type="button" variant="ghost" size="sm" onClick={() => void phone?.cancelSignIn().then(() => setShown(null))}>
                Cancel
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3">
                {choices.length ? (
                  choices.map((choice) => (
                    <Button
                      key={choiceKey(choice)}
                      type="button"
                      variant="outline"
                      disabled={opening !== null}
                      onClick={() => void start({ provider: choice.provider, method: choice.method }, choiceKey(choice))}
                      className="h-12 w-full justify-center gap-2.5 rounded-xl text-[15px]"
                    >
                      {opening === choiceKey(choice) ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <SignInMark mark={choice.mark} />}
                      Continue with {choice.label}
                    </Button>
                  ))
                ) : (
                  <Button type="button" className="h-12 w-full rounded-xl text-[15px]" disabled={opening !== null || providers.isPending} onClick={() => void start({}, "default")}>
                    {opening === "default" || providers.isPending ? <Loader2 className="animate-spin" /> : null}
                    Sign in
                  </Button>
                )}
              </div>
              <button
                type="button"
                disabled={opening !== null}
                onClick={() => void start({ code: true }, "code")}
                className="w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline disabled:opacity-50"
              >
                {opening === "code" ? "Getting a code…" : "Sign in with a code from another device"}
              </button>
              <LegalLinks />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
