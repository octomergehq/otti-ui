/**
 * Signing in. The installation's
 * sign-in providers come from `GET /api/auth/providers`, each with the methods
 * it offers now: r5d's broker offers Google, Apple and GitHub, a button each,
 * which sends the broker the hint `method`; another provider is one button. A
 * sign-in starts at /api/auth/login, which signs in through the provider and
 * method it names, otherwise through the installation's only way to sign in,
 * or opens the /signin chooser when there are several. Accounts return to `/`,
 * which opens the setup checklist while it is due and the new-chat
 * composer otherwise, or to `returnTo` (a launch link returns to its
 * confirmation dialog).
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { cn } from "@/lib/utils";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import { readJsonResponse } from "../../shared/http-response";
import { signInChoices, signInUrl, type SignInChoice, type SignInProvidersView, type SignInProviderView } from "../../shared/signup";
import type { Attribution } from "../../shared/attribution";

/** The installation's sign-in providers, in the order the sign-in pages list them; read once per page load, when `enabled` (signed out). */
export function useSignInProviders(enabled = true) {
  return useQuery({
    queryKey: ["auth", "providers"],
    queryFn: async (): Promise<SignInProviderView[]> => {
      const response = await fetch("/api/auth/providers", { credentials: "same-origin" });
      const body = await readJsonResponse<SignInProvidersView & { error?: string }>(response, "Could not read how to sign in");
      if (!response.ok) throw new Error(body.error ?? "Could not read how to sign in");
      return body.providers;
    },
    enabled,
    staleTime: Infinity,
    retry: 1,
  });
}

/** The way a sign-in button goes without asking: the only one the installation offers. */
export function onlySignInChoice(providers: readonly SignInProviderView[] | undefined): SignInChoice | null {
  const choices = providers ? signInChoices(providers) : [];
  return choices.length === 1 ? choices[0]! : null;
}

/** "Sign in with GitHub" for the only way to sign in; "Sign in" when there are several (the chooser follows) or while they load. */
export function signInLabel(providers: readonly SignInProviderView[] | undefined): string {
  const only = onlySignInChoice(providers);
  return only ? `Sign in with ${only.label}` : "Sign in";
}

/** The marks of r5d's broker's sign-in methods (simple-icons, CC0; Google's own colours). */
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden focusable="false" className={className}>
      <path fill="#4285F4" d="M23 12.245c0-.905-.075-1.565-.236-2.25h-10.54v4.083h6.186c-.124 1.014-.797 2.542-2.294 3.569l-.021.136 3.332 2.53.23.022C21.779 18.417 23 15.593 23 12.245z" />
      <path fill="#34A853" d="M12.225 23c3.03 0 5.574-.978 7.433-2.665l-3.542-2.688c-.948.648-2.22 1.1-3.891 1.1a6.745 6.745 0 01-6.386-4.572l-.132.011-3.465 2.628-.045.124C4.043 20.531 7.835 23 12.225 23z" />
      <path fill="#FBBC05" d="M5.84 14.175A6.65 6.65 0 015.463 12c0-.758.138-1.491.361-2.175l-.006-.147-3.508-2.67-.115.054A10.831 10.831 0 001 12c0 1.772.436 3.447 1.197 4.938l3.642-2.763z" />
      <path fill="#EB4335" d="M12.225 5.253c2.108 0 3.529.892 4.34 1.638l3.167-3.031C17.787 2.088 15.255 1 12.225 1 7.834 1 4.043 3.469 2.197 7.062l3.63 2.763a6.77 6.77 0 016.398-4.572z" />
    </svg>
  );
}

function AppleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden focusable="false" fill="currentColor" className={className}>
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden focusable="false" fill="currentColor" className={className}>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

/** A sign-in method's mark (`SignInChoice.mark`): Google's, Apple's or GitHub's, a generic one for another provider. */
export function SignInMark({ mark, className }: { mark: string | null | undefined; className?: string }) {
  const size = cn("size-4 shrink-0", className);
  if (mark === "google") return <GoogleMark className={size} />;
  if (mark === "apple") return <AppleMark className={size} />;
  if (mark === "github") return <GitHubMark className={size} />;
  return <LogIn aria-hidden className={size} />;
}

/**
 * The sign-in action: a full navigation to /api/auth/login that returns to
 * `returnTo`, through the choice given (a provider and its method), else as
 * the installation's sign-in does. `pending` holds the choice being opened
 * until the page goes, and clears when the browser shows the page again from
 * its back-forward cache. `attribution` is where the visit came from, which
 * the sign-in's analytics attempt records.
 */
export function useSignIn(returnTo: string = APP_ROUTE_PATHS.home, attribution?: Attribution) {
  const [pending, setPending] = useState<{ choice: SignInChoice | null } | null>(null);
  useReloadHold(pending !== null && "leaving");
  const [error, setError] = useState("");
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(null);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  const signIn = (choice: SignInChoice | null = null) => {
    setError("");
    setPending({ choice });
    try {
      window.location.assign(signInUrl({ provider: choice?.provider, method: choice?.method, returnTo, attribution }));
    } catch (caught) {
      setPending(null);
      setError(caught instanceof Error ? caught.message : "Couldn't start signing in");
    }
  };
  /** Whether `choice` is the one being opened. */
  const opening = (choice: SignInChoice) => pending?.choice?.provider === choice.provider && pending.choice.method === choice.method;
  return { signIn, pending: pending !== null, opening, error };
}

/**
 * One button per way to sign in: "Continue with Google", "Continue with
 * Apple" and "Continue with GitHub" for r5d's broker, one per other provider,
 * all equal. While the providers load, or if they can't be read, one "Sign in"
 * button lets /api/auth/login choose. `before` runs first, such as saving a
 * draft the sign-in returns to.
 */
export function SignInButtons({
  returnTo,
  attribution,
  before,
  className,
  buttonClassName,
  fallbackLabel = "Sign in",
}: {
  returnTo?: string;
  /** Where the visit came from, passed on to the sign-in (the /signin page's link carried it). */
  attribution?: Attribution;
  before?: () => Promise<void> | void;
  className?: string;
  buttonClassName?: string;
  fallbackLabel?: string;
}) {
  const providers = useSignInProviders();
  const { signIn, pending, opening, error } = useSignIn(returnTo, attribution);
  const choices = providers.data ? signInChoices(providers.data) : [];
  const choose = async (choice: SignInChoice | null) => {
    await before?.();
    signIn(choice);
  };
  return (
    <div>
      <div className={cn("flex flex-col gap-3", className)}>
        {choices.length ? (
          choices.map((choice) => (
            <Button
              key={`${choice.provider}:${choice.method ?? ""}`}
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => void choose(choice)}
              className={cn("h-12 w-full cursor-pointer justify-center gap-2.5 rounded-xl text-[15px]", buttonClassName)}
            >
              {opening(choice) ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <SignInMark mark={choice.mark} />}
              {opening(choice) ? `Opening ${choice.label}…` : `Continue with ${choice.label}`}
            </Button>
          ))
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => void choose(null)}
            className={cn("h-12 w-full cursor-pointer justify-center gap-2.5 rounded-xl text-[15px]", buttonClassName)}
          >
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <SignInMark mark={null} />}
            {fallbackLabel}
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
