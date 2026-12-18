/**
 * Scroll position across an automatic reload.
 *
 * The browser restores the document's scroll offset only if the page is
 * already tall enough when it loads; this application renders after its data
 * arrives, and most pages scroll an inner container. Before a reload, the
 * document offset and those of scrolled containers (addressed by their place
 * in the DOM, which the same route rebuilds) are saved for this URL. An offset
 * at the end is saved as "at the end", which keeps a chat following its live
 * bottom. After the reload the offsets are applied again as the page grows,
 * until the person scrolls or types, or a few seconds pass.
 */

const KEY = "r5d:reload-scroll";
/** A saved position older than this belongs to some other visit. */
const MAX_AGE_MS = 60_000;
const RESTORE_WINDOW_MS = 8_000;
const MAX_CONTAINERS = 12;
/** Widgets that keep their own scroll state. */
const SELF_SCROLLING = ".monaco-editor, .xterm";

type Offset = { top: number; atEnd: boolean };
type SavedScroll = { href: string; at: number; document: Offset; containers: Array<{ path: number[]; offset: Offset }> };
type ScrollStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const defaultStorage = () => (typeof sessionStorage === "undefined" ? undefined : sessionStorage);

function documentRange() {
  const root = document.scrollingElement ?? document.documentElement;
  return Math.max(0, root.scrollHeight - window.innerHeight);
}

function offsetOf(top: number, range: number): Offset {
  return { top, atEnd: range > 0 && top >= range - 2 };
}

/** Child indexes from <body> down to the element. */
function pathOf(element: Element): number[] {
  const path: number[] = [];
  for (let node: Element = element; node !== document.body; node = node.parentElement!) path.unshift([...node.parentElement!.children].indexOf(node));
  return path;
}

function elementAt(path: number[]): HTMLElement | null {
  let node: Element | undefined = document.body;
  for (const index of path) node = node?.children[index];
  return node instanceof HTMLElement ? node : null;
}

export function saveReloadScroll(storage: ScrollStorage | undefined = defaultStorage()) {
  const containers: SavedScroll["containers"] = [];
  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    if (containers.length >= MAX_CONTAINERS) break;
    if (element.scrollTop <= 0 || element.closest(SELF_SCROLLING)) continue;
    containers.push({ path: pathOf(element), offset: offsetOf(element.scrollTop, element.scrollHeight - element.clientHeight) });
  }
  const saved: SavedScroll = { href: location.href, at: Date.now(), document: offsetOf(window.scrollY, documentRange()), containers };
  try {
    storage?.setItem(KEY, JSON.stringify(saved));
  } catch {
    // A reload without its scroll position is still a reload.
  }
}

function parse(raw: string | null): SavedScroll | null {
  try {
    const value = JSON.parse(raw ?? "null");
    if (!value || typeof value.href !== "string" || typeof value.at !== "number" || typeof value.document?.top !== "number" || !Array.isArray(value.containers))
      return null;
    return value as SavedScroll;
  } catch {
    return null;
  }
}

function target(offset: Offset, max: number) {
  return offset.atEnd ? max : Math.min(offset.top, max);
}

/** Apply the position saved right before this page's reload, if it was saved for this URL. */
export function restoreReloadScroll(storage: ScrollStorage | undefined = defaultStorage()) {
  let saved: SavedScroll | null = null;
  try {
    saved = parse(storage?.getItem(KEY) ?? null);
    storage?.removeItem(KEY);
  } catch {
    return;
  }
  if (!saved || saved.href !== location.href || Date.now() - saved.at > MAX_AGE_MS) return;
  const { document: documentOffset, containers } = saved;
  if (documentOffset.top <= 0 && containers.length === 0) return;
  let stopped = false;
  const apply = () => {
    if (stopped) return;
    const top = target(documentOffset, documentRange());
    if (Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: "instant" });
    for (const { path, offset } of containers) {
      const element = elementAt(path);
      if (!element) continue;
      const next = target(offset, Math.max(0, element.scrollHeight - element.clientHeight));
      if (Math.abs(element.scrollTop - next) > 1) element.scrollTop = next;
    }
  };
  const resize = new ResizeObserver(apply);
  const mutation = new MutationObserver(apply);
  const interaction = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    resize.disconnect();
    mutation.disconnect();
    clearTimeout(timer);
    for (const type of interaction) window.removeEventListener(type, stop, true);
  };
  // The person's own scrolling wins at once.
  for (const type of interaction) window.addEventListener(type, stop, { capture: true, passive: true });
  const timer = setTimeout(stop, RESTORE_WINDOW_MS);
  resize.observe(document.documentElement);
  mutation.observe(document.documentElement, { childList: true, subtree: true });
  apply();
}
