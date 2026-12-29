/**
 * The pages' script. Every page works without it: the menu, the questions and the links are the browser's own. With it
 * the setup prompt and an article's code copy on a click, a download of the app says what comes next, the film opens in a
 * player on the page, the silent films play while they are on screen, Otti moves, and the front page leads an address of
 * its earlier sections (`/#pricing`) to the page that has that subject now. Nothing here talks to a server but the film's
 * captions, and nothing is kept in the browser.
 */
import { ATTRIBUTION_PARAMS } from "../../shared/attribution";
import { FILM_CAPTIONS_PATH, FILM_MEDIA_ORIGIN, FILM_SOURCES } from "../landing/film";
import { playStage } from "../landing/stage";
import { MOVED_SECTIONS, SITE_PAGES } from "./addresses";
import { APP_FILES, APP_FILES_PATH, CHOSEN_FILE } from "./downloads";

/** The address the page was opened at, before `plainAddress`. */
const arrived = new URL(location.href);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

/** Leads `/#pricing` on. The page's own link to that page carries where the visit came from, so its address is taken. */
function leadOn() {
  const section = decodeURIComponent(location.hash.slice(1));
  const moved = location.pathname === "/" && Object.hasOwn(MOVED_SECTIONS, section) ? MOVED_SECTIONS[section]! : null;
  if (!moved) return;
  const target = new URL(moved, location.origin);
  const link = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].find((candidate) => candidate.origin === location.origin && candidate.pathname === target.pathname);
  location.replace(`${target.pathname}${link?.search ?? ""}${target.hash}`);
}
leadOn();
addEventListener("hashchange", leadOn);

/** The links between the pages carry where the visit came from. Once a page has counted it, its address needs it no
 * more, and an address someone copies should be the plain one. So should the one a file was chosen with: opened again, it
 * would start the download again. */
function plainAddress() {
  const address = new URL(location.href);
  const carried = [...ATTRIBUTION_PARAMS, CHOSEN_FILE].filter((name) => address.searchParams.has(name));
  if (!carried.length) return;
  for (const name of carried) address.searchParams.delete(name);
  history.replaceState(history.state, "", `${address.pathname}${address.search}${address.hash}`);
}
plainAddress();

/** The top bar gains its hairline once the page has scrolled. */
const bar = document.querySelector(".top");
const scrolled = () => bar?.classList.toggle("is-stuck", scrollY > 4);
scrolled();
addEventListener("scroll", scrolled, { passive: true });

/* ---- The app's download */

/** Chrome and its relatives say which chip a computer has, and Firefox does on Linux, so the file for it is the one offered
 * first. Safari doesn't: a Mac is taken for one with Apple silicon, and the other file's link stands beside the button. */
type ChipHints = { getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }> };
const chip = (name: string | undefined) => {
  if (name === "x86" || name === "arm") document.documentElement.dataset.chip = name;
};
const hints = (navigator as Navigator & { userAgentData?: ChipHints }).userAgentData;
if (hints?.getHighEntropyValues) void hints.getHighEntropyValues(["architecture"]).then(({ architecture }) => chip(architecture), () => {});
else if (/Linux (?:aarch64|armv)/i.test(navigator.platform)) chip("arm");

/** A click on one of the app's files leads to the page that says what comes next, which starts the file. Opened in a new
 * tab, saved or copied, the link is the file's own. */
document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || link.origin !== location.origin || link.hasAttribute("data-again")) return;
  const file = APP_FILES.find(({ name }) => link.pathname === `${APP_FILES_PATH}${name}`);
  if (!file) return;
  event.preventDefault();
  const search = new URLSearchParams(link.search);
  search.set(CHOSEN_FILE, file.name);
  location.assign(`${SITE_PAGES.download}?${search}`);
});

/** On that page the file starts once the page has loaded, since a browser may drop what is still loading when another
 * address is opened. It counts for the button it was chosen with, which the page's address carried. */
const again = document.querySelector<HTMLAnchorElement>("a[data-again]");
if (again && arrived.searchParams.has(CHOSEN_FILE)) {
  const search = new URLSearchParams(ATTRIBUTION_PARAMS.flatMap((name) => arrived.searchParams.getAll(name).map((value) => [name, value])));
  const start = () => location.assign(`${again.pathname}${search.size ? `?${search}` : ""}`);
  if (document.readyState === "complete") start();
  else addEventListener("load", () => setTimeout(start), { once: true });
}

/* ---- Copying */

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Without the clipboard's API, or without its permission: a field outside the page and the browser's own command.
  }
  const focused = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
  document.body.append(field);
  field.select();
  field.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  field.remove();
  if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  return copied;
}

