/** A word of 500 characters: the dots of a test run, a ruled line, a table drawn with bars. */
const ENDLESS_WORD = /(?<!\S)\S{500}/;

/**
 * The class for a text that wraps anywhere and may hold an endless word: without the font's ligatures and kerning if it
 * does. Both fonts shape a character by what stands around it, and the browser shapes such a word anew for each line it
 * breaks it into, which takes the square of its length: 16,000 dots in a command's output held the page up for three
 * seconds. Without both it takes a hundredth of one.
 */
export const endlessWordClass = (text: string): string | undefined => (ENDLESS_WORD.test(text) ? "[font-kerning:none] [font-variant-ligatures:none]" : undefined);

/** An address, or another value of one word, such as a token: its start says which it is, and nobody reads the rest. The
 * page that a `data:` address holds may have spaces. */
const ADDRESS = /^(?:data:[^\s,]*,|[!-~]+$)/i;
/** What shows of a long one: three lines of a tool call's box. */
const ADDRESS_START = 240;
/** What it has to be longer by, so that a line at least is left out. */
const ADDRESS_REST = 80;

/** A value as the chat shows it where it may be a page's address: the start of a long one and "…", anything else as it is. */
export const shortAddress = (value: string): string =>
  value.length > ADDRESS_START + ADDRESS_REST && ADDRESS.test(value) ? `${value.slice(0, ADDRESS_START)}…` : value;
