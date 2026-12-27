/**
 * A project's icon: one or two characters, or an emoji, on a colour. The app works both out from the project unless its
 * owner chose one of them (`ProjectIcon`, `projects.icon`); null where all of it is automatic. Colours are stored by
 * name: how each looks is the app's (src/app/sidebar/project-icons.ts).
 */

/** The colours to choose from. Red is last: the app never picks it by itself, as it reads as a failure. */
export const ICON_COLORS = ["teal", "violet", "orange", "blue", "pink", "slate", "green", "purple", "sky", "red"] as const;
export type IconColor = (typeof ICON_COLORS)[number];

/** What a project's owner chose of its icon; what is absent is automatic. */
export type ProjectIcon = { color?: IconColor; text?: string };

/** An emoji can be several characters joined into one (a family, a flag): long enough for each. */
export const ICON_TEXT_MAX_LENGTH = 32;

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;
/** What shows nothing or moves the text beside it: spaces, control characters, direction overrides, unassigned. */
const NOT_SHOWN = /[\p{Z}\p{Cc}\p{Cs}\p{Co}\p{Cn}\u202a-\u202e\u2066-\u2069]/u;
const SHOWN = /[\p{L}\p{N}\p{P}\p{S}]/u;

export const isEmoji = (text: string): boolean => EMOJI.test(text);

/** The characters as a person counts them: a letter with its accents is one, and so is an emoji of several parts. */
const characters = (text: string): string[] => [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map(({ segment }) => segment);

/** `value` as an icon's text: one emoji, or one or two other characters; null for anything else. */
export function iconText(value: string): string | null {
  const text = value.trim().normalize("NFC");
  if (!text || text.length > ICON_TEXT_MAX_LENGTH || NOT_SHOWN.test(text)) return null;
  const shown = characters(text);
  return shown.length <= (shown.some(isEmoji) ? 1 : 2) && shown.every((character) => SHOWN.test(character)) ? text : null;
}
