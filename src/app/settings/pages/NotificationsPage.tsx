import { api } from "@/api/client";
import { NotificationSettings } from "@/app/components/NotificationSettings";
import { PushDeviceSettings } from "@/app/components/PushDeviceSettings";
import { SettingsPage } from "../settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";

export function NotificationsPage() {
  // Where the installation sends no email there is nothing to choose: the Email section says so.
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const mailOff = settings.data?.status === 200 && settings.data.payload.installation.email === false;
  return (
    <SettingsPage title="Notifications" description={mailOff ? undefined : `Choose when ${PRODUCT_NAME} emails you and notifies your phones.`} docs={{ page: "platform/workspace-chats", anchor: "email-notifications" }}>
      <NotificationSettings />
      <PushDeviceSettings />
    </SettingsPage>
  );
}
