/** A word of 500 characters: the dots of a test run, a ruled line, a table drawn with bars. */
const ENDLESS_WORD = /(?<!\S)\S{500}/;

/**
 * The class for a text that wraps anywhere and may hold an endless word: without the font's ligatures and kerning if it
 * does. Both fonts shape a character by what stands around it, and the browser shapes such a word anew for each line it
 * breaks it into, which takes the square of its length: 16,000 dots in a command's output held the page up for three
 * seconds. Without both it takes a hundredth of one.
 */
export const endlessWordClass = (text: string): string | undefined => (ENDLESS_WORD.test(text) ? "[font-kerning:none] [font-variant-ligatures:none]" : undefined);
