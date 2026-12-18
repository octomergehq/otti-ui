import type { LexicalEditor } from "lexical";

/**
 * Focus a prompt editor, keeping its selection, or with the caret at the end
 * when it has none. As in Lexical's AutoFocusPlugin, the root is focused too:
 * putting the selection where it already is does not move focus.
 */
export function focusPromptEditor(editor: LexicalEditor): void {
  editor.focus(
    () => {
      const root = editor.getRootElement();
      if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    },
    { defaultSelection: "rootEnd" },
  );
}