function select(element: Element | null) {
  const selection = getSelection();
  if (!element || !selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Says something to a screen reader. */
function announce(message: string) {
  let live = document.querySelector<HTMLElement>("[data-live]");
  if (!live) {
    live = document.createElement("p");
    live.className = "sr-only";
    live.setAttribute("aria-live", "polite");
    live.dataset.live = "";
    document.body.append(live);
  }
  live.textContent = "";
  requestAnimationFrame(() => (live.textContent = message));
}

/** Every block of code in an article gets a button that copies it, but one that is there to read (`data-nocopy`). */
for (const code of document.querySelectorAll<HTMLElement>(".prose .code:not([data-nocopy])")) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "code__copy";
  button.dataset.copy = "";
  button.innerHTML = '<span class="code__say">Copy</span><span class="code__done">Copied</span>';
  code.dataset.command = "";
  code.prepend(button);
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  // What confirms the copy: the box around the button, the setup prompt's or a command's.
  const box = button.closest<HTMLElement>("[data-prompt], [data-command]");
  let reset = 0;
  button.addEventListener("click", async () => {
    // A button without a text of its own copies the code beside it.
    const copied = await copyText(button.dataset.copy || (box?.querySelector("code")?.textContent ?? ""));
    clearTimeout(reset);
    box?.classList.toggle("is-copied", copied);
    box?.classList.toggle("is-failed", !copied);
    if (!copied) select(box?.querySelector("[data-prompt-text], code") ?? null);
    announce(copied ? "Copied to the clipboard." : "Couldn't copy it. The text is selected, so copy it with Control+C or Command+C.");
    reset = window.setTimeout(() => box?.classList.remove("is-copied", "is-failed"), copied ? 2000 : 6000);
  });
  // A click anywhere on the setup prompt copies it, unless it ends a selection of the visitor's own.
  if (box?.hasAttribute("data-prompt"))
    box.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("[data-copy]")) return;
      if (String(getSelection() ?? "").trim()) return;
      button.click();
    });
}

/* ---- The first screen */

for (const stage of document.querySelectorAll<HTMLElement>("[data-stage]")) playStage(stage, announce);

/* ---- Forms */

/** While a form is on its way its button is disabled, so that it isn't sent twice; a page the browser brings back from its
 * cache gets it back. */
for (const form of document.querySelectorAll<HTMLFormElement>("form[data-once]")) {
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  const label = button?.textContent ?? "";
  if (!button) continue;
  form.addEventListener("submit", () => {
    button.disabled = true;
    button.textContent = "Sending…";
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    button.disabled = false;
    button.textContent = label;
  });
}

/* ---- The film */

/**
 * The film's cover opens it in the page's player, a modal dialog. Nothing of it loads before then: the dialog is empty
 * until it opens, then gets a video of the cut that fits (9:16 on a phone held upright, else 16:9), its files in the
 * order AV1, H.264 (a browser plays the first it can), and its captions once the film's metadata is in. The server
 * counts a play by the captions it serves (`?from=` says where the film was started). The film starts with sound: the
 * click is the visitor's. Escape, Close or a click beside the film closes the player and empties it.
 */
function film() {
  const dialog = document.querySelector<HTMLDialogElement>("[data-film-player]");
  const screen = dialog?.querySelector<HTMLElement>("[data-film-screen]");
  // Without a modal dialog the cover stays a link to the film's file.
  if (!dialog || !screen || typeof dialog.showModal !== "function") return;
  const upright = matchMedia("(max-width: 40rem) and (orientation: portrait)");
  let opener: HTMLElement | null = null;
  // A click beside the film closes it only when the press began there too: a drag along the timeline that ends outside
  // the film doesn't.
  let pressedBeside = false;

  const empty = () => {
    for (const video of screen.querySelectorAll("video")) {
      video.pause();
      video.replaceChildren();
      video.load();
    }
    screen.replaceChildren();
  };

  const open = (from: HTMLElement) => {
    const cut = upright.matches && FILM_SOURCES.portrait.length ? "portrait" : "landscape";
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "auto";
    video.poster = dialog.dataset[cut === "portrait" ? "posterPortrait" : "posterLandscape"] ?? "";
    video.tabIndex = 0;
    video.setAttribute("aria-labelledby", "film-title");
    for (const file of FILM_SOURCES[cut]) {
      const source = document.createElement("source");
      source.src = `${FILM_MEDIA_ORIGIN}${file.path}`;
      source.type = file.type;
      video.append(source);
    }
    // The captions join the video once its metadata is in: Safari on iOS 27 refuses, as violations of the page's policy
    // (which allows them), every source of a video that has a <track> when the source starts loading.
    video.addEventListener(
      "loadedmetadata",
      () => {
        const track = document.createElement("track");
        track.kind = "captions";
        track.srclang = "en";
        track.label = "English";
        track.default = true;
        track.src = `${FILM_CAPTIONS_PATH}?from=${encodeURIComponent(from.dataset.filmOpen ?? "")}`;
        video.append(track);
        // On from the start, whatever a browser makes of `default`.
        track.track.mode = "showing";
      },
      { once: true },
    );
    empty();
    screen.append(video);
    dialog.classList.toggle("film--portrait", cut === "portrait");
    opener = from;
    document.documentElement.classList.add("film-open");
    dialog.showModal();
    video.focus({ preventScroll: true });
    // A browser that refuses to start it (Low Power Mode) shows its own Play.
    video.play().catch(() => {});
  };

  for (const link of document.querySelectorAll<HTMLElement>("[data-film-open]"))
    link.addEventListener("click", (event) => {
      // Opened in a new tab or window, or saved, the link is the film's file.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(link);
    });
  dialog.querySelector("[data-film-close]")?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("pointerdown", (event) => (pressedBeside = event.target === dialog));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && pressedBeside) dialog.close();
    pressedBeside = false;
  });
  dialog.addEventListener("close", () => {
    empty();
    document.documentElement.classList.remove("film-open");
    opener?.focus({ preventScroll: true });
    opener = null;
  });
}
film();

