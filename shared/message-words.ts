/**
 * What a message says in words, for the names made from its start: a new chat's, until its agent names it, and the
 * branch New Chat suggests for it.
 *
 * A message also holds addresses. The composer shows most of them as chips and writes them out in full: a pasted
 * picture is `[$OTTI_ROOT/artifacts/$OTTI_SESSION_ID/image.png]`, a mentioned chat `https://…/t/acme/s/<id>`, a skill
 * `[/deploy]($OTTI_ROOT/skills/deploy/SKILL.md)`. No name is made of one:
 *
 * - a link and a mentioned chat are left out; a Markdown link keeps its text, a skill its name (`/deploy`);
 * - a picture, a recording and a video are left out: a pasted one's name says nothing (`image-22.png`);
 * - another file is its own name (`checkout-spec.pdf`), without the folders above it.
 *
 * What only stood around an address goes with it: its brackets or quotes, the colon before it at the end, the comma
 * after it at the start. The rest is the message's text as it is.
 */
import { workerMediaType } from "./worker-file-types";

/** Where an address was: a control character, which the text has none of by then. */
const GONE = "\u0000";
/** A name is made of the start of the words, so only a message's start is read, far more than any name holds. */
const READ_LENGTH = 8_000;

const PICTURE = /\.(?:apng|avif|bmp|gif|hei[cf]|ico|jpe?g|png|svg|tiff?|webp)$/i;
const EXTENSION = /[^.]\.[a-z0-9]{1,10}$/i;

/** `[text](address)` and `![text](address)`, whose address may hold a pair of brackets of its own. */
const MARKDOWN_LINK = /(!?)\[((?:[^[\]]|\[[^[\]]*\])*)\]\( ?(?:<[^<>]*>|(?:[^ ()<>]|\([^ ()]*\))+)(?: (?:"[^"]*"|'[^']*'))? ?\)/g;
/** A file as the composer writes it, in brackets. */
const FILE_REFERENCE = /\[(\$OTTI_ROOT\/[^\]]+)\]/g;
const FILE_PATH = /\$OTTI_ROOT(?:\/[^\s<>"'`“”‘’()[\]]*)?/g;
/** An address with its scheme (`https://…`, `ssh://…`), or one that starts with `www.`. */
const ADDRESS = /(?:(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/|\bwww\.)[^\s<>"`“”]+/gi;

const CLOSING: Record<string, string> = { "(": ")", "[": "]", "{": "}" };

/** Where an address in a sentence ends: before what ends the sentence, and before a bracket the address didn't open. */
function addressEnd(address: string): number {
  const unopened: Record<string, number> = { ")": 0, "]": 0, "}": 0 };
  for (const character of address) {
    if (character in unopened) unopened[character]! += 1;
    else if (character in CLOSING) unopened[CLOSING[character]!]! -= 1;
  }
  let end = address.length;
  for (; end > 0; end--) {
    const last = address[end - 1]!;
    if (/[.,:;!?'’*_~|…]/.test(last)) continue;
    if (!((unopened[last] ?? 0) > 0)) break;
    unopened[last]! -= 1;
  }
  return end;
}

/** The files of the chat's own folder that a message names, by their names. */
export function namedFiles(message: string): string[] {
  return [...message.matchAll(/\[\$OTTI_ROOT\/artifacts\/[^\]\s/]+\/([^\]\s/]+)\]/g)].map((match) => match[1]!);
}

/** What stands for the reference of `length` characters at `at` in a text: `name`, apart from the words it touches. The
 * composer's chip needs no space beside it, a name does. */
export function apartFromWords(text: string, at: number, length: number, name: string): string {
  const space = (index: number) => (/[\p{L}\p{N}[]/u.test(text[index] ?? "") ? " " : "");
  return `${space(at - 1)}${name}${space(at + length)}`;
}

/** A file's name, or nothing for a picture, a recording, a video and a folder. */
function fileWord(path: string): string {
  const name = path.replace(/[?#].*$/, "").split("/").at(-1)!;
  return EXTENSION.test(name) && !PICTURE.test(name) && !workerMediaType(name) ? name : GONE;
}

/** Drops the brackets, quotes and emphasis that held nothing but an address. */
function unwrapped(text: string): string {
  for (;;) {
    const next = text.replace(/\( ?\0 ?\)|\[ ?\0 ?\]|\{ ?\0 ?\}|< ?\0 ?>|" ?\0 ?"|' ?\0 ?'|“ ?\0 ?”|‘ ?\0 ?’|([*_~`]{1,3}) ?\0 ?\1/g, GONE);
    if (next === text) return text;
    text = next;
  }
}

/** The line of a message that stands for it in a list, as written: its first that says more than which files it has, else
 * its first with something on it. */
export function titleLine(message: string): string {
  const lines = message.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => line.replace(FILE_REFERENCE, "").trim()) ?? lines[0] ?? "";
}

/** The message's words on one line; empty for a message that holds nothing else than addresses. */
export function messageWords(message: string): string {
  const text = message
    .slice(0, READ_LENGTH)
    .replace(/[\s\p{Cc}]+/gu, " ")
    .replace(MARKDOWN_LINK, (_link, picture: string, label: string) => (picture || !label.trim() ? GONE : label))
    .replace(FILE_REFERENCE, (reference: string, path: string, at: number, text: string) => apartFromWords(text, at, reference.length, fileWord(path)))
    .replace(FILE_PATH, (path) => {
      const end = addressEnd(path);
      return `${fileWord(path.slice(0, end))}${path.slice(end)}`;
    })
    .replace(ADDRESS, (address) => `${GONE}${address.slice(addressEnd(address))}`);
  return unwrapped(text)
    .replace(/^[ ,.;:!?…–—-]*\0[ \0,.;:!?…–—-]*/, "")
    .replace(/(?<![ \0:,–—-])[ \0:,–—-]*\0 ?$/, "")
    .replace(/ ?\0[ \0]*([,.;:!?…)\]])/g, "$1")
    .replace(/ ?\0[ \0]*/g, " ")
    .trim();
}
