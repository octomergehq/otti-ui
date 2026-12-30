/**
 * /account-deleted: what a browser shows once its account deleted itself
 * in Settings → Delete account. It has no session any more; the deletion page
 * left the handle, the sign-in's outcome and whether the installation offers
 * Open LLM Router (whose account the deletion leaves alone) in
 * sessionStorage for this page (also across the provider's sign-out, which
 * returns to `/?state=account-deleted`). Opened without them, it says only
 * that this browser is signed out.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "@richie-router/react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/platform-lib/auth-client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { ACCOUNT_DELETED_STORAGE_KEY } from "../../../shared/account-deletion";
import { SignUpFrame, SignUpLoading } from "./signup-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";
import { inPhoneApp } from "@/app/phone/bridge";

type Deleted = {
  handle: string;
  signIn: { host: string; released: boolean } | null;
  filesStayOn: string[];
  routerOffered: boolean;
};

function readDeleted(): Deleted | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(ACCOUNT_DELETED_STORAGE_KEY) ?? "null") as Partial<Deleted> | null;
    if (!value || typeof value.handle !== "string") return null;
    const signIn = value.signIn && typeof value.signIn.host === "string" && typeof value.signIn.released === "boolean" ? value.signIn : null;
    const filesStayOn = Array.isArray(value.filesStayOn) ? value.filesStayOn.filter((label): label is string => typeof label === "string") : [];
    return { handle: value.handle, signIn, filesStayOn, routerOffered: value.routerOffered === true };
  } catch {
    return null;
  }
}

export function AccountDeletedPage() {
  useDocumentTitle("Account deleted");
  const navigate = useNavigate();
  const session = authClient.useSession();
  const [deleted] = useState(readDeleted);
  const signedIn = Boolean(session.data);

  // Read once: a later visit of this address says only that the browser is signed out.
  useEffect(() => {
    sessionStorage.removeItem(ACCOUNT_DELETED_STORAGE_KEY);
  }, []);
  // A browser that is signed in has an account: nothing of it was deleted here.
  useEffect(() => {
    if (signedIn) navigate({ to: APP_ROUTE_PATHS.home, replace: true });
  }, [signedIn, navigate]);

  if (session.isPending || signedIn) return <SignUpLoading label="Loading" />;

  return (
    <SignUpFrame
      title={deleted ? `@${deleted.handle} is deleted` : "Your account is deleted"}
      lead={`Its projects, chats, workspace and settings are gone, and this ${inPhoneApp ? "app" : "browser"} is signed out.`}
    >
      {deleted?.signIn ? (
        deleted.signIn.released ? (
          <Callout tone="ok" title={`${deleted.signIn.host} forgot your sign-in`}>
            The Google, Apple or GitHub account you signed in with is free again: connect it to another {PRODUCT_NAME} account in that account's Settings, or
            sign up with it again.
          </Callout>
        ) : (
          <Callout tone="warn" title={`${deleted.signIn.host} still knows your sign-in`}>
            It couldn't be told to forget the Google, Apple or GitHub account you signed in with. Signing in with it again starts a new account;
            to connect it to another account instead, ask {PRODUCT_NAME}'s support to remove it from {deleted.signIn.host}.
          </Callout>
        )
      ) : null}
      {deleted?.signIn ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          If you signed in with Apple, you can also remove {PRODUCT_NAME} from your Apple Account: in your iPhone's Settings, tap your name, then Sign-In &
          Security, then Sign in with Apple.
        </p>
      ) : null}
      {deleted?.filesStayOn.length ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          The files {PRODUCT_NAME} kept on <span className="text-foreground">{deleted.filesStayOn.join(", ")}</span> are still there.
        </p>
      ) : null}
      <p className="text-sm leading-relaxed text-muted-foreground">Your repositories on your git hosts stay where they are.</p>
      {deleted?.routerOffered ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          If you have an Open LLM Router account, it isn't deleted: Open LLM Router is a separate service.
        </p>
      ) : null}
      <Button type="button" className="h-11 w-full" onClick={() => window.location.assign(APP_ROUTE_PATHS.home)}>
        {inPhoneApp ? "Back to sign-in" : "Go to the home page"}
      </Button>
    </SignUpFrame>
  );
}
