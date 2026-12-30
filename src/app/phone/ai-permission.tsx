/**
 * Inside the iPhone app, before its first use: the person allows their chats to go to AI providers. Apple's App Store
 * asks an app to say so and to get permission before it shares personal data with a third-party AI (guideline 5.1.2).
 * Kept for the account in this web view; signing out, which clears the web view, asks again.
 */
import { useState } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PRODUCT_NAME } from "@/app/product-name";
import { authClient } from "@/platform-lib/auth-client";
import { LegalLinks } from "./legal-links";

const storageKey = (userId: string) => `r5d:phone:ai-providers:${userId}`;

function alreadyAllowed(userId: string): boolean {
  try {
    return localStorage.getItem(storageKey(userId)) === "allowed";
  } catch {
    return false;
  }
}

export function AiPermission({ userId }: { userId: string }) {
  const [allowed, setAllowed] = useState(() => alreadyAllowed(userId));
  if (allowed) return null;
  const allow = () => {
    try {
      localStorage.setItem(storageKey(userId), "allowed");
    } catch {
      // Without storage the question comes again on the next page load.
    }
    setAllowed(true);
  };
  return (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Allow sharing with AI providers?</AlertDialogTitle>
          <AlertDialogDescription>
            {PRODUCT_NAME} sends your messages, and the code and files your agents read, to the AI provider of the model you choose.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <LegalLinks pages={["privacy"]} />
        <AlertDialogFooter>
          <Button type="button" variant="outline" onClick={() => void authClient.signOut()}>
            Sign out
          </Button>
          <Button type="button" onClick={allow}>
            Allow
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
