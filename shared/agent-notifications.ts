/** Agent notification emails, stopped-chat emails, question emails and
 * shared-chat emails: the account preferences and the limits r5d enforces. Pure
 * constants and helpers, shared by the runtime, the settings API and the
 * Settings page. */

/** `user.settings` is JSON text; anything unreadable counts as no preferences. */
export function parseAccountSettings(value: unknown): unknown {
  if (typeof value !== "string" || !value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

/** Emails from agents are on unless the account turned them off. */
export function agentEmailNotificationsEnabled(settings: unknown): boolean {
  return !(settings && typeof settings === "object" && "agentEmailNotifications" in settings && settings.agentEmailNotifications === false);
}

/** Emails about a chat that stopped without the user asking are on
 * unless the account turned them off. */
export function stoppedChatEmailsEnabled(settings: unknown): boolean {
  return !(settings && typeof settings === "object" && "stoppedChatEmails" in settings && settings.stoppedChatEmails === false);
}

/** Emails about an agent asking the user something are on unless the
 * account turned them off. */
export function questionEmailsEnabled(settings: unknown): boolean {
  return !(settings && typeof settings === "object" && "questionEmails" in settings && settings.questionEmails === false);
}

/** Emails that tell someone a chat was shared with them are on unless the
 * account turned them off. */
export function sharedChatEmailsEnabled(settings: unknown): boolean {
  return !(settings && typeof settings === "object" && "sharedChatEmails" in settings && settings.sharedChatEmails === false);
}

/** A request to the user is emailed once it has been open this long:
 * a user who answers at once gets no email. */
export const QUESTION_EMAIL_GRACE_MS = 60_000;
/** A conversation emails the user about its open requests at most once in
 * this interval; requests asked meanwhile wait for the next email. */
export const QUESTION_EMAIL_INTERVAL_MS = 10 * 60_000;

export const AGENT_NOTIFICATION_SUBJECT_MAX = 120;
export const AGENT_NOTIFICATION_MESSAGE_MAX = 2000;

export const AGENT_NOTIFICATION_LIMITS = {
  /** One notification per conversation in this interval. */
  conversationIntervalMs: 10 * 60_000,
  /** Notifications per account in any rolling hour and day, across conversations. */
  accountPerHour: 10,
  accountPerDay: 30,
  /** An identical subject and message in the same conversation is refused for this long. */
  duplicateWindowMs: 24 * 60 * 60_000,
} as const;

/** A "Notify me on completion" email is not sent when an agent notification
 * from the same run was sent at most this long before the run finished. */
export const AGENT_NOTIFICATION_COMPLETION_WINDOW_MS = 10 * 60_000;

/** Query parameter on a conversation URL that opens an agent notification modal. */
export const AGENT_NOTIFICATION_LINK_PARAM = "notification";
const AGENT_NOTIFICATION_ID_MAX_LENGTH = 128;

/** The agent notification ID named by a chat address (`?notification=…`); null for none. */
export function readAgentNotificationLink(search: string): string | null {
  const id = new URLSearchParams(search).get(AGENT_NOTIFICATION_LINK_PARAM)?.trim();
  return id && id.length <= AGENT_NOTIFICATION_ID_MAX_LENGTH ? id : null;
}
