/** What the page of a computer's screen says when the picture can't: why there is none, how the user's turn on it ended,
 * and what became of something they did. */
import { COMPUTER_IDLE_MS, type ComputerChat, type ComputerNotice, type ComputerReleaseReason } from "@ricsam/r5d-api/computer-takeover-protocol";

const IDLE_MINUTES = COMPUTER_IDLE_MS / 60_000;
const COMES_BACK = "This page connects by itself once it is back.";

export type ScreenWords = { title: string; text: string };

/** Why the screen isn't there, by the server's code for it (`message` says more); null while it is only connecting. */
export function awayWords(name: string, code: string | null, message: string | null): ScreenWords | null {
  switch (code) {
    case "computer_away":
      return { title: `${name} isn’t connected`, text: [message, COMES_BACK].filter(Boolean).join(" ") };
    case "window_away":
      return { title: `${name}’s window doesn’t answer`, text: `Its worker is connected, but the VM’s window doesn’t show the screen. It may be starting again. ${COMES_BACK}` };
    case "computer_update_required":
      return { title: `${name} can’t show its screen yet`, text: [message, COMES_BACK].filter(Boolean).join(" ") };
    default:
      return null;
  }
}

/** Why the user no longer has the screen, when it wasn't them who gave it back here. */
export function returnedWords(reason: ComputerReleaseReason | undefined): string | null {
  switch (reason) {
    case "idle":
      return `You did nothing for ${IDLE_MINUTES} minutes, so agents have the screen again.`;
    case "expired":
      return "You were away for a while, so agents have the screen again.";
    case "other_device":
      return "You took the screen over on another device.";
    default:
      return null;
  }
}

const NOTICES: Record<ComputerNotice, ScreenWords> = {
  no_password_field: { title: "No password field has the focus", text: "Click the field first, then have the Mac type the password." },
  no_password: { title: "The Mac doesn’t know this VM’s password", text: "Type it yourself." },
  keychain_locked: { title: "The Mac’s keychain is locked", text: "Unlock the Mac, or type the password yourself." },
  paste_refused: { title: "The password field took no pasted text", text: "Some of it has no key on the VM’s keyboard layout." },
  cannot_type: { title: "Some characters weren’t typed", text: "They have no key on the VM’s keyboard layout, and its clipboard can’t be used." },
  input_failed: { title: "The VM’s window didn’t take that", text: "Try it again." },
};
/** A worker's own words, in quotes they can't end. */
const quoted = (words: string) => `“${words.replace(/[“”]/g, '"').slice(0, 200)}”`;
/** What became of something the user did, by the worker's code. A later release's code says what its message does. */
export const noticeWords = (code: string, message: string | undefined): ScreenWords => (NOTICES as Record<string, ScreenWords | undefined>)[code] ?? { title: "That didn’t work", text: message ? quoted(message) : "" };

export const chatName = (chat: ComputerChat) => (chat.name ? `“${chat.name}”` : "A chat");

/** 0:42 */
export const minutesAndSeconds = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
