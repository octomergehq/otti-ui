/**
 * /signin: every way to sign in, a button each: "Continue with
 * Google", "Continue with Apple" and "Continue with GitHub" for r5d's broker,
 * one per other provider. /api/auth/login sends a sign-in here when there are
 * several ways and the sign-in named none (the navbar's, the device page's, an
 * admission email's); each button signs in that way and returns to
 * `returnTo`. Works without a session. The look is one centred card, and in it
 * one centred column: the mark, the heading, a line under it and the buttons.
 * Where the edition has the landing page, that line is the product's selling
 * points, one at a time, and elsewhere the tagline (SignInPoints.tsx). The
 * landing page's links name where the visit came from (`from`, `ref` and
 * campaign tags): the buttons pass them on to the sign-in, and
 * the address bar drops them once the page has loaded.
 */
import { useEffect, useState } from "react";
import { useDocumentTitle } from "@/app/document-title";
import { rewriteAddress } from "@/app/navigation/app-history";
import { Button } from "@/components/ui/button";
import { Logo } from "@/bin-components/logo";
import { authClient } from "@/platform-lib/auth-client";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { SignInButtons, useSignInProviders } from "@/app/sign-in";
import { signInChoices } from "../../../shared/signup";
import { ATTRIBUTION_PARAMS, attributionOf, type Attribution } from "../../../shared/attribution";
import { SignUpLoading } from "./signup-ui";
import { SignInPoints } from "./SignInPoints";
import { PRODUCT_NAME } from "@/app/product-name";
import { cn } from "@/lib/utils";

/** Where to return after signing in: a path of this origin, `/` otherwise (the server checks it again). */
function returnDestination(): string {
  if (typeof window === "undefined") return "/";
  const value = new URLSearchParams(window.location.search).get("returnTo");
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  try {
    return new URL(value, window.location.origin).origin === window.location.origin ? value : "/";
  } catch {
    return "/";
  }
}

/**
 * Where the card stands from a tablet up: in the middle of the first screen, a little above centre. The layout around
 * the page (RootLayout's first fold, src/routes/-pages.tsx) is one screen tall and keeps 8rem of it as padding, and
 * below `md` another 3rem for the top bar, which takes room there. On a phone, and in a window too low for it, the
 * card starts under the top bar. The screen is measured with the browser's bars showing (`svh`), so the card doesn't
 * move when a tablet's browser hides them on scroll.
 */
const FIRST_SCREEN = "sm:min-h-[calc(100svh-11rem)] md:min-h-[calc(100svh-8rem)]";

export function SignInPage() {
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const providers = useSignInProviders();
  const [returnTo] = useState(returnDestination);
  const [attribution] = useState<Attribution>(() => (typeof window === "undefined" ? {} : attributionOf(new URLSearchParams(window.location.search))));

  // Once the ways to sign in have loaded (their request carried the address), the address keeps only returnTo.
  useEffect(() => {
    if (!providers.isSuccess) return;
    const url = new URL(window.location.href);
    if (!ATTRIBUTION_PARAMS.some((name) => url.searchParams.has(name))) return;
    for (const name of ATTRIBUTION_PARAMS) url.searchParams.delete(name);
    rewriteAddress(`${url.pathname}${url.search}${url.hash}`);
  }, [providers.isSuccess]);

  // Signed in already: go where the sign-in would have led.
  useEffect(() => {
    if (signedIn) window.location.replace(returnTo);
  }, [signedIn, returnTo]);

  useDocumentTitle("Sign in");

  if (session.isPending || signedIn || providers.isPending) return <SignUpLoading label="Loading sign-in" className={FIRST_SCREEN} />;

  const choices = providers.data ? signInChoices(providers.data) : [];
  return (
    <section className={cn("flex flex-1 items-start justify-center py-6 sm:items-center sm:py-16", FIRST_SCREEN)}>
      <div className="w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-8">
        <Logo className="mx-auto mb-5 h-10 w-auto" />
        <h1 className="text-balance text-2xl font-semibold leading-8 tracking-tight">Sign in to {PRODUCT_NAME}</h1>
        <SignInPoints />
        {!choices.length ? (
          <div className="mt-6 space-y-2.5 text-left">
            <Callout tone="error" title="Couldn't load how to sign in">
              {providers.error instanceof Error ? providers.error.message : "Please try again."}
            </Callout>
            {/* In the buttons' place, in their shape. */}
            <Button type="button" variant="outline" className="h-12 w-full cursor-pointer rounded-xl text-[15px]" onClick={() => void providers.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <SignInButtons returnTo={returnTo} attribution={attribution} className="mt-6 gap-2.5" />
        )}
      </div>
    </section>
  );
}
