/**
 * What became of an email that told someone something (a team invitation, a chat shared with them), as those who asked for
 * it read it.
 */
import type { ReactNode } from "react";
import { Loader2, Mail, MailCheck, MailWarning, MailX } from "lucide-react";
import { cn } from "@/lib/utils";
import { relativeTime } from "./team-ui";

export type EmailDelivery = {
  status: "queued" | "sent" | "unknown" | "failed" | "not_sent";
  reason: string | null;
  requestedAt: string;
  finishedAt: string | null;
};

/** Why an email was not sent, by the server's reason; any other is only "Not emailed". */
const NOT_SENT: Readonly<Record<string, string>> = {
  mail_off: "Not emailed: this installation doesn't send email",
  rate_limited: "Not emailed: daily email limit reached",
  no_email: "Not emailed: no verified email address",
  paused: "Not emailed: no chat sends emails right now",
  disabled: "Not emailed: they turned these emails off",
  emailed_recently: "Not emailed again: they got one about this chat in the last 24 hours",
};

/** An email in words, with its icon. `reached`: it may have reached them, or may still. */
export function emailDeliveryState(delivery: EmailDelivery | null): { icon: ReactNode; text: string; reached: boolean } {
  const icon = (Icon: typeof Mail, className?: string) => <Icon aria-hidden="true" className={cn("h-3.5 w-3.5 shrink-0", className)} />;
  if (!delivery) return { icon: icon(Mail), text: "Not emailed", reached: false };
  switch (delivery.status) {
    case "queued":
      return { icon: <Loader2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin" />, text: "Sending the email…", reached: true };
    case "sent":
      return { icon: icon(MailCheck, "text-emerald-600 dark:text-emerald-400"), text: `Emailed ${relativeTime(delivery.finishedAt ?? delivery.requestedAt)}`, reached: true };
    case "unknown":
      return { icon: icon(MailWarning, "text-amber-600 dark:text-amber-400"), text: `Emailed ${relativeTime(delivery.requestedAt)}, not confirmed`, reached: true };
    case "failed":
      return { icon: icon(MailX, "text-destructive"), text: "The email could not be sent", reached: false };
    default:
      return { icon: icon(MailX), text: NOT_SENT[delivery.reason ?? ""] ?? "Not emailed", reached: false };
  }
}
