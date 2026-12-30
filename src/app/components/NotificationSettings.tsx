import { api, queryClient } from "@/api/client";
import { toast } from "@/components/ui/toast";
import { ErrorState, SettingsSection } from "@/app/settings/settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import type { ChatEmailKind } from "../../../shared/agent-notifications";
import { NOTIFICATION_KINDS, NotificationCard, NotificationSwitch } from "./notification-card";

/** Settings → Notifications → Email: what the account's chats email it about. Every such email also has a link that turns
 * all of them off, and that page links here. */
export function NotificationSettings() {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const update = api.updateSettings.useMutation();
  const values = settings.data?.payload;
  const save = (preference: "chatEmails" | ChatEmailKind, label: string, on: boolean) => {
    update.mutate({ body: { [preference]: on } }, {
      onSuccess: () => {
        toast(`${label}: ${on ? "on" : "off"}`);
        void queryClient.invalidateQueries({ queryKey: ["getSettings"] });
      },
      onError: () => toast.error("Could not save the notification setting", "Please try again."),
    });
  };
  const kind = (preference: ChatEmailKind, label: string) => (
    <NotificationSwitch label={label} checked={values?.[preference] ?? preference !== "finishedChatEmails"} onChange={(on) => save(preference, label, on)} />
  );

  // Mail is off for the whole installation: there is nothing to turn on or off.
  if (values?.installation?.email === false)
    return (
      <SettingsSection id="notifications" title="Email" description="Notification emails, when this installation sends email.">
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          This installation of {PRODUCT_NAME} sends no email. Needs you, above your chats, shows what waits for you.
        </p>
      </SettingsSection>
    );

  return (
    <SettingsSection id="notifications" title="Email">
      <NotificationCard
        title="Emails from chats"
        note={values?.installation?.chatEmails === false ? "No chat sends emails at the moment." : null}
        on={values?.chatEmails ?? true}
        busy={!values || update.isPending}
        onChange={(on) => save("chatEmails", "Emails from chats", on)}
      >
        {kind("questionEmails", NOTIFICATION_KINDS.question)}
        {kind("agentEmailNotifications", NOTIFICATION_KINDS.message)}
        {kind("finishedChatEmails", NOTIFICATION_KINDS.finished)}
        {kind("stoppedChatEmails", NOTIFICATION_KINDS.stopped)}
        {kind("sharedChatEmails", NOTIFICATION_KINDS.shared)}
      </NotificationCard>
      {settings.isError ? <ErrorState message="Could not load notification settings." onRetry={() => void settings.refetch()} /> : null}
    </SettingsSection>
  );
}
