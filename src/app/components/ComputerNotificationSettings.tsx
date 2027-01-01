import { useState } from "react";
import { Laptop } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { desktop, desktopErrorText, type ChatNotificationSettings } from "@/app/desktop/bridge";
import { setDesktopState, useDesktopAppSettings, useDesktopCapability } from "@/app/desktop/state";
import { SettingsSection } from "@/app/settings/settings-ui";
import { NOTIFICATION_KINDS, NotificationCard, NotificationSwitch } from "./notification-card";

/** Settings → Notifications → This computer, inside the desktop app: what the app notifies of in the chats, while its window
 * isn't in front. The app keeps the switches itself, for every server it shows. */
export function ComputerNotificationSettings() {
  const capable = useDesktopCapability("chat-notifications");
  const switches = useDesktopAppSettings()?.chatNotifications;
  const [busy, setBusy] = useState(false);
  if (!capable || !switches || !desktop) return null;
  const bridge = desktop;

  const save = async (change: Partial<ChatNotificationSettings>) => {
    setBusy(true);
    try {
      setDesktopState({ appSettings: await bridge.setAppSettings({ chatNotifications: change }) });
    } catch (error) {
      toast.error("Couldn't change it", desktopErrorText(error));
    } finally {
      setBusy(false);
    }
  };
  const kind = (name: Exclude<keyof ChatNotificationSettings, "enabled">, label: string) => (
    <NotificationSwitch label={label} checked={switches[name]} onChange={(on) => void save({ [name]: on })} />
  );
  return (
    <SettingsSection id="this-computer" title="This computer">
      <NotificationCard
        icon={<Laptop aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
        title="Notifications from chats"
        on={switches.enabled}
        busy={busy}
        onChange={(on) => void save({ enabled: on })}
      >
        {kind("questions", NOTIFICATION_KINDS.question)}
        {kind("messages", NOTIFICATION_KINDS.messageOrFlag)}
        {kind("finished", NOTIFICATION_KINDS.finished)}
        {kind("attention", NOTIFICATION_KINDS.stopped)}
      </NotificationCard>
    </SettingsSection>
  );
}
