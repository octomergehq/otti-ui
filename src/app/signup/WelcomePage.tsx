/**
 * /welcome: a newcomer signed in and chooses their handle. It is
 * prefilled with a free one made from their username at their sign-in
 * provider, else their email: from their name for an Apple Hide My
 * Email address, whose local part Apple makes up, and empty without a name.
 * It is checked as they type (shared/handles.ts, then the server).
 * Choosing it creates the account, named by their handle when their sign-in
 * reported no name: admitted at once by a team invitation or the provider's
 * open sign-up, otherwise on the waitlist (/waitlist). Works without a
 * session: the server keeps the verified sign-in behind a short-lived cookie.
 * Where the installation records the funnel's analytics, it also asks the
 * optional "How did you hear about r5d?": one
 * choice list, sent with the handle, that never holds the sign-up up.
 *
 * A sign-in r5d's broker has never seen comes straight here. Someone who
 * has an account and signed in another way by mistake chooses "Already have an
 * r5d account?": the sign-up ends, the broker releases the sign-in it made, and
 * they sign in to their account, landing on Settings → Sign-in methods, where
 * they can connect this method.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@richie-router/react";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { authClient } from "@/platform-lib/auth-client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { cn } from "@/lib/utils";
import { HANDLE_HINT, HANDLE_MAX_LENGTH, parseHandle } from "../../../shared/handles";
import { HEARD_FROM, type HeardFrom } from "../../../shared/analytics";
import { isAppleRelayAddress, signInChooserUrl, type HandleCheck, type PendingSignUpView } from "../../../shared/signup";
import { NextSteps, PersonSummary, SignInAgain, SignUpFrame, SignUpLoading } from "./signup-ui";
import { isGone, signUpApi, SignUpRequestError } from "./signup-api";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";

type Availability = { state: "idle" } | { state: "checking" } | { state: "checked"; check: HandleCheck } | { state: "unknown" };

/** The handle's state as typed: the rules first, then whether it's free (asked 300 ms after the last keystroke). */
function useHandleAvailability(value: string, enabled: boolean): Availability {
  const handle = parseHandle(value);
  const [availability, setAvailability] = useState<Availability>({ state: "idle" });
  useEffect(() => {
    if (!enabled || !handle) {
      setAvailability({ state: "idle" });
      return;
    }
    setAvailability({ state: "checking" });
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      signUpApi
        .checkHandle(handle, controller.signal)
        .then((check) => setAvailability({ state: "checked", check }))
        .catch(() => {
          if (!controller.signal.aborted) setAvailability({ state: "unknown" });
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [handle, enabled]);
  return availability;
}

/** What happens after Continue, where it isn't simply that the app opens: an invitation to accept, or the waitlist. An
 * invitation adds nothing to an open sign-up; where billing is on, accepting one from a team with the Team plan covers
 * them without a plan of their own. */
function nextSteps(view: PendingSignUpView) {
  switch (view.next) {
    case "invitation":
      return [
        view.billing ? (
          <>
            <strong>A team invited you.</strong> If it has the Team plan, accepting its invitation on the Teams page covers you, without a plan of your own.
          </>
        ) : (
          <>
            <strong>A team invited you.</strong> Accept its invitation on the Teams page.
          </>
        ),
      ];
    case "open":
    case "closed":
      return [];
    default:
      // The waitlist: that they'll be on it and get an invite, not how admission or signing in works.
      return [
        <>
          <strong>You'll join the waitlist.</strong> Expect an invite soon.
        </>,
      ];
  }
}

export function WelcomePage() {
  useDocumentTitle("Sign up");
  const navigate = useNavigate();
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const pending = useQuery({
    queryKey: ["signup", "pending"],
    queryFn: signUpApi.pending,
    enabled: !session.isPending && !signedIn,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? pending.data?.handle ?? "";
  const valid = parseHandle(value);
  const availability = useHandleAvailability(value, pending.isSuccess);
  const [submitError, setSubmitError] = useState<{ message: string; code?: string } | null>(null);
  const [heardFrom, setHeardFrom] = useState<HeardFrom | "">("");
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const heardFromId = useId();
  const complete = useMutation({
    mutationFn: (choice: { handle: string; heardFrom: HeardFrom | null }) => signUpApi.complete(choice.handle, choice.heardFrom),
    // A full load: an admitted account now has a session, and the app starts with it.
    onSuccess: (result) => window.location.assign(result.location),
    onError: (error) => {
      setSubmitError({
        message: error instanceof Error ? error.message : "Could not finish signing up. Please try again.",
        code: error instanceof SignUpRequestError ? error.code : undefined,
      });
      inputRef.current?.focus();
    },
  });
  // "Already have an r5d account?": ends the sign-up, then signs in to that account.
  const cancel = useMutation({ mutationFn: signUpApi.cancel, onSuccess: (result) => window.location.assign(result.location) });

  // Signed in already: there is nothing to sign up for.
  useEffect(() => {
    if (signedIn) navigate({ to: APP_ROUTE_PATHS.home, replace: true });
  }, [signedIn, navigate]);

  if (session.isPending || signedIn || pending.isPending) return <SignUpLoading label="Loading your sign-up" />;

  const expired = isGone(pending.error) || (complete.error instanceof SignUpRequestError && complete.error.status === 404);
  if (expired || !pending.data) {
    return (
      <SignUpFrame
        eyebrow="Sign up"
        title="This sign-up has expired"
        lead={expired ? "Choosing a handle has to happen within 30 minutes of signing in, and only once. Sign in again to continue." : undefined}
      >
        {!expired ? (
          <Callout tone="error" title="Couldn't load your sign-up">
            {pending.error instanceof Error ? pending.error.message : "Please try again."}
          </Callout>
        ) : null}
        <SignInAgain />
      </SignUpFrame>
    );
  }

  const view = pending.data;
  const closed = view.next === "closed";
  const taken = availability.state === "checked" && !availability.check.available;
  const leaving = cancel.isPending || cancel.isSuccess;
  const canSubmit = Boolean(valid) && !taken && !closed && !complete.isPending && !complete.isSuccess && !leaving;
  // Through r5d's broker, whose methods an existing account can connect (a provider without methods is one way in).
  const offersExisting = view.signIn.provider.methods.length > 0;
  // A sign-in without a name (Apple shares it only at the first consent) is greeted without one; the handle names the account.
  const firstName = view.name ? view.name.trim().split(/\s+/)[0] || view.name : null;
  const relay = isAppleRelayAddress(view.email);
  const signedInAs = view.username ? `Signed in with ${view.signIn.label} as ${view.username}` : `Signed in with ${view.signIn.label}`;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || !canSubmit) return;
    setSubmitError(null);
    complete.mutate({ handle: valid, heardFrom: view.asksHeardFrom && heardFrom ? heardFrom : null });
  };

  const status = !value ? null : !valid ? (
    <span className="flex items-start gap-1.5 text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {HANDLE_HINT}
    </span>
  ) : availability.state === "checking" ? (
    <span className="flex items-center gap-1.5 text-muted-foreground">
      <Loader2 aria-hidden className="size-4 animate-spin" />
      Checking @{valid}…
    </span>
  ) : availability.state === "checked" ? (
    availability.check.available ? (
      <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
        <CircleCheck aria-hidden className="size-4 shrink-0" />@{valid} is available.
      </span>
    ) : (
      <span className="flex items-start gap-1.5 text-destructive">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        {availability.check.message ?? `@${valid} is taken.`}
      </span>
    )
  ) : null;

  return (
    <SignUpFrame
      eyebrow={`Welcome to ${PRODUCT_NAME}`}
      title={firstName ? `Choose your handle, ${firstName}` : "Choose your handle"}
      lead={`Your handle is how people find you on ${PRODUCT_NAME}: in team invitations, on team pages and in shared sessions.`}
    >
      <PersonSummary
        name={view.name ?? view.email}
        image={view.image}
        details={[
          ...(view.name ? [view.email] : []),
          signedInAs,
          ...(relay ? [`Apple's Hide My Email: Apple forwards ${PRODUCT_NAME}'s emails to your own address.`] : []),
        ]}
      />

      {offersExisting ? (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            Already have an {PRODUCT_NAME} account?{" "}
            <button
              type="button"
              onClick={() => cancel.mutate()}
              disabled={leaving || complete.isPending || complete.isSuccess}
              className="inline-flex items-center gap-1.5 font-medium text-foreground underline underline-offset-4 disabled:cursor-default disabled:opacity-70"
            >
              Sign in to it instead
              {leaving ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : null}
            </button>
            , then add {view.signIn.label} to it in Settings.
          </p>
          {cancel.error ? (
            <p role="alert" className="text-destructive">
              Couldn't end this sign-up. Try again.
            </p>
          ) : null}
        </div>
      ) : null}

      <form className="space-y-3 border-t border-border pt-6" onSubmit={onSubmit} noValidate>
        <Label htmlFor={inputId} className="text-sm font-semibold">
          Handle
        </Label>
        <InputGroup className="h-11 md:h-10">
          <InputGroupAddon>@</InputGroupAddon>
          <InputGroupInput
            id={inputId}
            ref={inputRef}
            name="handle"
            value={value}
            onChange={(event) => {
              setTyped(event.target.value.replace(/^@/, ""));
              setSubmitError(null);
            }}
            maxLength={HANDLE_MAX_LENGTH + 1}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            aria-invalid={Boolean(value) && (!valid || taken)}
            aria-describedby={`${inputId}-status ${inputId}-hint`}
            disabled={closed || complete.isPending || complete.isSuccess || leaving}
            className="text-base"
          />
        </InputGroup>
        <div id={`${inputId}-status`} role="status" aria-live="polite" className="min-h-5 text-sm">
          {status}
        </div>
        <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
          {/* An invalid handle's status line shows the rules already. */}
          {value && !valid ? "You can change it later." : `${HANDLE_HINT} You can change it later.`}
        </p>

        {submitError && !expired ? (
          <div role="alert" className="space-y-2 text-sm text-destructive">
            <p>{submitError.message}</p>
            {/* Another account has this email: the person signs in with the method that account uses. */}
            {submitError.code === "email_in_use" ? (
              <a href={signInChooserUrl()} className="font-medium text-foreground underline underline-offset-4">
                Sign in with another method
              </a>
            ) : null}
          </div>
        ) : null}

        {/* Optional, and never in the way: no answer is fine, and nothing is asked or checked until Continue. */}
        {view.asksHeardFrom && !closed ? (
          <div className="space-y-2 pt-3">
            <Label htmlFor={heardFromId} className="text-sm font-semibold">
              How did you hear about {PRODUCT_NAME}? <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <select
              id={heardFromId}
              name="heardFrom"
              value={heardFrom}
              onChange={(event) => setHeardFrom(event.target.value as HeardFrom | "")}
              disabled={complete.isPending || complete.isSuccess}
              className="h-11 w-full rounded-md border bg-background px-3 text-base md:h-10 md:text-sm"
            >
              <option value="">Choose…</option>
              {HEARD_FROM.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {closed ? (
          <Callout tone="warn" title="Sign-up needs an invitation">
            Only people a team invites can sign up here. Ask a team admin to invite {view.email}, then sign in again.
          </Callout>
        ) : nextSteps(view).length ? (
          <div className="pt-3">
            <NextSteps steps={nextSteps(view)} />
          </div>
        ) : null}

        <div className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-end">
          <Button type="submit" disabled={!canSubmit} className={cn("min-h-11 md:min-h-9", "sm:min-w-44")}>
            {complete.isPending || complete.isSuccess ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {view.next === "waitlist" ? "Join the waitlist" : "Continue"}
          </Button>
        </div>
      </form>
    </SignUpFrame>
  );
}
