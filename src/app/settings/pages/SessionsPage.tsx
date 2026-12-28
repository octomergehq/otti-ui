/** Settings → Sign-in sessions: log out of this browser, or of every browser. */
import { useState } from "react";
import { Link } from "@richie-router/react";
import { Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { expectSignOut } from "@/api/client";
import { authClient } from "@/platform-lib/auth-client";
import { clearStoredThemePreference } from "@/platform-lib/theme";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useLogOut } from "@/app/log-out";
import { SettingsPage, SettingsSection, TOUCH_BUTTON, useConfirm } from "../settings-ui";

export function SessionsPage() {
  const { logOut, pending: loggingOut } = useLogOut();
  const [signingOutEverywhere, setSigningOutEverywhere] = useState(false);
  const { confirm, dialog } = useConfirm();
  const busy = loggingOut || signingOutEverywhere;

  const signOutEverywhere = async () => {
    const confirmed = await confirm({
      title: "Sign out all devices?",
      description: "Every browser session ends, including this one. Devices under CLI & API and your API keys keep working.",
      confirmLabel: "Sign out all devices",
      destructive: true,
    });
    if (!confirmed) return;
    setSigningOutEverywhere(true);
    expectSignOut(true);
    try {
      const result = await authClient.revokeSessions();
      if (result.error) throw new Error(result.error.message || "Failed to sign out all devices.");
      clearStoredThemePreference();
      // This browser also ends its sign-in provider's session, which returns it to `/`.
      window.location.replace(result.endSession ?? "/");
    } catch (error) {
      expectSignOut(false);
      setSigningOutEverywhere(false);
      toast.error("Could not sign out all devices", error instanceof Error ? error.message : "Try again.");
    }
  };

  return (
    <SettingsPage title="Sign-in sessions" description="Browsers and devices signed in to your account.">
      <SettingsSection title="This browser" description="End only this browser's session.">
        <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={busy} onClick={() => void logOut()}>
          {loggingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
          Log out
        </Button>
      </SettingsSection>
      <SettingsSection
        title="All devices"
        description={
          <>
            End every browser session, including this one. Other signed-in devices and API keys are under{" "}
            <Link to={APP_ROUTE_PATHS.settingsCli} className="text-primary underline-offset-4 hover:underline">
              CLI & API
            </Link>
            .
          </>
        }
      >
        <Button type="button" variant="destructive" className={TOUCH_BUTTON} disabled={busy} onClick={() => void signOutEverywhere()}>
          {signingOutEverywhere ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
          Sign out all devices
        </Button>
      </SettingsSection>
      {dialog}
    </SettingsPage>
  );
}
