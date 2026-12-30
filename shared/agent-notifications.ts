/** The emails a chat sends: the account's switches and the limits the server enforces. Pure constants and helpers,
 * shared by the runtime, the settings API and the Settings page. */

/** `user.settings` is JSON text; anything unreadable counts as no preferences. */
export function parseAccountSettings(value: unknown): unknown {
  if (typeof value !== "string" || !value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

/** The kinds of emails a chat sends, each by the account setting that turns it on and off: an agent asks something, an
 * agent's own message, a finished task, a chat that stopped without being asked to, and a chat that someone shared. */
export const CHAT_EMAIL_KINDS = ["questionEmails", "agentEmailNotifications", "finishedChatEmails", "stoppedChatEmails", "sharedChatEmails"] as const;
export type ChatEmailKind = (typeof CHAT_EMAIL_KINDS)[number];

const setting = (settings: unknown, name: string): unknown => (settings && typeof settings === "object" ? (settings as Record<string, unknown>)[name] : undefined);

/** The switch over all emails from chats, on until the account turned it off. Off, a chat emails nothing, and the kinds'
 * own switches keep what they say for when it is on again. */
export const chatEmailsEnabled = (settings: unknown): boolean => setting(settings, "chatEmails") !== false;
/** What a kind's own switch says, whatever the one over all of them does: Settings shows it. Each is on until the account
 * turned it off, but the one for finished tasks, which is off until the account turned it on. */
export const chatEmailKindOn = (settings: unknown, kind: ChatEmailKind): boolean =>
  kind === "finishedChatEmails" ? setting(settings, kind) === true : setting(settings, kind) !== false;
/** Whether the account gets the emails of a kind: its switch and the one over all of them are on. */
export const chatEmailKindEnabled = (settings: unknown, kind: ChatEmailKind): boolean => chatEmailsEnabled(settings) && chatEmailKindOn(settings, kind);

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

/** A finished task is emailed once its chat has gone unseen for this long after it: whoever watches it gets no email. */
export const FINISHED_EMAIL_GRACE_MS = 60_000;
/** Nor is it when an agent notification from the same run was sent at most
 * this long before the run finished: that message stands for the run. */
export const AGENT_NOTIFICATION_COMPLETION_WINDOW_MS = 10 * 60_000;

/** Query parameter on a conversation URL that opens an agent notification modal. */
export const AGENT_NOTIFICATION_LINK_PARAM = "notification";
const AGENT_NOTIFICATION_ID_MAX_LENGTH = 128;

/** The agent notification ID named by a chat address (`?notification=…`); null for none. */
export function readAgentNotificationLink(search: string): string | null {
  const id = new URLSearchParams(search).get(AGENT_NOTIFICATION_LINK_PARAM)?.trim();
  return id && id.length <= AGENT_NOTIFICATION_ID_MAX_LENGTH ? id : null;
}
