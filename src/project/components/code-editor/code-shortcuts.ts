import { isApplePlatform, type PageShortcut } from "@/app/chat/chat-sidebar/shortcuts";

/**
 * The code viewer's own shortcuts, as VS Code's: ⌘P (Ctrl+P) Go to file, from anywhere on a page
 * that shows the viewer, and ⌘⇧F (Ctrl+Shift+F) its Search, from within the viewer (elsewhere on a chat's page it
 * stays Search conversation). Command's on a Mac, Control's elsewhere.
 */
const modifier = (event: KeyboardEvent, apple: boolean) => (apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);

/** ⌘P / Ctrl+P: Go to file. */
export function goToFileShortcut(): PageShortcut {
  const apple = isApplePlatform();
  return {
    label: apple ? "⌘P" : "Ctrl+P",
    aria: apple ? "Meta+P" : "Control+P",
    matches: (event) => event.key.toLowerCase() === "p" && !event.shiftKey && !event.altKey && modifier(event, apple),
  };
}

/** ⌘⇧F / Ctrl+Shift+F: Search the branch's files. */
export function searchFilesShortcut(): PageShortcut {
  const apple = isApplePlatform();
  return {
    label: apple ? "⌘⇧F" : "Ctrl+Shift+F",
    aria: apple ? "Meta+Shift+F" : "Control+Shift+F",
    matches: (event) => event.key.toLowerCase() === "f" && event.shiftKey && !event.altKey && modifier(event, apple),
  };
}