/* ---- The silent films */

/** A connection its visitor saves, or a slow one: nothing is fetched there that a still picture can stand for. */
const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
const lean = Boolean(connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? ""));

/**
 * A silent film (`data-loop` names its file) plays over its first frame while it is on screen, again and again. It is
 * fetched when it comes near, and its button pauses it. With reduced motion, Save-Data or a slow connection it waits for
 * that button, and so it does where a browser refuses to start it (Low Power Mode). A film that can't be fetched leaves
 * its first frame, and the button tries again.
 */
function silentFilm(box: HTMLElement) {
  const button = box.querySelector<HTMLButtonElement>("button");
  if (!button || !("IntersectionObserver" in window)) return;
  let playing = !reduceMotion.matches && !lean;
  let onScreen = false;
  let video: HTMLVideoElement | null = null;
  const show = () => {
    button.hidden = false;
    button.setAttribute("aria-label", playing ? "Pause the film" : "Play the film");
    box.classList.toggle("is-paused", !playing);
  };
  const film = () => {
    const made = document.createElement("video");
    // The attributes as well as the properties: some browsers let a video play by itself only when both say muted.
    made.muted = made.defaultMuted = made.loop = made.playsInline = true;
    for (const name of ["muted", "playsinline", "disablepictureinpicture", "disableremoteplayback"]) made.setAttribute(name, "");
    made.setAttribute("aria-hidden", "true");
    made.preload = "auto";
    made.src = box.dataset.loop!;
    made.addEventListener("playing", () => made.classList.add("is-in"), { once: true });
    made.addEventListener("error", () => {
      made.remove();
      video = null;
      playing = false;
      show();
    });
    box.insertBefore(made, button);
    return made;
  };
  const sync = () => {
    if (!playing || !onScreen || document.visibilityState !== "visible") return video?.pause();
    video ??= film();
    video.play().catch((error: unknown) => {
      if ((error as { name?: string } | null)?.name !== "NotAllowedError") return;
      playing = false;
      show();
    });
  };
  button.addEventListener("click", () => {
    playing = !playing;
    show();
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver(
    (entries) => {
      onScreen = entries.at(-1)!.isIntersecting;
      sync();
    },
    { rootMargin: "120px" },
  ).observe(box);
  show();
}
for (const box of document.querySelectorAll<HTMLElement>("[data-loop]")) silentFilm(box);

/* ---- Otti */

/**
 * The last block's Otti is a poster until its live self takes over: a worker draws it on a canvas (../landing/otti3d/).
 * Nothing of it is fetched before the page has loaded and gone idle and the block is within 400 px of the screen, and
 * nothing at all where the poster does better: with reduced motion or Save-Data, on a slow connection or a small
 * device, or without an OffscreenCanvas for the worker to draw on.
 */
function otti() {
  const slot = document.querySelector<HTMLElement>("[data-otti3d]");
  const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  if (!slot?.dataset.otti3dModule || reduceMotion.matches || !("OffscreenCanvas" in window) || !("IntersectionObserver" in window)) return;
  if (lean) return;
  if ((deviceMemory ?? 8) < 4 || navigator.hardwareConcurrency < 4) return;
  const whenNear = () => {
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        // A failed load leaves the poster.
        import(slot.dataset.otti3dModule!).then(({ mount }) => mount(slot)).catch(() => {});
      },
      { rootMargin: "400px" },
    );
    near.observe(slot);
  };
  const whenIdle = () => ("requestIdleCallback" in window ? requestIdleCallback(whenNear, { timeout: 3000 }) : setTimeout(whenNear, 300));
  if (document.readyState === "complete") whenIdle();
  else addEventListener("load", whenIdle, { once: true });
}
otti();
