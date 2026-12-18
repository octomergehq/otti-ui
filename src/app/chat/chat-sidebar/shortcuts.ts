/**
 * The chat page's keyboard shortcuts of the large-desktop layout: ⌘⌥B (Ctrl+Alt+B) folds and opens the chat's
 * sidebar, and ⌘⇧F (Ctrl+Shift+F) opens Search conversation at every width, leaving the browser's own ⌘F to the
 * browser. Each says itself as the person's keyboard does: Command's and Option's on a Mac, Control's and Alt's
 * elsewhere.
 */

/** Whether the keyboard is an Apple device's, whose shortcuts take Command and Option. */
export function isApplePlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

/** A shortcut: its keys as the person's keyboard writes them (`label`), as `aria-keyshortcuts` names them, and the test
 * of a keydown. */
export type PageShortcut = { label: string; aria: string; matches: (event: KeyboardEvent) => boolean };

/** ⌘⌥B / Ctrl+Alt+B: folds the chat's sidebar, or opens it. By the key's code: Option changes the Mac's character. */
export function foldSidebarShortcut(): PageShortcut {
  const apple = isApplePlatform();
  return {
    label: apple ? "⌘⌥B" : "Ctrl+Alt+B",
    aria: apple ? "Meta+Alt+B" : "Control+Alt+B",
    matches: (event) =>
      event.code === "KeyB" && event.altKey && !event.shiftKey && (apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey),
  };
}

/** ⌘⇧F / Ctrl+Shift+F: Search conversation. */
export function searchConversationShortcut(): PageShortcut {
  const apple = isApplePlatform();
  return {
    label: apple ? "⌘⇧F" : "Ctrl+Shift+F",
    aria: apple ? "Meta+Shift+F" : "Control+Shift+F",
    matches: (event) =>
      event.key.toLowerCase() === "f" && event.shiftKey && !event.altKey && (apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey),
  };
}

/** A terminal's or the code editor's own keys: they take every keystroke, a page's shortcut never one of theirs. */
const OWN_KEYS = ".xterm, [data-terminal], .monaco-editor";

/** Where a keystroke is someone's typing (a field, an editor, a terminal): the sidebar's shortcut leaves it alone there,
 * as ⌘U does (RootLayout). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable ||
    !!target.closest(`[contenteditable="true"], ${OWN_KEYS}`)
  );
}

/** Where Search conversation's shortcut doesn't reach: a terminal or the code editor, whose keys they are, and a dialog
 * over the page (its chat isn't the one on screen, or something else has the person's attention). From the
 * composer it does: searching the conversation while writing to it is what it is for. */
export function isOutsideChatTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return !!target.closest(`${OWN_KEYS}, [role="dialog"], [role="alertdialog"]`);
}
