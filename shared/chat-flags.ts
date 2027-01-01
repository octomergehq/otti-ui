/**
 * Flagged chats, and the other chats that need the user.
 *
 * An agent alerts the user in two ways: it asks them something, or it flags its chat, which says only that they are to open it. Needs
 * you lists the chats with either one. Opening a chat changes nothing: a flag stands until the user takes it off or writes in the
 * chat, and a question until it is answered or dismissed. Both can be snoozed.
 */

/** A chat in Needs you, by its main session: it is flagged, or one of its agents asks something, which can be a sub-agent, or waits for the user to go on.
 * While all of that is snoozed it is neither, and `snoozedUntil` says when the first of it is back. */
export type NeedsYouChat = { id: string; flagged: boolean; asks: boolean; snoozedUntil: string | null };

/** The furthest a chat is snoozed, in days from now. */
export const SNOOZE_MAX_DAYS = 365;
