/**
 * The sign-in approval page (`/auth`): someone ran auth login on a machine,
 * signed in to a phone app, started Otti Connect to connect a computer as an
 * agent host, or signed in to Otti Desktop, and enters, or follows a link
 * with, its short code. Signed in, they see which
 * machine and client ask, choose what the sign-in may do (Browser,
 * Remote, Agent host, r5dctl, Full access), and approve or deny:
 * `DeviceApprovalPanel`, which the pages that show a machine's `auth` command
 * reuse in place.
 *
 * A sign-in such a page paired with an account is shown here to that account
 * only: to anyone else its code reads as one that does not exist.
 */
import { useContext, useEffect, useState } from "react";
import { OTPInputContext } from "input-otp";
import { Loader2, LogIn } from "lucide-react";
import { api, type client } from "@/api/client";
import { rewriteAddress } from "@/app/navigation/app-history";
import {
  buildDeviceAuthorizationLoginCallback,
  captureDeviceAuthorizationCode,
  clearDeviceAuthorizationCode,
  DEVICE_AUTHORIZATION_CODE_ENTRY_LENGTH,
  DEVICE_AUTHORIZATION_CODE_LENGTH,
  normalizeDeviceAuthorizationCode,
  persistDeviceAuthorizationCode,
  stripDeviceAuthorizationCodeFromUrl,
} from "@/app/device-authorization-code";
import { DeviceApprovalPanel } from "@/app/components/DeviceApprovalPanel";
import { useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "@/components/ui/input-otp";
import { authClient } from "@/platform-lib/auth-client";
import { apiErrorMessage } from "@/api/api-error";
import { PRODUCT_NAME } from "@/app/product-name";
import { AGENT_HOST_CLIENT, CREDENTIAL_CLIENT_LABELS, DESKTOP_CLIENT, isAgentHostClient, isAppClient, isDesktopClient } from "@ricsam/r5d-api/credential-scopes";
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
  useDocumentTitle("Authorize a device");
  // The session, not an API call: a signed-out visitor's 401 from the API
  // signs out and leaves for `/`, and this page has to show its Sign in.
  const session = authClient.useSession();
  const verifyMutation = api.authDeviceVerify.useMutation();
  const approveMutation = api.authDeviceApprove.useMutation();
  const denyMutation = api.authDeviceDeny.useMutation();
  const [userCode, setUserCode] = useState(() =>
    typeof window === "undefined" ? "" : captureDeviceAuthorizationCode({ search: window.location.search, storage: window.sessionStorage }),
  );
  const [request, setRequest] = useState<DeviceAuthorizationRequest | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("code")) return;
    rewriteAddress(stripDeviceAuthorizationCodeFromUrl(url));
  }, []);

  const isLoggedIn = !!session.data;

  const handleVerify = async () => {
    setErrorMessage(null);
    try {
      const response = await verifyMutation.mutateAsync({ body: { userCode } });
      setRequest(response.payload);
    } catch (error) {
      setErrorMessage(apiErrorMessage(error, "This code is invalid or expired."));
    }
  };
  // Back from confirming it's you (approving takes a recent sign-in, src/app/recent-sign-in.tsx): the same code's
  // sign-in shows again by itself, ready to approve.
  useResumeAfterRecentSignIn(isLoggedIn && userCode.length === DEVICE_AUTHORIZATION_CODE_LENGTH ? "device-approval" : null, () => void handleVerify());

  // The environment's sign-in, back to this page with the code: the provider
  // is the environment's to choose.
  const handleSignIn = () => {
    persistDeviceAuthorizationCode(window.sessionStorage, userCode);
    window.location.assign(`/api/auth/login?returnTo=${encodeURIComponent(buildDeviceAuthorizationLoginCallback(userCode))}`);
  };

  return (
    <section className="w-full min-w-0 max-w-2xl mx-auto py-24">
      <div className="rounded-xl border border-border bg-card p-4 sm:p-8 shadow-sm space-y-4">
        <h1 className="text-2xl font-semibold">Authorize a device</h1>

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
            code={
              <>
                <p className="font-mono text-xl tracking-widest">{request.userCode}</p>
                <p className="text-xs text-muted-foreground">
                  {isAppClient(request.client)
                    ? `Approve only if you just signed in to the ${PRODUCT_NAME} app on that phone and it shows this code.`
                    : isAgentHostClient(request.client)
                      ? `Approve only if you just started ${CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]} on that computer and it shows this code.`
                      : isDesktopClient(request.client)
                        ? `Approve only if you just signed in to ${CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]} on that computer and it shows this code.`
                        : "Approve only if you just ran auth login on that machine and it shows this code."}{" "}
                  Never approve a code someone sent you.
                </p>
              </>
            }
            approve={async (scopes) => {
              await approveMutation.mutateAsync({ body: { userCode: request.userCode, scopes } });
              clearDeviceAuthorizationCode(window.sessionStorage);
              return { kind: "approved", scopes };
            }}
            deny={async () => {
              await denyMutation.mutateAsync({ body: { userCode: request.userCode } });
              clearDeviceAuthorizationCode(window.sessionStorage);
            }}
          />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleVerify();
            }}
          >
            <p className="text-sm text-muted-foreground">
              Enter the code the device shows: auth login&apos;s, {CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]}&apos;s, {CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]}&apos;s, or the{" "}
              {PRODUCT_NAME} app&apos;s on your phone.
            </p>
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
