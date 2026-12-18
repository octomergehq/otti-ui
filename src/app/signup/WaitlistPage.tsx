/**
 * /waitlist: a waiting person signed in, or just chose their handle.
 * They have no session; the server shows them their own entry for an hour
 * after they signed in, in this browser. Signing in again leads back here
 * until an administrator admits them, or a team invitation does, so their
 * waiting entry offers no sign-in, and neither does the navbar here
 * (`RootLayout`). The page tells them only that they're on the waitlist and
 * to expect an invite soon, by email where the installation sends mail.
 * It reads the entry again when the window regains focus: once
 * they're admitted it says "You're in", with a sign-in button.
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@richie-router/react";
import { authClient } from "@/platform-lib/auth-client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { PersonSummary, SignInAgain, SignUpFrame, SignUpLoading } from "./signup-ui";
import { isGone, signUpApi } from "./signup-api";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";

export function WaitlistPage() {
  useDocumentTitle("Waitlist");
  const navigate = useNavigate();
  const session = authClient.useSession();
  const signedIn = Boolean(session.data);
  const entry = useQuery({
    queryKey: ["signup", "waitlist"],
    queryFn: signUpApi.waitlist,
    enabled: !session.isPending && !signedIn,
    retry: false,
    // Admission comes at any moment, and the page has no sign-in to check it
    // with: the entry is never fresh (not the app's five minutes), so the
    // window regaining focus always reads it again.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  // Signed in: admitted, so the app is open to them.
  useEffect(() => {
    if (signedIn) navigate({ to: APP_ROUTE_PATHS.home, replace: true });
  }, [signedIn, navigate]);

  if (session.isPending || signedIn || entry.isPending) return <SignUpLoading label="Loading the waitlist" />;

  if (!entry.data) {
    return (
      <SignUpFrame eyebrow="Waitlist" title={`The ${PRODUCT_NAME} waitlist`} lead="Sign in to see your place on the waitlist.">
        {!isGone(entry.error) ? (
          <Callout tone="error" title="Couldn't load your waitlist entry">
            {entry.error instanceof Error ? entry.error.message : "Please try again."}
          </Callout>
        ) : null}
        <SignInAgain />
      </SignUpFrame>
    );
  }

  const view = entry.data;
  if (view.state === "admitted") {
    // Signing in again goes the way they signed in in this browser: its provider and method.
    const signIn = view.signIn ? `Sign in with ${view.signIn.label}` : "Sign in";
    return (
      <SignUpFrame eyebrow="Waitlist" title="You're in" lead={`Your ${PRODUCT_NAME} account @${view.handle} is ready. ${signIn} to start.`}>
        <PersonSummary name={view.name} image={view.image} details={[`@${view.handle}`, view.email]} />
        <SignInAgain label={signIn} signIn={view.signIn} />
      </SignUpFrame>
    );
  }

  return (
    <SignUpFrame
      eyebrow="Waitlist"
      title="You're on the waitlist"
      lead={
        // Without mail (an installation that sends none) there is no address to promise.
        view.admissionEmail ? (
          <>
            Expect an invite soon. We'll email it to <span className="break-words font-medium text-foreground">{view.email}</span>.
          </>
        ) : (
          "Expect an invite soon."
        )
      }
    >
      <PersonSummary name={view.name} image={view.image} details={[`@${view.handle}`]} />
    </SignUpFrame>
  );
}
