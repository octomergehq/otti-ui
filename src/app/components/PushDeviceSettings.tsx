import { Smartphone } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { ErrorState, formatRelativeTime, MoreDetails, RowMenu, SettingsSection, StatusBadge, TOUCH_SWITCH, useConfirm } from "@/app/settings/settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import type { PushDevice, PushDeviceSettings, PushDeviceSilence, PushFinishedMode } from "../../../shared/push-devices";

const QUERY_KEY = ["listPushDevices"] as const;

/** Why a device gets no notifications now, in a few words. */
const SILENCE_WORDS: Record<PushDeviceSilence, string> = {
  push_off: `This installation of ${PRODUCT_NAME} sends no notifications`,
  app_not_configured: "This installation sends no notifications to this app",
  permission: "Notifications are off on the phone",
  token_invalid: "The phone no longer takes notifications; open the app to set them up again",
};

const FINISHED_LABELS: Record<PushFinishedMode, string> = {
  mine: "Every top-level chat of mine",
  asked: "Only chats with Notify me on completion",
  never: "Never",
};

const platformName = (device: PushDevice) => `${PRODUCT_NAME} for ${device.platform === "ios" ? "iPhone" : "Android"}`;

/** One phone: what it is, whether it gets notifications, its switches and Remove. */
function DeviceCard({ device, onChange, onRemove, busy }: { device: PushDevice; onChange: (change: Partial<PushDeviceSettings>, label: string) => void; onRemove: () => void; busy: boolean }) {
  const id = `push-device-${device.id}`;
  const sent = formatRelativeTime(device.lastSentAt);
  const toggle = (key: "questions" | "messages" | "attention" | "insteadOfEmail", label: string, description: string) => (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 space-y-1">
        <Label htmlFor={`${id}-${key}`} className="text-sm">
          {label}
        </Label>
        <p id={`${id}-${key}-description`} className="text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch
        id={`${id}-${key}`}
        className={`mt-0.5 ${TOUCH_SWITCH}`}
        aria-describedby={`${id}-${key}-description`}
        checked={device.settings[key]}
        disabled={busy}
        onCheckedChange={(enabled) => onChange({ [key]: enabled }, `${label}: ${enabled ? "on" : "off"}`)}
      />
    </div>
  );
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex min-w-0 items-center gap-3 border-b px-4 py-3">
        <Smartphone aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 max-w-full truncate text-sm font-medium">{device.deviceName}</span>
            {device.silence ? <StatusBadge tone="warn">Not notified</StatusBadge> : <StatusBadge tone="ok">Notified</StatusBadge>}
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {platformName(device)}
            {device.appVersion ? ` ${device.appVersion}` : ""}
            {sent ? ` · last notified ${sent}` : " · not notified yet"}
          </p>
        </div>
        <RowMenu label={`Actions for ${device.deviceName}`} items={[{ label: "Remove and sign out", destructive: true, onSelect: onRemove }]} />
      </div>
      {device.silence ? <p className="border-b px-4 py-2 text-sm text-amber-800 dark:text-amber-300">{SILENCE_WORDS[device.silence]}.</p> : null}
      <div className="divide-y p-4">
        {toggle("questions", "When an agent asks me something", "A question, environment values or an MCP server's request, 10 seconds after it opened, until it is answered.")}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
          <div className="min-w-0 space-y-1">
            <Label htmlFor={`${id}-finished`} className="text-sm">
              When a task finishes
            </Label>
            <p className="text-sm text-muted-foreground">When a chat's agent finished and you haven't looked at it within 30 seconds. Sub-agents report to their chat.</p>
          </div>
          <Select
            value={device.settings.finished}
            disabled={busy}
            onValueChange={(value) => onChange({ finished: value as PushFinishedMode }, `Finished tasks: ${FINISHED_LABELS[value as PushFinishedMode]}`)}
          >
            <SelectTrigger id={`${id}-finished`} className="w-full min-w-0 sm:w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(FINISHED_LABELS) as PushFinishedMode[]).map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {FINISHED_LABELS[mode]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {toggle("messages", "When an agent sends me a notification", "What an agent writes you when work is ready for your review or needs you.")}
        {toggle("attention", "When a chat stops unexpectedly", "The model provider kept failing, or a recovery waits for you.")}
        {toggle("insteadOfEmail", "Instead of email", "While this phone gets a kind of notification, its emails are not sent.")}
      </div>
    </div>
  );
}

/** Settings → Notifications: the phones that signed in to the account with the app. */
export function PushDeviceSettings() {
  const devices = api.listPushDevices.useQuery({ queryKey: [...QUERY_KEY], queryData: {} });
  const update = api.updatePushDevice.useMutation();
  const { confirm, dialog } = useConfirm();
  const payload = devices.data?.status === 200 ? devices.data.payload : null;
  // The section appears once a phone signed in: the app is in testing, not yet in the App Store, so the page doesn't
  // advertise it to everyone.
  if (!payload?.devices.length && !devices.isError) return null;
  const change = (device: PushDevice, settings: Partial<PushDeviceSettings>, label: string) =>
    update.mutate(
      { params: { deviceId: device.id }, body: { settings } },
      {
        onSuccess: () => {
          toast(label);
          void queryClient.invalidateQueries({ queryKey: [...QUERY_KEY] });
        },
        onError: () => toast.error("Could not save the phone's setting", "Please try again."),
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
    } catch {
      toast.error("Could not remove the phone", "Please try again.");
    } finally {
      void queryClient.invalidateQueries({ queryKey: [...QUERY_KEY] });
    }
  };
  return (
    <SettingsSection id="phones" title="Phones" description={`Notifications on the phones where you signed in to ${PRODUCT_NAME}'s app. Tapping one opens the chat.`}>
      {dialog}
      {devices.isError ? <ErrorState message="Could not load your phones." onRetry={() => void devices.refetch()} /> : null}
      {payload?.devices.map((device) => (
        <DeviceCard key={device.id} device={device} busy={update.isPending} onChange={(settings, label) => change(device, settings, label)} onRemove={() => void remove(device)} />
      ))}
      <MoreDetails summary="How phone notifications work">
        <p>
          A phone is notified of what {PRODUCT_NAME} emails you about: what an agent asks you, agents' notifications and chats that stopped, and, unlike
          email, every task that finishes in a top-level chat of yours unless you look at it within 30 seconds. With Instead of email on, the emails of
          what the phone is notified of are not sent; turn it off to get both.
        </p>
        <p>Signing out in the app, or removing the phone here, ends its sign-in and its notifications.</p>
      </MoreDetails>
    </SettingsSection>
  );
}
