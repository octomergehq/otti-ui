import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "@richie-router/react";
import { AlertCircle, Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { rewriteAddress } from "@/app/navigation/app-history";
import { authClient } from "@/platform-lib/auth-client";
import { onlySignInChoice, signInLabel, SignInMark, useSignIn, useSignInProviders } from "@/app/sign-in";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { decodeLaunchPayload, launchPayloadFromQuery, launchRemoteOf, LaunchLinkError } from "../../../shared/launch-link";
import { clearLaunchLink, readLaunchLink, storeLaunchLink, type StoredLaunchLink } from "./launch-storage";
import { LaunchDialog } from "./launch-dialog";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";

type LinkState = { status: "reading" } | { status: "ready"; link: StoredLaunchLink } | { status: "empty" } | { status: "error"; message: string };

/**
 * `/launch`: reads a launch link from the URL fragment (or readable
 * query parameters), keeps it in sessionStorage, removes it from the address
 * bar, and shows the confirmation dialog. A signed-out visitor signs in first
 * and returns here; the link waits in sessionStorage meanwhile.
 */
export function LaunchPage() {
  useDocumentTitle("Launch link");
  const session = authClient.useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<LinkState>({ status: "reading" });
  const mounted = useRef(true);
  const read = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Runs when the page opens and when another link arrives in this tab (a
  // fragment change keeps the page mounted). It reads the address bar itself:
  // once the link is stored, history.replaceState leaves only /launch there,
  // without a router navigation whose re-render would read the link again,
  // so the link's result (including a refusal) stays on screen.
  useEffect(() => {
    const hash = window.location.hash;
    const search = new URLSearchParams(window.location.search);
    const fromAddressBar = hash.length > 1 || [...search.keys()].length > 0;
    if (!fromAddressBar && read.current) return;
    read.current = true;
    void (async () => {
      let next: LinkState;
      try {
        const payload = hash.length > 1 ? await decodeLaunchPayload(hash) : launchPayloadFromQuery(search);
        const link = payload ? storeLaunchLink(payload) : readLaunchLink();
        next = link ? { status: "ready", link } : { status: "empty" };
      } catch (error) {
        // A reload must not bring back an older link in place of this one.
        if (fromAddressBar) clearLaunchLink();
        next = { status: "error", message: error instanceof LaunchLinkError ? error.message : "The launch link could not be read" };
      }
      // The payload stays in sessionStorage; the address bar keeps only /launch.
      if (fromAddressBar && window.location.pathname === APP_ROUTE_PATHS.launch)
        rewriteAddress(APP_ROUTE_PATHS.launch);
      if (mounted.current) setState(next);
    })();
  }, [location.href]);

  if (session.isPending || state.status === "reading") {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (state.status === "error" || state.status === "empty") {
    return (
      <div className="mx-auto mt-16 w-full max-w-lg rounded-xl border p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <div className="space-y-2">
            <h1 className="text-lg font-semibold">{state.status === "error" ? "This launch link can't be used" : "No launch link to check"}</h1>
            <p className="text-sm text-muted-foreground">
              {state.status === "error" ? state.message : "Open a launch link from your tracker, or start a new chat instead."}
            </p>
            <Button variant="outline" size="sm" onClick={() => void navigate({ to: session.data ? APP_ROUTE_PATHS.newChat : APP_ROUTE_PATHS.home })}>
              {session.data ? "New chat" : "Home"}
            </Button>
          </div>
        </div>
      </div>
    );
  }
  if (!session.data) return <SignedOutLaunch link={state.link} />;
  return (
    <LaunchDialog
      key={state.link.id}
      link={state.link}
      onCancel={() => {
        // The link goes, and its draft of the first message with it.
        clearLaunchLink();
        void navigate({ to: APP_ROUTE_PATHS.newChat });
      }}
    />
  );
}

function SignedOutLaunch({ link }: { link: StoredLaunchLink }) {
  const { signIn, pending, error } = useSignIn(APP_ROUTE_PATHS.launch);
  const providers = useSignInProviders();
  const onlyChoice = onlySignInChoice(providers.data);
  const items = link.payload.workItems ?? [];
  const remote = launchRemoteOf(link.payload);
  return (
    <div className="mx-auto mt-10 w-full max-w-lg rounded-xl border bg-card/50 p-6 shadow-sm sm:mt-20">
      <div className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <Link2 className="h-3.5 w-3.5" />
        From a link
      </div>
      <h1 className="text-xl font-semibold tracking-tight">Sign in to check this launch</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        A link asks to start work in {PRODUCT_NAME}{items.length ? <> on <span className="font-medium text-foreground">{items.map((item) => item.label).join(", ")}</span></> : null}
        {remote ? <> in <span className="break-all font-mono text-xs text-foreground">{remote}</span></> : null}. After you sign in, {PRODUCT_NAME} shows what it would start. Nothing
        starts until you confirm.
      </p>
      <Button className="mt-5 gap-2" onClick={() => signIn(onlyChoice)} disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SignInMark mark={onlyChoice?.mark} />}
        {signInLabel(providers.data)}
      </Button>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
