/**
 * The app's own settings: the servers allowed to install and run clients on this computer (each asked once, in the
 * app's own dialog), opening at login and the badge. The app keeps them; the page shows and changes them through the
 * bridge.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { EmptyState, SettingsSection, TOUCH_BUTTON, useConfirm } from "@/app/settings/settings-ui";
import { desktop, desktopErrorText, type AppSettings } from "../bridge";
import { clientsInWords } from "../clients";
import { setDesktopState, useDesktopAppSettings, useDesktopCapability, useDesktopInfo } from "../state";
import { hostOf, Row, Rows, SwitchRow } from "./parts";

/** The servers this computer lets install and run its clients, each with what it may install, and Revoke. */
export function ConsentSection() {
  const capable = useDesktopCapability("app-settings");
  const settings = useDesktopAppSettings();
  const [busy, setBusy] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  if (!capable || !settings || !desktop) return null;
  const bridge = desktop;

  const revoke = async (server: string) => {
    const host = hostOf(server);
    const confirmed = await confirm({
      title: `Revoke ${host}'s permission?`,
      description: <p>Its clients on this computer stop, and the app asks again before {host} installs or starts one here.</p>,
      confirmLabel: "Revoke",
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(server);
    try {
      setDesktopState({ appSettings: await bridge.revokeClientConsent(server) });
    } catch (error) {
      toast.error("Couldn't revoke it", desktopErrorText(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsSection
      id="servers"
      title="Servers allowed to run clients here"
      description="The app asks before a server installs or starts a client on this computer. Each server's web app shows its own permission here."
    >
      {dialog}
      {settings.clientConsent.length === 0 ? (
        <EmptyState>None yet. Starting a {clientsInWords("or")} here asks first.</EmptyState>
      ) : (
        <Rows>
          {settings.clientConsent.map((entry) => (
            <Row
              key={entry.server}
              label={hostOf(entry.server)}
              note={
                <span className="select-text">
                  May install {entry.packages.join(", ")} from {hostOf(entry.registry)}
                </span>
              }
              control={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={TOUCH_BUTTON}
                  disabled={busy !== null}
                  title="Stops its clients here and asks again before it installs or starts one"
                  onClick={() => void revoke(entry.server)}
                >
                  {busy === entry.server ? <Loader2 aria-hidden className="animate-spin" /> : null}
                  Revoke
                </Button>
              }
            />
          ))}
        </Rows>
      )}
    </SettingsSection>
  );
}

type Toggle = keyof Pick<AppSettings, "openAtLogin" | "notifyQuestions" | "badge">;

/** Open at login, and the badge on the app's icon. What the app notifies of is in Settings → Notifications; an app from
 * before that notifies only of what a chat asks, and has its one switch here. */
export function AppSection() {
  const capable = useDesktopCapability("app-settings");
  const choosesNotifications = useDesktopCapability("chat-notifications");
  const settings = useDesktopAppSettings();
  const [saving, setSaving] = useState<Toggle | null>(null);
  const tray = useDesktopInfo()?.platform === "darwin" ? "menu bar" : "tray";
  if (!capable || !settings || !desktop) return null;
  const bridge = desktop;

  const save = async (key: Toggle, value: boolean) => {
    setSaving(key);
    try {
      setDesktopState({ appSettings: await bridge.setAppSettings({ [key]: value }) });
    } catch (error) {
      toast.error("Couldn't change it", desktopErrorText(error));
    } finally {
      setSaving(null);
    }
  };

  return (
    <SettingsSection id="app" title="The app" description={`It keeps running in the ${tray} while its window is closed.`}>
      <Rows>
        <SwitchRow
          label="Open at login"
          note={settings.openAtLoginSupported ? `Start the app in the ${tray} when you sign in to this computer.` : "Not available for this system or build."}
          checked={settings.openAtLogin}
          disabled={!settings.openAtLoginSupported || saving !== null}
          onChange={(value) => void save("openAtLogin", value)}
        />
        {choosesNotifications ? null : (
          <SwitchRow
            label="Notify me when a chat asks me something"
            note="A question, environment values or an MCP server's request. The app notifies you even while its window is closed."
            checked={settings.notifyQuestions}
            disabled={saving !== null}
            onChange={(value) => void save("notifyQuestions", value)}
          />
        )}
        <SwitchRow
          label="Badge on the app icon"
          note={`The number of chats that need you, on the app's icon and in the ${tray}.`}
          checked={settings.badge}
          disabled={saving !== null}
          onChange={(value) => void save("badge", value)}
        />
      </Rows>
    </SettingsSection>
  );
}
