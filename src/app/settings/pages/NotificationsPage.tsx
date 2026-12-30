import { api } from "@/api/client";
import { ComputerNotificationSettings } from "@/app/components/ComputerNotificationSettings";
import { NotificationSettings } from "@/app/components/NotificationSettings";
import { PushDeviceSettings } from "@/app/components/PushDeviceSettings";
import { useDesktopCapability } from "@/app/desktop/state";
import { SettingsPage } from "../settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";

export function NotificationsPage() {
  // Where the installation sends no email there is nothing to choose: the Email section says so.
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const mailOff = settings.data?.status === 200 && settings.data.payload.installation.email === false;
  const here = useDesktopCapability("chat-notifications") ? " and this computer" : "";
  return (
    <SettingsPage title="Notifications" description={mailOff ? undefined : `Choose when ${PRODUCT_NAME} emails you and notifies your phones${here}.`} docs={{ page: "platform/workspace-chats", anchor: "email-notifications" }}>
      <NotificationSettings />
      <ComputerNotificationSettings />
      <PushDeviceSettings />
    </SettingsPage>
  );
}
