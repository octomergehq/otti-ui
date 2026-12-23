import { api, queryClient } from "@/api/client";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { ErrorState, MoreDetails, SettingsSection, TOUCH_SWITCH } from "@/app/settings/settings-ui";
import { AGENT_NOTIFICATION_LIMITS, QUESTION_EMAIL_GRACE_MS, QUESTION_EMAIL_INTERVAL_MS } from "../../../shared/agent-notifications";
import { SHARE_EMAIL_LIMITS } from "../../../shared/teams";
import { PRODUCT_NAME } from "@/app/product-name";

type EmailPreference = "agentEmailNotifications" | "stoppedChatEmails" | "questionEmails" | "sharedChatEmails";

/** Settings → Notifications. Notification emails link to this page. */
export function NotificationSettings() {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const update = api.updateSettings.useMutation();
  const save = (preference: EmailPreference, enabled: boolean, label: string) => {
    update.mutate({ body: { [preference]: enabled } }, {
      onSuccess: () => {
        toast(`${label} turned ${enabled ? "on" : "off"}`);
        void queryClient.invalidateQueries({ queryKey: ["getSettings"] });
      },
      onError: () => toast.error("Could not save the notification setting", "Please try again."),
    });
  };
  const row = (id: string, preference: EmailPreference, label: string, description: string, toastLabel: string) => (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 space-y-1">
        <Label htmlFor={id} className="text-sm">
          {label}
        </Label>
        <p id={`${id}-description`} className="text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch
        id={id}
        className={`mt-0.5 ${TOUCH_SWITCH}`}
        aria-describedby={`${id}-description`}
        checked={settings.data?.payload[preference] ?? true}
        disabled={!settings.data || update.isPending}
        onCheckedChange={(enabled) => save(preference, enabled, toastLabel)}
      />
    </div>
  );

  // Mail is off for the whole installation: there is nothing to turn on or off.
  if (settings.data?.payload.installation?.email === false)
    return (
      <SettingsSection id="notifications" title="Email" description="Notification emails, when this installation sends email.">
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          This installation of {PRODUCT_NAME} sends no email, so there are no email notifications to turn on or off. Chats show what needs you instead.
        </p>
      </SettingsSection>
    );

  return (
    <SettingsSection id="notifications" title="Email" description="Emails go to your verified address and link back to the chat.">
      <div className="divide-y rounded-lg border bg-card p-4">
        {row(
          "question-emails",
          "questionEmails",
          "When an agent asks me something",
          `On by default. ${PRODUCT_NAME} emails you what an agent asks you, questions or environment values, and what an MCP server asks for, unless you answer within a minute.`,
          "Question emails",
        )}
        {row(
          "agent-email-notifications",
          "agentEmailNotifications",
          "When an agent sends me a notification",
          "On by default. An agent writes you an email when work is ready for your review or needs you while you are away.",
          "Agent notification emails",
        )}
        {row(
          "stopped-chat-emails",
          "stoppedChatEmails",
          "When a chat stops unexpectedly",
          `On by default. ${PRODUCT_NAME} emails you when a chat stops without you stopping it and waits for you.`,
          "Stopped chat emails",
        )}
        {row(
          "shared-chat-emails",
          "sharedChatEmails",
          "When someone shares a chat with me",
          `On by default. ${PRODUCT_NAME} emails you when a teammate shares a chat with you, not with the whole team.`,
          "Shared chat emails",
        )}
      </div>
      {settings.isError ? <ErrorState message="Could not load notification settings." onRetry={() => void settings.refetch()} /> : null}
      <MoreDetails summary="Limits and other emails">
        <p>
          A question email lists what a conversation asks you that is still unanswered {QUESTION_EMAIL_GRACE_MS / 1000} seconds after it was asked, and links
          to it. A conversation sends one at most every {QUESTION_EMAIL_INTERVAL_MS / 60_000} minutes; what it asks meanwhile goes in the next one, unless you
          have answered it by then. Subagents' questions are emailed too. Turning question emails off also stops those not sent yet.
        </p>
        <p>
          An agent's notifications: a conversation can send you one at most every {AGENT_NOTIFICATION_LIMITS.conversationIntervalMs / 60_000} minutes, and all
          agents together at most {AGENT_NOTIFICATION_LIMITS.accountPerHour} an hour and {AGENT_NOTIFICATION_LIMITS.accountPerDay} a day. Turning agent
          notifications off also stops those not sent yet.
        </p>
        <p>
          A chat stops unexpectedly when the model provider kept failing, recovery of an interrupted step found records it could not verify, or the agent
          reported a critical platform problem. Processes the agent started keep running.
        </p>
        <p>
          Subagents report to the chat that started them instead, unless you turned on Notify me on completion for one. Notify me on completion in a running chat
          emails you once when that run finishes; if the agent emailed you shortly before, you get only the agent's email. With question emails off, it also
          emails you when the run ends or waits while the agent asks you something.
        </p>
        <p>
          Shared chats: a teammate who shares a chat with you, not with the whole team, chooses whether you are emailed about it. The same chat emails you at
          most once a day, and all of them together at most {SHARE_EMAIL_LIMITS.perRecipientPerDay} times a day. Turning them off also stops those not sent yet.
        </p>
      </MoreDetails>
    </SettingsSection>
  );
}
