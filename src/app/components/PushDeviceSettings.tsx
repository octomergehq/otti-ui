import { Smartphone } from "lucide-react";
import { apiErrorCode } from "@/api/api-error";
import { api, client, queryClient } from "@/api/client";
import { isBrowserOnlyRefusal } from "@/app/desktop/browser-only";
import { toast } from "@/components/ui/toast";
import { ErrorState, formatRelativeTime, RowMenu, SettingsSection, useConfirm } from "@/app/settings/settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import type { PushDevice, PushDeviceSettings, PushDeviceSilence } from "../../../shared/push-devices";
import { NOTIFICATION_KINDS, NotificationCard, NotificationSwitch } from "./notification-card";

const QUERY_KEY = ["listPushDevices"] as const;

/** Why a device gets no notifications now, in a few words. */
const SILENCE_WORDS: Record<PushDeviceSilence, string> = {
  push_off: `This installation of ${PRODUCT_NAME} sends no notifications`,
  app_not_configured: "This installation sends no notifications to this app",
  permission: "Notifications are off on the phone",
  token_invalid: "The phone no longer takes notifications; open the app to set them up again",
};

const platformName = (device: PushDevice) => `${PRODUCT_NAME} for ${device.platform === "ios" ? "iPhone" : "Android"}`;

/** One phone, as the email's card: a switch for everything, one for each kind, and whether it stands in for the emails. */
function DeviceCard({ device, emails, onChange, onRemove, busy }: { device: PushDevice; emails: boolean; onChange: (change: Partial<PushDeviceSettings>, label: string) => void; onRemove: () => void; busy: boolean }) {
  const { settings } = device;
  const sent = formatRelativeTime(device.lastSentAt);
  const toggle = (key: "questions" | "messages" | "finished" | "attention" | "insteadOfEmail", label: string) => (
    <NotificationSwitch label={label} checked={settings[key]} onChange={(on) => onChange({ [key]: on }, `${label}: ${on ? "on" : "off"}`)} />
  );
  return (
    <NotificationCard
      icon={<Smartphone aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
      title={<span title={`${platformName(device)}${device.appVersion ? ` ${device.appVersion}` : ""}, ${sent ? `last notified ${sent}` : "not notified yet"}`}>{device.deviceName}</span>}
      menu={<RowMenu className="-my-3 md:-my-2" label={`Actions for ${device.deviceName}`} items={[{ label: "Remove and sign out", destructive: true, onSelect: onRemove }]} />}
      note={device.silence ? `${SILENCE_WORDS[device.silence]}.` : null}
      on={settings.enabled}
      busy={busy}
      onChange={(on) => onChange({ enabled: on }, `${device.deviceName}: ${on ? "on" : "off"}`)}
    >
      {toggle("questions", NOTIFICATION_KINDS.question)}
      {toggle("messages", NOTIFICATION_KINDS.messageOrFlag)}
      {toggle("finished", NOTIFICATION_KINDS.finished)}
      {toggle("attention", NOTIFICATION_KINDS.stopped)}
      {/* Without emails from chats there is nothing to stand in for. */}
      {emails ? toggle("insteadOfEmail", "Instead of email") : null}
    </NotificationCard>
  );
}

/** Settings → Notifications: the phones that signed in to the account with the app. */
export function PushDeviceSettings() {
  const devices = api.listPushDevices.useQuery({ queryKey: [...QUERY_KEY], queryData: {} });
  const update = api.updatePushDevice.useMutation();
  const { confirm, dialog } = useConfirm();
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const emails = settings.data?.payload.installation.email !== false && settings.data?.payload.chatEmails !== false;
  const payload = devices.data?.status === 200 ? devices.data.payload : null;
  // The section appears once a phone signed in: the app is in testing, not yet in the App Store, so the page doesn't
  // advertise it to everyone.
  if (!payload?.devices.length && !devices.isError) return null;
  /** The desktop app's notice says that phones are changed in the browser: nothing more then. */
  const failed = (cause: unknown, title: string) => {
    if (!isBrowserOnlyRefusal(apiErrorCode(cause))) toast.error(title, "Please try again.");
  };
  const change = (device: PushDevice, settings: Partial<PushDeviceSettings>, label: string) =>
    update.mutate(
      { params: { deviceId: device.id }, body: { settings } },
      {
        onSuccess: () => {
          toast(label);
          void queryClient.invalidateQueries({ queryKey: [...QUERY_KEY] });
        },
        onError: (cause) => failed(cause, "Could not save the phone's setting"),
      },
    );
  const remove = async (device: PushDevice) => {
    const confirmed = await confirm({
      title: `Remove ${device.deviceName}?`,
      description: <p>{platformName(device)} on it is signed out and gets no more notifications. Sign in in the app to add it again.</p>,
      confirmLabel: "Remove and sign out",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await client.deletePushDevice({ params: { deviceId: device.id } });
      toast(`${device.deviceName} removed`);
    } catch (cause) {
      failed(cause, "Could not remove the phone");
    } finally {
      void queryClient.invalidateQueries({ queryKey: [...QUERY_KEY] });
    }
  };
  return (
    <SettingsSection id="phones" title="Phones">
      {dialog}
      {devices.isError ? <ErrorState message="Could not load your phones." onRetry={() => void devices.refetch()} /> : null}
      {payload?.devices.map((device) => (
        <DeviceCard key={device.id} device={device} emails={emails} busy={update.isPending} onChange={(settings, label) => change(device, settings, label)} onRemove={() => void remove(device)} />
      ))}
    </SettingsSection>
  );
}
