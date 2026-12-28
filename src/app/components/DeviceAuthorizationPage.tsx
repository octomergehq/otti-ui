/**
 * The sign-in approval page (`/auth`): someone ran auth login on a machine,
 * signed in to a phone app, started Octomerge Connect to connect a computer as an
 * agent host, or signed in to the desktop app, and enters, or follows a link
 * with, its short code. Signed in, a link's code is looked up by itself, so
 * that the page opens at what matters: they see which
 * machine and client ask, choose what the sign-in may do (Browser,
 * Remote, Agent host, r5dctl, Full access), and approve or deny:
 * `DeviceApprovalPanel`, which the pages that show a machine's `auth` command
 * reuse in place.
 *
 * A sign-in such a page paired with an account is shown here to that account
 * only: to anyone else its code reads as one that does not exist.
 *
 * The desktop app asks for its coding agents' sign-in (Octomerge Connect's)
 * together with its own and names both codes in the address, so that one page
 * is enough: the panel shows it as a second thing to approve, which the person
 * can leave out. They are two sign-ins, approved one after the other.
 */
import { useContext, useEffect, useRef, useState } from "react";
import { OTPInputContext } from "input-otp";
import { Loader2, LogIn } from "lucide-react";
import { api, type client } from "@/api/client";
import { rewriteAddress } from "@/app/navigation/app-history";
import {
  captureAgentsCode,
  captureDeviceAuthorizationCode,
  clearDeviceAuthorizationCode,
  DEVICE_AUTHORIZATION_CODE_ENTRY_LENGTH,
  DEVICE_AUTHORIZATION_CODE_LENGTH,
  deviceAuthorizationPath,
  normalizeDeviceAuthorizationCode,
  openedFromApp,
  persistDeviceAuthorizationCode,
  stripDeviceAuthorizationCodeFromUrl,
} from "@/app/device-authorization-code";
import { approvalTitle, DeviceApprovalPanel } from "@/app/components/DeviceApprovalPanel";
import { useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "@/components/ui/input-otp";
import { authClient } from "@/platform-lib/auth-client";
import { apiErrorMessage } from "@/api/api-error";
import { PRODUCT_NAME } from "@/app/product-name";
import { AGENT_HOST_CLIENT, CREDENTIAL_CLIENT_LABELS, isAgentHostClient, isAppClient, isDesktopClient } from "@ricsam/r5d-api/credential-scopes";
import { useDocumentTitle } from "@/app/document-title";

type DeviceAuthorizationRequest = Awaited<ReturnType<typeof client.authDeviceVerify>>["payload"];

/**
 * One of the code's 8 slots. The field takes one character more than it shows
 * (room for r5dctl's hyphen), so with all 8 letters in, its caret sits in that
 * unshown position: the last slot shows it, as it would with a limit of 8.
 */
function DeviceCodeSlot({ index }: { index: number }) {
  const { slots } = useContext(OTPInputContext);
  const holdsTrailingCaret =
    index === DEVICE_AUTHORIZATION_CODE_LENGTH - 1 && slots.slice(DEVICE_AUTHORIZATION_CODE_LENGTH).some((slot) => slot.isActive);
  return <InputOTPSlot index={index} className="min-w-0 flex-1" {...(holdsTrailingCaret ? { "data-active": true } : {})} />;
}

export function DeviceAuthorizationPage() {
  // The session, not an API call: a signed-out visitor's 401 from the API
  // leaves for the sign-in page, and this page has to show its Sign in.
  const session = authClient.useSession();
  const verifyMutation = api.authDeviceVerify.useMutation();
  const approveMutation = api.authDeviceApprove.useMutation();
  const denyMutation = api.authDeviceDeny.useMutation();
  const [userCode, setUserCode] = useState(() =>
    typeof window === "undefined" ? "" : captureDeviceAuthorizationCode({ search: window.location.search, storage: window.sessionStorage }),
  );
  const [agentsCode] = useState(() => (typeof window === "undefined" ? null : captureAgentsCode({ search: window.location.search, storage: window.sessionStorage })));
  const [request, setRequest] = useState<DeviceAuthorizationRequest | null>(null);
  /** The coding agents' sign-in that the desktop app asked for with its own, and whether to approve it too. */
  const [agents, setAgents] = useState<{ request: DeviceAuthorizationRequest; wanted: boolean } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const title = approvalTitle(request?.client ?? null);
  useDocumentTitle(title);
  // Whether the page was opened with a whole code in its address. A reload has the code in the field, with Continue.
  const [linked] = useState(() => typeof window !== "undefined" && normalizeDeviceAuthorizationCode(new URLSearchParams(window.location.search).get("code") ?? "").length === DEVICE_AUTHORIZATION_CODE_LENGTH);
  // Whether the desktop app opened the page, for a sign-in it waits for.
  const [fromApp] = useState(() => typeof window !== "undefined" && openedFromApp(window.location.search));
  /** The code looked up last: what looks one up by itself does it once per code. */
  const lookedUp = useRef<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("code")) return;
    rewriteAddress(stripDeviceAuthorizationCodeFromUrl(url));
  }, []);

  const isLoggedIn = !!session.data;

  /** The agents' sign-in beside the app's own, when it is what it should be: the connector's, for its own access alone,
   * from the same computer, still waiting. Anything else isn't shown, and the page is the app's alone. */
  const agentsBeside = async (app: DeviceAuthorizationRequest): Promise<DeviceAuthorizationRequest | null> => {
    if (!isDesktopClient(app.client) || agentsCode?.code !== userCode) return null;
    try {
      const { payload } = await verifyMutation.mutateAsync({ body: { userCode: agentsCode.agents } });
      const own = isAgentHostClient(payload.client) && payload.requestedScopes?.length === 1 && payload.requestedScopes[0] === "agents" && !payload.upgrade;
      return own && payload.deviceName === app.deviceName ? payload : null;
    } catch {
      return null;
    }
  };

  const handleVerify = async () => {
    lookedUp.current = userCode;
    setErrorMessage(null);
    try {
      const response = await verifyMutation.mutateAsync({ body: { userCode } });
      const beside = await agentsBeside(response.payload);
      setAgents(beside && { request: beside, wanted: true });
      setRequest(response.payload);
    } catch (error) {
      setErrorMessage(apiErrorMessage(error, "This code is invalid or expired."));
    }
  };
  const lookUpOnce = () => {
    if (lookedUp.current !== userCode) void handleVerify();
  };
  const ready = isLoggedIn && userCode.length === DEVICE_AUTHORIZATION_CODE_LENGTH;
  // Back from confirming it's you (approving takes a recent sign-in, src/app/recent-sign-in.tsx): the same code's
  // sign-in shows again by itself, ready to approve.
  useResumeAfterRecentSignIn(ready ? "device-approval" : null, lookUpOnce);
  useEffect(() => {
    if (linked && ready && !lookedUp.current) lookUpOnce();
    // Once the person is signed in, for the code the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked, ready]);

  /** The agents' sign-in after the app's own was approved: approved too, or denied when the person left it out. One that
   * can't be approved any more changes nothing about the app's: the app asks for it again. */
  const decideAgents = async ({ request: asked, wanted }: NonNullable<typeof agents>): Promise<"approved" | "left-out" | "failed"> => {
    try {
      if (wanted) await approveMutation.mutateAsync({ body: { userCode: asked.userCode, scopes: ["agents"] } });
      else await denyMutation.mutateAsync({ body: { userCode: asked.userCode } });
      return wanted ? "approved" : "left-out";
    } catch {
      return wanted ? "failed" : "left-out";
    }
  };

  // The environment's sign-in, back to this page with the code: the provider
  // is the environment's to choose.
  const handleSignIn = () => {
    persistDeviceAuthorizationCode(window.sessionStorage, userCode);
    window.location.assign(`/api/auth/login?returnTo=${encodeURIComponent(deviceAuthorizationPath(userCode, { agents: agentsCode, fromApp }))}`);
  };

  return (
    <section className="w-full min-w-0 max-w-2xl mx-auto py-24">
      <div className="rounded-xl border border-border bg-card p-4 sm:p-8 shadow-sm space-y-4">
        <h1 className="text-2xl font-semibold">{title}</h1>

        {session.isPending ? (
          <Loader2 aria-label="Loading" className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : !isLoggedIn ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Sign in to review and authorize this device.</p>
            <Button onClick={handleSignIn}>
              <LogIn className="h-4 w-4" /> Sign in
            </Button>
          </div>
        ) : request ? (
          <DeviceApprovalPanel
            key={request.requestId}
            request={request}
            resume="device-approval"
            // The app's own link brings its code, whether or not it says so.
            fromApp={fromApp || (linked && isDesktopClient(request.client))}
            agents={agents ? { wanted: agents.wanted, onChange: (wanted) => setAgents({ ...agents, wanted }) } : null}
            code={
              <>
                <p className="font-mono text-xl tracking-widest">{request.userCode}</p>
                <p className="text-xs text-muted-foreground">
                  {isAppClient(request.client)
                    ? `Approve only if you just signed in to the ${PRODUCT_NAME} app on that phone and it shows this code.`
                    : isAgentHostClient(request.client)
                      ? fromApp
                        ? "Approve only if the desktop app on that computer shows this code."
                        : `Approve only if you just started ${CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]} on that computer and it shows this code.`
                      : isDesktopClient(request.client)
                        ? "Approve only if you just signed in to the desktop app on that computer and it shows this code."
                        : "Approve only if you just signed in on that machine and it shows this code."}{" "}
                  <span className="text-foreground">Never approve a code someone sent you.</span>
                </p>
              </>
            }
            approve={async (scopes) => {
              await approveMutation.mutateAsync({ body: { userCode: request.userCode, scopes } });
              clearDeviceAuthorizationCode(window.sessionStorage);
              return { kind: "approved", scopes, ...(agents ? { agents: await decideAgents(agents) } : {}) };
            }}
            deny={async () => {
              await denyMutation.mutateAsync({ body: { userCode: request.userCode } });
              clearDeviceAuthorizationCode(window.sessionStorage);
              if (agents) void decideAgents({ ...agents, wanted: false });
            }}
          />
        ) : linked && !errorMessage ? (
          <Loader2 aria-label="Looking up the code" className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleVerify();
            }}
          >
            <p className="text-sm text-muted-foreground">Enter the code the device shows.</p>
            <InputOTP
              containerClassName="w-full max-w-[18.5rem] sm:max-w-[20.5rem]"
              // Room for the hyphen r5dctl prints: the browser cuts any insertion to
              // this limit before onChange normalizes it to the code's 8 letters.
              maxLength={DEVICE_AUTHORIZATION_CODE_ENTRY_LENGTH}
              value={userCode}
              onChange={(value) => {
                const normalized = normalizeDeviceAuthorizationCode(value);
                setUserCode(normalized);
                persistDeviceAuthorizationCode(window.sessionStorage, normalized);
              }}
              pattern="[A-Za-z]*"
              // Codes are letters, so show the text keyboard (input-otp defaults to numeric).
              inputMode="text"
              // input-otp cuts a paste to maxLength itself: normalize it first.
              pasteTransformer={normalizeDeviceAuthorizationCode}
            >
              <InputOTPGroup className="min-w-0 flex-1">
                {[0, 1, 2, 3].map((index) => (
                  <DeviceCodeSlot key={index} index={index} />
                ))}
              </InputOTPGroup>
              <InputOTPSeparator className="hidden shrink-0 sm:block" />
              <InputOTPGroup className="min-w-0 flex-1">
                {[4, 5, 6, 7].map((index) => (
                  <DeviceCodeSlot key={index} index={index} />
                ))}
              </InputOTPGroup>
            </InputOTP>
            <Button type="submit" disabled={userCode.length !== DEVICE_AUTHORIZATION_CODE_LENGTH || verifyMutation.isPending}>
              {verifyMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Continue
            </Button>
          </form>
        )}

        {errorMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        ) : null}
      </div>
    </section>
  );
}
