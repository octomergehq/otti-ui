/**
 * Chat tags: a user's lower-case labels for their chats, each with a
 * colour from a fixed palette. Shared by the API, which validates them, and
 * the sidebar, which normalizes what the user types.
 */

/** 1 to 32 characters: letters, digits and single inner dashes. */
export const CHAT_TAG_NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const CHAT_TAG_NAME_MAX_LENGTH = 32;

export function isValidChatTagName(name: string): boolean {
  return name.length >= 1 && name.length <= CHAT_TAG_NAME_MAX_LENGTH && CHAT_TAG_NAME_PATTERN.test(name);
}

/**
 * What the user typed, as a tag name in the making: lower case, whitespace and
 * underscores become dashes, other characters are dropped, dashes never
 * repeat and none leads. A trailing dash stays while typing, so `bug-` can
 * become `bug-fix`, but it can't be saved: `isValidChatTagName` decides that.
 */
export function normalizeChatTagInput(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, CHAT_TAG_NAME_MAX_LENGTH);
}

/** The palette. Each colour reads in light and dark mode (see TAG_COLOR_CLASSES in the sidebar). */
export const CHAT_TAG_COLORS = ["gray", "red", "orange", "amber", "green", "teal", "blue", "violet", "pink"] as const;
export type ChatTagColor = (typeof CHAT_TAG_COLORS)[number];

export function isChatTagColor(value: unknown): value is ChatTagColor {
  return typeof value === "string" && (CHAT_TAG_COLORS as readonly string[]).includes(value);
}

/** A new tag's colour, from its name: the same name always gets the same colour. Gray is left for the user to choose. */
export function defaultChatTagColor(name: string): ChatTagColor {
  let hash = 0;
  for (const character of name) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  const choices = CHAT_TAG_COLORS.filter((color) => color !== "gray");
  return choices[hash % choices.length]!;
}

export type ChatTag = { id: string; name: string; color: ChatTagColor };
