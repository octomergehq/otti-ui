/**
 * The page that authorizes the desktop app (`/auth/desktop/:requestId`). The person clicked Sign in in the app, which
 * opened this page in their browser: one question, and no code to compare. Signed out, the browser signs in first and
 * comes back here (src/app/sign-in-return.ts).
 *
 * Authorizing sends the browser to the app, at an address on this computer that the app gave the server when it started
 * the sign-in. What the browser takes there completes it, so a link that somebody else sent signs nobody in: their app
 * doesn't run on this computer. The app then sends the browser back here, where the page says that it's done.
 *
 * It gives the app Full access, so a browser session that signed in a while ago confirms it's the person first
 * (src/app/recent-sign-in.tsx). They clicked Authorize by then, so the page goes on by itself afterwards.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { api, client } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignIn, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { SHOW_APP_LINK } from "@/app/desktop/links";
import { useDocumentTitle } from "@/app/document-title";
import { PRODUCT_NAME } from "@/app/product-name";
import { Logo } from "@/bin-components/logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import { authClient } from "@/platform-lib/auth-client";

/** What the page finishes once the person is back from confirming it's them: authorizing this sign-in. */
const RESUME = "desktop-sign-in";
/** How often the page looks whether the app has collected an authorized sign-in. */
const COLLECTED_POLL_MS = 1_500;

function Card({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-8">
        <Logo className="mx-auto mb-5 h-10 w-auto" />
        <h1 className="text-balance text-2xl font-semibold leading-8 tracking-tight">{title}</h1>
        {children}
      </div>
    </main>
  );
}

/** The way back to the app, whose window usually comes to the front by itself. */
function OpenApp() {
  return (
    <Button asChild className="mt-6 h-11 w-full">
      <a href={SHOW_APP_LINK}>Open {PRODUCT_NAME}</a>
    </Button>
  );
}

export function DesktopAuthorizationPage({ requestId }: { requestId: string }) {
  useDocumentTitle("Authorize the desktop app");
  const user = authClient.useSession().data?.user;
  const { recent } = useRecentSignIn();
  const query = api.authDesktopSignInGet.useQuery({
    queryKey: ["authDesktopSignIn", requestId],
    queryData: { params: { requestId } },
    enabled: !!user,
    retry: false,
    staleTime: Infinity,
    refetchInterval: ({ state }) => (state.data?.status === 200 && state.data.payload.status === "approved" ? COLLECTED_POLL_MS : false),
  });
  const signIn = query.data?.status === 200 ? query.data.payload : null;
  const waits = signIn?.status === "pending" || signIn?.status === "approved";
  /** The decision under way: until the browser has left for the app. */
  const [deciding, setDeciding] = useState<"approve" | "deny" | null>(null);
  useReloadHold(deciding && "leaving");
  const [error, setError] = useState<string | null>(null);

  // Back from the app's address through the browser's Back: the page that left can be used again, or is done.
  const { refetch } = query;
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setDeciding(null);
      void refetch();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [refetch]);

  const decide = async (decision: "approve" | "deny") => {
    if (deciding) return;
    const confirm = () => askForRecentSignIn({ what: "authorize the desktop app", resume: `${RESUME}:${requestId}` });
    if (decision === "approve" && !recent) return confirm();
    setError(null);
    setDeciding(decision);
    try {
      const call = decision === "approve" ? client.authDesktopSignInApprove : client.authDesktopSignInDeny;
      const { payload } = await call({ params: { requestId }, body: {} });
      window.location.assign(payload.redirectTo);
    } catch (failure) {
      setDeciding(null);
      const code = apiErrorCode(failure);
      if (isRecentSignInRefusal(code)) confirm();
      else if (code === "desktop_sign_in_ended") void refetch();
      else setError(apiErrorMessage(failure, "That didn't work. Try again."));
    }
  };
  useResumeAfterRecentSignIn(waits ? RESUME : null, (id) => {
    if (id === requestId) void decide("approve");
  });

  if (!user || query.isPending)
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-background">
        <Loader2 aria-label="Loading" className="size-8 animate-spin text-muted-foreground" />
      </main>
    );

  if (signIn?.status === "consumed")
    return (
      <Card title="You're signed in">
        <OpenApp />
      </Card>
    );
  if (signIn?.status === "denied") return <Card title="The desktop app wasn't authorized" />;
  if (!signIn && apiErrorCode(query.error) !== "desktop_sign_in_ended")
    return (
      <Card title="Couldn't load this sign-in">
        <p role="alert" className="mt-2 text-muted-foreground">
          {apiErrorMessage(query.error, "Try again.")}
        </p>
        <Button className="mt-6 h-11 w-full" onClick={() => void refetch()}>
          Try again
        </Button>
      </Card>
    );
  if (!signIn || !waits)
    return (
      <Card title="This sign-in has ended">
        <p className="mt-2 text-muted-foreground">Sign in again in the desktop app.</p>
        <OpenApp />
      </Card>
    );

  // Authorized, and the app hasn't collected it: it does so within moments, unless the browser didn't reach it.
  const collecting = signIn.status === "approved" && deciding === null;
  return (
    <Card title={collecting ? "Signing in…" : `Authorize the ${PRODUCT_NAME} desktop app?`}>
      {collecting ? (
        <Button variant="outline" className="mt-6 h-11 w-full" onClick={() => void decide("approve")}>
          Try again
        </Button>
      ) : (
        <>
          <p className="mt-2 text-pretty text-muted-foreground">
            The app on <span className="break-words font-medium text-foreground">{signIn.deviceName}</span> gets full access to your account
            {signIn.agents ? " and can run your coding agents there" : ""}.
          </p>
          <div className="mt-6 flex min-w-0 items-center gap-3 rounded-lg border border-border bg-muted/30 p-3 text-left">
            <Avatar className="size-9">
              {user.image ? <AvatarImage src={user.image} alt="" className="object-cover" /> : null}
              <AvatarFallback className="text-sm font-semibold uppercase text-muted-foreground">{user.name.slice(0, 1)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium">{user.name}</p>
              <p className="truncate text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <div className="mt-6 grid gap-2.5">
            <Button className="h-11" disabled={deciding !== null} onClick={() => void decide("approve")}>
              {deciding === "approve" ? <Loader2 className="animate-spin" /> : null}
              Authorize
            </Button>
            <Button variant="outline" className="h-11" disabled={deciding !== null} onClick={() => void decide("deny")}>
              {deciding === "deny" ? <Loader2 className="animate-spin" /> : null}
              Cancel
            </Button>
          </div>
        </>
      )}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
