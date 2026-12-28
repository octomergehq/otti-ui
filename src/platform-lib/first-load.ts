/**
 * Watches the page's first load. A page whose own script or stylesheet doesn't arrive stays white: nothing of the app
 * runs that could say so. The browser drops what it is loading when the network changes in that moment (a laptop wakes
 * up, a VPN connects, a phone leaves the Wi-Fi), and a document served just before a release can name files that are gone.
 *
 * The server writes this script into the document itself, before the tags it watches, and the page's policy allows it by
 * its hash: a file of its own would go missing with the others. Once the app runs, the app looks after what it loads
 * later (frontend-release.ts).
 *
 * - The page loads again by itself, once, as soon as its files can be had: without a connection, a reload would show the
 *   browser's own error page.
 * - Until then, and when it fails once more, the page says so and offers Reload, which waits for the files too.
 *
 * It can't reload in a loop: the page it loads again is a reload, and a page that was reloaded waits for Reload.
 */
import { applyThemeToDocument, readStoredThemePreference } from "./theme";

declare const __R5D_PRODUCT_NAME__: string;

/** How long it waits until it looks whether the files can be had, twice as long after each time. */
const FIRST_WAIT_MS = 250;
const LONGEST_WAIT_MS = 5_000;
/** How long a page may stay white while it looks. */
const SAY_AFTER_MS = 1_500;
/** How long Reload shows that it was pressed. */
const PRESSED_MS = 2_000;

/** The first file that didn't arrive. */
let lost: EventTarget | null = null;
let leaving = false;
/** How often it began to look: a later one goes on in place of the one before. */
let looks = 0;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const connectionBack = () => new Promise((resolve) => window.addEventListener("online", resolve, { once: true }));
const appRuns = () => !!document.getElementById("root")?.firstChild;

window.addEventListener("beforeunload", () => (leaving = true));
window.addEventListener(
  "error",
  ({ target }) => {
    const needed = target instanceof HTMLScriptElement ? target.type === "module" : target instanceof HTMLLinkElement && target.rel === "stylesheet";
    if (lost || !needed || appRuns()) return;
    lost = target;
    const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (!navigation || navigation.type === "reload") return say();
    void wait(FIRST_WAIT_MS).then(loadAgain);
    void wait(SAY_AFTER_MS).then(() => appRuns() || say());
  },
  true,
);

/** Loads the page again as soon as its files can be had. */
async function loadAgain() {
  const look = (looks += 1);
  let pause = FIRST_WAIT_MS;
  while (look === looks) {
    const come = await filesCome();
    // The person is on their way to another page, and Safari has stopped what this one was loading.
    if (leaving) return;
    // The app runs without its stylesheet: it reloads the page itself, when nothing is lost by it.
    if (appRuns()) return void lost?.dispatchEvent(new Event("error"));
    if (come) return window.location.reload();
    // A connection that is just back may not carry the first look yet, so the next ones follow soon.
    pause = (await Promise.race([wait(pause), connectionBack()])) ? FIRST_WAIT_MS : Math.min(pause * 2, LONGEST_WAIT_MS);
  }
}

/** Loads the document's scripts and stylesheet anew: whether they can be had now. Safari would otherwise take those it
 * couldn't preload for lost in the next page too, without asking for them again. One that is gone counts as well: the
 * next document names others. */
const filesCome = () =>
  Promise.all(
    [...document.querySelectorAll<HTMLLinkElement | HTMLScriptElement>('link[rel="stylesheet"],link[rel="modulepreload"],script[type="module"]')].map(async (element) => {
      const answer = await fetch("href" in element ? element.href : element.src, { cache: "reload" });
      await answer.arrayBuffer();
      return answer.ok || answer.status === 404;
    }),
  ).then((came) => came.every(Boolean), () => false);

/** Says it without the stylesheet, which may be what is missing, in the app's colors. */
function say() {
  if (!document.body) return document.addEventListener("DOMContentLoaded", say);
  const dark = applyThemeToDocument(readStoredThemePreference()) === "dark";
  const page = document.createElement("div");
  page.setAttribute("role", "alert");
  page.style.cssText = `position:fixed;inset:0;display:grid;place-content:center;justify-items:center;gap:20px;padding:24px;text-align:center;font:16px/1.5 system-ui,sans-serif;background:${dark ? "#020817" : "#fff"};color:${dark ? "#fff" : "#020817"}`;
  const text = document.createElement("p");
  text.style.cssText = "margin:0;text-wrap:balance";
  text.textContent = `${__R5D_PRODUCT_NAME__} couldn't load. Check your connection.`;
  const reload = document.createElement("button");
  reload.type = "button";
  reload.style.cssText = `height:44px;padding:0 24px;border:0;border-radius:8px;font:inherit;font-weight:500;cursor:pointer;background:${dark ? "#8b5cf6" : "#0f172a"};color:#fff`;
  reload.textContent = "Reload";
  reload.addEventListener("click", () => {
    // It was reloading, and Safari stayed here because that failed.
    leaving = false;
    reload.style.opacity = "0.6";
    void wait(PRESSED_MS).then(() => (reload.style.opacity = "1"));
    void loadAgain();
  });
  page.append(text, reload);
  document.body.append(page);
}
