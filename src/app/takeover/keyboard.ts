/**
 * Typing into what a live picture shows, through a hidden text field that
 * holds the focus, which is also what makes a phone's keyboard appear.
 *
 * Special keys and shortcuts go as keys. Characters go as keys from a physical
 * keyboard; what a phone's keyboard, an input method or autocorrect makes goes
 * as the difference it made to the field: removed characters as Backspace,
 * added text as text. After a dead key the field shows an accent that waits for
 * its letter: it goes with the letter, or once it turns out to be meant itself.
 * Paste sends this device's clipboard, never the source's, but for a source
 * whose own clipboard the person uses too (`ownClipboard`): what they copied
 * there since they came to this page is pasted there.
 */
import { TAKEOVER_MAX_TEXT, TAKEOVER_MODIFIER, type TakeoverHandInput } from "@ricsam/r5d-api/takeover-protocol";
import { coarsePointer } from "./device";
import { modifierMask } from "./hand";

/** Zero-width spaces before the caret of the hidden field, so that a phone's
 * Backspace always has something to delete and reports it. */
const SENTINEL = "\u200b".repeat(8);
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph", "Fn", "OS"]);
/** What the field shows after a dead key, until the next key says what it goes on. */
const ACCENT = /^[\p{Mn}´`¨^ˆ~˜¸ˇ˘˙˚°˝˛¯'"΄΅]$/u;
/** A key's name, such as Enter or F5. A key may also give two characters: an accent and a letter it doesn't go on. */
const KEY_NAME = /^[A-Z][A-Za-z0-9]+$/;
/** A key that is held down repeats no faster than this: the source would go on with it after it was let go. */
const REPEAT_MS = 24;

/** How many characters a person sees in `text`: one Backspace deletes one. */
function graphemes(text: string): number {
  if (!text) return 0;
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Segmenter) return [...new Segmenter(undefined, { granularity: "grapheme" }).segment(text)].length;
  return [...text].length;
}

export type KeyboardOptions = {
  send(event: TakeoverHandInput): void;
  /** Pasted text, as long as it is. */
  paste(text: string): void;
  /** Whether the source is a Mac, whose shortcuts are Command's. */
  macHost(): boolean;
  /** Whether a person copies and pastes within the source, as on a computer. */
  ownClipboard?(): boolean;
  /** Modifiers held on the page for the next key, such as a phone's ⌘ (a mask as the input's); taken by it. */
  takeHeld?(): number;
  /** The field got the focus, or lost it: a phone's keyboard opened or closed. */
  typing(focused: boolean): void;
};

export type TypingField = {
  /** Starts the field afresh: the caret moved at the source, or a line ended. */
  reset(): void;
  unbind(): void;
};

/** One press of a key: down and up. */
export function pressKey(send: (event: TakeoverHandInput) => void, key: string, code = key, modifiers = 0): void {
  send({ kind: "key", type: "down", key, code, modifiers });
  send({ kind: "key", type: "up", key, code, modifiers });
}

/** Text in pieces the protocol takes. */
export function sendText(send: (event: TakeoverHandInput) => void, text: string): void {
  for (let start = 0; start < text.length; start += TAKEOVER_MAX_TEXT) send({ kind: "text", text: text.slice(start, start + TAKEOVER_MAX_TEXT) });
}

export function bindKeyboard(field: HTMLTextAreaElement, options: KeyboardOptions): TypingField {
  const { send } = options;
  /** The field's text before its last change, and the keys sent down (by code) that wait for their key up. */
  let previous = SENTINEL;
  let composing = false;
  /** Something was copied at the source, and the person hasn't been in another window or app since: that is what they
   * paste. */
  let copied = false;
  let repeatedAt = 0;
  const forwarded = new Map<string, string>();
  const clear = () => {
    field.value = SENTINEL;
    field.setSelectionRange(SENTINEL.length, SENTINEL.length);
    previous = SENTINEL;
  };
  clear();
  /** What changed in the field since it was last passed on: how many characters went, and what came. */
  const change = () => {
    const current = field.value;
    let prefix = 0;
    while (prefix < previous.length && prefix < current.length && previous[prefix] === current[prefix]) prefix++;
    return { current, removed: graphemes(previous.slice(prefix)), added: current.slice(prefix) };
  };
  /** Passes that on. */
  const pass = () => {
    const { current, removed, added } = change();
    for (let index = 0; index < removed; index++) pressKey(send, "Backspace", "Backspace", options.takeHeld?.() ?? 0);
    const held = added ? (options.takeHeld?.() ?? 0) : 0;
    // A letter typed while ⌘ is held on the page is a shortcut.
    if (held && [...added].length === 1) {
      pressKey(send, added, "", held);
      return clear();
    }
    sendText(send, added);
    previous = current;
    if (!composing && (current.length > 200 || !current.startsWith(SENTINEL.slice(0, 2)))) clear();
  };
  const reset = () => {
    pass();
    clear();
  };
  const mask = (event: KeyboardEvent) => modifierMask(event, options.macHost());
  const keyDown = (event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229 || ["Process", "Unidentified", "Dead"].includes(event.key) || MODIFIER_KEYS.has(event.key)) return;
    const modifiers = mask(event), letter = event.key.toLowerCase();
    // What copies and pastes at the source: a Mac's Command, another system's Control.
    if (modifiers & (options.macHost() ? TAKEOVER_MODIFIER.Meta : TAKEOVER_MODIFIER.Control)) {
      if (letter === "c" || letter === "x") copied = options.ownClipboard?.() === true;
      // The paste event brings this device's clipboard instead of the source's.
      if (letter === "v" && !copied) return;
    }
    if (event.repeat) {
      if (event.timeStamp - repeatedAt < REPEAT_MS) return event.preventDefault();
      repeatedAt = event.timeStamp;
    }
    const character = [...event.key].length === 1;
    // Two characters: they arrive through the field.
    if (!character && !KEY_NAME.test(event.key)) return;
    if (character && !event.metaKey && !event.ctrlKey) {
      // A phone's keyboard: its text arrives through the field.
      if (coarsePointer()) return;
      event.preventDefault();
      // Option's characters (é, ™) are text: with Option held the source would type something else.
      if (event.altKey) return send({ kind: "text", text: event.key });
    } else event.preventDefault();
    forwarded.set(event.code || event.key, event.key);
    send({ kind: "key", type: "down", key: event.key, code: event.code, modifiers: modifiers | (options.takeHeld?.() ?? 0) });
    // The caret moved at the source, or a line ended: the field starts afresh.
    if (!character) reset();
  };
  const keyUp = (event: KeyboardEvent) => {
    const id = event.code || event.key;
    const key = forwarded.get(id);
    if (key === undefined) return;
    forwarded.delete(id);
    event.preventDefault();
    // The key that went down: with Shift let go first, "A" comes up as "a".
    send({ kind: "key", type: "up", key, code: event.code, modifiers: mask(event) });
  };
  const beforeInput = (event: InputEvent) => {
    if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") {
      event.preventDefault();
      reset();
      pressKey(send, "Enter", "Enter", options.takeHeld?.() ?? 0);
    }
  };
  const input = (event: Event) => {
    if (composing) {
      const { removed, added } = change();
      // An accent and nothing else. Typed at the source and deleted for its letter, it would take the character before it
      // along wherever a field takes no accent alone.
      if (!removed && ACCENT.test(added) && (event as InputEvent).data === added) return;
    }
    pass();
  };
  const compositionStart = () => {
    composing = true;
  };
  const compositionEnd = () => {
    composing = false;
    // An accent that still waits is meant itself.
    pass();
    setTimeout(() => {
      if (!composing && field.value.length > 100) reset();
    }, 0);
  };
  const paste = (event: ClipboardEvent) => {
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (text) options.paste(text);
  };
  const focus = () => options.typing(true);
  const blur = () => {
    options.typing(false);
    // Keys held while the field lost focus are let go.
    for (const [code, key] of forwarded) send({ kind: "key", type: "up", key, code, modifiers: 0 });
    forwarded.clear();
  };
  // Another window or app: what is copied there is what they paste next.
  const away = () => (copied = false);
  window.addEventListener("blur", away);
  field.addEventListener("keydown", keyDown);
  field.addEventListener("keyup", keyUp);
  field.addEventListener("beforeinput", beforeInput);
  field.addEventListener("input", input);
  field.addEventListener("compositionstart", compositionStart);
  field.addEventListener("compositionend", compositionEnd);
  field.addEventListener("paste", paste);
  field.addEventListener("focus", focus);
  field.addEventListener("blur", blur);
  return {
    reset,
    unbind() {
      window.removeEventListener("blur", away);
      field.removeEventListener("keydown", keyDown);
      field.removeEventListener("keyup", keyUp);
      field.removeEventListener("beforeinput", beforeInput);
      field.removeEventListener("input", input);
      field.removeEventListener("compositionstart", compositionStart);
      field.removeEventListener("compositionend", compositionEnd);
      field.removeEventListener("paste", paste);
      field.removeEventListener("focus", focus);
      field.removeEventListener("blur", blur);
    },
  };
}
