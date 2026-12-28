import { useState } from "react";
import { expectSignOut } from "@/api/client";
import { authClient } from "@/platform-lib/auth-client";
import { clearStoredThemePreference } from "@/platform-lib/theme";
import { toast } from "@/components/ui/toast";
import { desktop, desktopErrorText } from "@/app/desktop/bridge";
import { phone, phoneErrorText } from "@/app/phone/bridge";

/** Log out of this browser: Settings → Sign-in sessions and the sidebar's More
 * tab. It also ends the sign-in provider's session (auth.octomerge.dev's single
 * sign-on), which then returns the browser to `/`. */
export function useLogOut() {
  const [pending, setPending] = useState(false);
  const logOut = async () => {
    setPending(true);
    // Inside Otti Desktop the app signs this computer out after its own confirmation; the page then shows the app's
    // sign-in (src/app/desktop), so nothing navigates.
    if (desktop) {
      try {
        await authClient.signOut();
      } catch (error) {
        toast.error("Could not sign out", desktopErrorText(error));
      } finally {
        setPending(false);
      }
      return;
    }
    // Inside the iPhone app the app signs the phone out, which ends this session, and shows its sign-in itself.
    if (phone) {
      try {
        const { signedOut } = await authClient.signOut();
        if (signedOut) clearStoredThemePreference();
      } catch (error) {
        toast.error("Could not sign out", phoneErrorText(error));
      } finally {
        setPending(false);
      }
      return;
    }
    // The page's other requests are refused from now on: they don't send it to the sign-in.
    expectSignOut(true);
    try {
      const { endSession } = await authClient.signOut();
      clearStoredThemePreference();
      window.location.href = endSession ?? "/";
    } catch (error) {
      expectSignOut(false);
      setPending(false);
      toast.error("Could not log out", error instanceof Error ? error.message : "Try again.");
    }
  };
  return { logOut, pending };
}
