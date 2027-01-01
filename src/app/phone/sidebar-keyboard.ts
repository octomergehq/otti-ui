/**
 * The keyboard over the iPhone app's own sidebar. It lies over the tabs, as in any app, and the sidebar stands still under it: the
 * app keeps WebKit from moving all of it up, whose title would only go under the clock. So what a tab shows gets as much further to
 * scroll as the keyboard covers (`data-keyboard`, list.css). The fields are in the title bars, and in dialogs, which make room for
 * themselves (navigation/dialog-keyboard.ts).
 */
export function followKeyboard() {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", () => {
    // Two fingers that zoom in leave less of the page to see too.
    const covered = Math.abs(viewport.scale - 1) > 0.01 ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height));
    document.documentElement.toggleAttribute("data-keyboard", covered > 0);
    document.documentElement.style.setProperty("--keyboard", `${covered}px`);
  });
}
