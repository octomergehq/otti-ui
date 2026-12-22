/**
 * The consent page of the MCP server (`/auth/connect/:authorizationId`): an app such as ChatGPT
 * or Claude asked to connect to this account over MCP, and `/oauth/authorize` sent the person here after checking
 * the request. Signed in, they see which app asks (its name as its Client ID Metadata Document gives it, and the host
 * that serves that document), where the browser goes back to, and choose what it may do: read only, or read and
 * write (otti's two levels, never more). Approving sends the browser back to the app with a code; denying sends it
 * back with the refusal. Only a signed-in browser decides: no credential can, and approving takes a recent sign-in (a
 * session that signed in more than 2 hours ago confirms it's the person first, src/app/recent-sign-in.tsx).
 */
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, LogIn, Plug } from "lucide-react";
import { api, client } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, isRecentSignInRefusal, RecentSignInNotice, useRecentSignIn } from "@/app/recent-sign-in";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { authClient } from "@/platform-lib/auth-client";
import { PRODUCT_NAME } from "@/app/product-name";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useDocumentTitle } from "@/app/document-title";
import { signInUrl } from "../../../shared/signup";
import type { McpConnectionScope } from "../../../shared/mcp-connections";

const ACCESS: Record<McpConnectionScope, { label: string; description: string }> = {
  "r5dctl:write": {
    label: "Read and write",
    description: "Use otti's commands: read your projects and conversations, start agents on your workers and message them, create branches and run commands on your workers.",
  },
  "r5dctl:read": {
    label: "Read only",
    description: "Read your projects, branches, conversations, files and workers. It can't start agents or change anything.",
  },
};

export function McpAuthorizationPage({ authorizationId }: { authorizationId: string }) {
  useDocumentTitle("Connect an app");
  // The session, not an API call: a signed-out visitor's 401 from the API signs out and leaves for `/`.
  const session = authClient.useSession();
  const signedIn = !!session.data;
  const request = api.getMcpAuthorization.useQuery({
    queryKey: ["getMcpAuthorization", authorizationId],
    queryData: { params: { authorizationId } },
    enabled: signedIn,
    retry: false,
    staleTime: Infinity,
  });
  const view = request.data?.status === 200 ? request.data.payload : null;
  const [access, setAccess] = useState<McpConnectionScope | null>(null);
  const [deciding, setDeciding] = useState<"approve" | "deny" | null>(null);
  const [leaving, setLeaving] = useState<{ host: string; approved: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chosen = access ?? view?.requestedScopes[0] ?? "r5dctl:write";
  const { recent } = useRecentSignIn();

  const decide = async (decision: "approve" | "deny") => {
    setError(null);
    setDeciding(decision);
    try {
      const { payload } = await client.decideMcpAuthorization({
        params: { authorizationId },
        body: decision === "approve" ? { decision, scopes: [chosen] } : { decision },
      });
      setLeaving({ host: payload.redirectHost, approved: decision === "approve" });
      window.location.assign(payload.redirectTo);
    } catch (failure) {
      setDeciding(null);
      if (isRecentSignInRefusal(apiErrorCode(failure))) askForRecentSignIn({ what: "approve this app's access" });
      else setError(apiErrorMessage(failure, "The decision couldn't be saved. Try again."));
    }
  };

  return (
    <section className="mx-auto w-full min-w-0 max-w-2xl py-16 sm:py-24">
      <div className="space-y-5 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full border bg-muted/40">
            <Plug aria-hidden className="size-5 text-muted-foreground" />
          </span>
          <h1 className="text-2xl font-semibold">{view ? `Connect ${view.client.name} to ${PRODUCT_NAME}` : "Connect an app"}</h1>
        </div>

        {session.isPending || (signedIn && request.isPending) ? (
          <Loader2 aria-label="Loading" className="size-5 animate-spin text-muted-foreground" />
        ) : !signedIn ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">An app asks to connect to your {PRODUCT_NAME} account. Sign in to review it.</p>
            <Button onClick={() => window.location.assign(signInUrl({ returnTo: `${window.location.pathname}${window.location.search}` }))}>
              <LogIn className="size-4" /> Sign in
            </Button>
          </div>
        ) : leaving ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            {leaving.approved ? <CheckCircle2 aria-hidden className="size-4 text-emerald-600" /> : null}
            {leaving.approved ? "Connected." : "Denied."} Returning to {leaving.host}…
          </p>
        ) : !view ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">
              {apiErrorMessage(request.error, "This connection request has expired or was already decided. Start connecting from the app again.")}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <dl className="space-y-3 rounded-lg border bg-muted/30 p-3 text-sm sm:p-4">
              <div className="space-y-0.5">
                <dt className="text-xs text-muted-foreground">App</dt>
                <dd className="font-medium break-words">{view.client.name}</dd>
                <dd className="text-xs text-muted-foreground break-all">
                  Identified by <span className="font-mono">{view.client.host}</span>
                  {view.client.uri ? (
                    <>
                      {" "}·{" "}
                      <a href={view.client.uri} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                        {view.client.uri}
                      </a>
                    </>
                  ) : null}
                </dd>
              </div>
              <div className="space-y-0.5">
                <dt className="text-xs text-muted-foreground">After you decide, you return to</dt>
                <dd className="font-mono text-xs break-all">{view.redirect.host}</dd>
              </div>
              <div className="space-y-0.5">
                <dt className="text-xs text-muted-foreground">Signed in as</dt>
                <dd>
                  {session.data!.user.name} <span className="text-muted-foreground">@{session.data!.user.handle}</span>
                </dd>
              </div>
            </dl>

            {view.redirect.kind !== "https" ? (
              <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  {view.redirect.kind === "loopback"
                    ? "The answer goes to a program on this computer, not to a website. Any program here could have asked: approve only if you just started connecting from an app on this computer."
                    : "The answer goes to an app installed on this device. Approve only if you just started connecting from that app."}
                </span>
              </p>
            ) : null}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">What it may do</legend>
              <RadioGroup value={chosen} onValueChange={(value) => setAccess(value as McpConnectionScope)} className="gap-2">
                {(["r5dctl:write", "r5dctl:read"] as const).map((scope) => (
                  <Label
                    key={scope}
                    htmlFor={`mcp-access-${scope}`}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary"
                  >
                    <RadioGroupItem id={`mcp-access-${scope}`} value={scope} className="mt-0.5" />
                    <span className="space-y-0.5">
                      <span className="block text-sm font-medium">
                        {ACCESS[scope].label}
                        {view.requestedScopes.includes(scope) ? <span className="ml-2 text-xs font-normal text-muted-foreground">asked for</span> : null}
                      </span>
                      <span className="block text-sm text-muted-foreground">{ACCESS[scope].description}</span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>

            <p className="text-xs text-muted-foreground">
              Approve only if you started connecting {view.client.name} yourself just now. It can't approve sign-ins, manage API keys or read secret
              values. Disconnect it any time in{" "}
              <a href={APP_ROUTE_PATHS.settingsConnectedApps} className="underline underline-offset-2">
                Settings → Connected apps
              </a>
              ; a connection unused for 90 days ends by itself.
            </p>

            <RecentSignInNotice what="approve this app's access" />

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void decide("approve")} disabled={deciding !== null || !recent}>
                {deciding === "approve" ? <Loader2 className="size-4 animate-spin" /> : null} Approve
              </Button>
              <Button variant="outline" onClick={() => void decide("deny")} disabled={deciding !== null}>
                {deciding === "deny" ? <Loader2 className="size-4 animate-spin" /> : null} Deny
              </Button>
            </div>
          </div>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
