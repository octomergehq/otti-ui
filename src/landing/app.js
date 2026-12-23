// The r5d landing page, served at /.
// One illustrative r5d session rendered on three devices (a laptop browser, a phone and otti in a terminal).
// Sending the steer message from the phone appends the message and the agent's next steps to all three at once.
// Below it: the job switch (one account setup on interchangeable machines), the composer's model and effort picker,
// and the GitHub issue launch. Everything here is local to the page; nothing talks to a server.

import { EFFORT_LABELS, MODEL_FAMILIES, effortSummary, modelInfo } from "./models.js";
// The browser gallery (#browser): its films on media.octomerge.dev (browser-gallery.ts), the same files the app's
// onboarding plays, and their posters, which the bundler serves under content-hashed paths.
import { galleryFilmUrl } from "./browser-gallery.ts";
import takeoverPoster from "./assets/browser-gallery/takeover.webp";
import portForwardPoster from "./assets/browser-gallery/port-forward.webp";
import signedInPoster from "./assets/browser-gallery/signed-in.webp";
import notBlockedPoster from "./assets/browser-gallery/not-blocked.webp";
import debugPoster from "./assets/browser-gallery/debug.webp";
import automatePoster from "./assets/browser-gallery/automate.webp";
// The launch film (FILM · JS below): its files on media.octomerge.dev and the player's posters, which the bundler
// serves under content-hashed paths.
import { FILM_CAPTIONS_PATH, FILM_MEDIA_ORIGIN, FILM_SOURCES } from "./film.ts";
import filmPosterLandscape from "./assets/film/poster-16x9.webp";
import filmPosterPortrait from "./assets/film/poster-9x16.webp";

// The page's CSS lays the stage out for script (`.js`) once this runs. An inline script can't set the class: the
// product's Content-Security-Policy (script-src 'self') refuses it.
document.documentElement.classList.add("js");

// The server's build rewrites these to the sprites' content-hashed paths.
const ICONS = "/landing/assets/icons.svg";
const BRANDS = "/landing/assets/brands.svg";
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const desktopStage = window.matchMedia("(min-width: 68.75rem)");

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function icon(name, extra = "") {
  return `<svg class="i ${extra}" aria-hidden="true" focusable="false"><use href="${ICONS}#i-${name}"/></svg>`;
}
function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
/** Restarts a CSS animation class on an element (remove, reflow, add). */
function replay(el, className) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

/* ------------------------------------------------------------------ navigation */
function initNav() {
  const nav = $("[data-nav]");
  if (!nav) return;
  const onScroll = () => nav.classList.toggle("is-stuck", window.scrollY > 4);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  const button = $(".nav__menu", nav);
  const sheet = $("#nav-sheet");
  if (!button || !sheet) return;
  const setOpen = (open) => {
    sheet.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
  };
  button.addEventListener("click", () => setOpen(sheet.hidden));
  sheet.addEventListener("click", (event) => {
    if (event.target.closest("a")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !sheet.hidden) {
      setOpen(false);
      button.focus();
    }
  });
  desktopStage.addEventListener("change", () => setOpen(false));
}

/** Copies text via the Clipboard API, falling back to an offscreen textarea for restricted contexts. */
async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  const previousFocus = document.activeElement;
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "-9999px";
    area.style.opacity = "0";
    document.body.append(area);
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    area.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    return ok;
  } catch {
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    return false;
  }
}

/* ------------------------------------------------------------------ small disclosures */
function toggleRow(row) {
  const part = row.nextElementSibling;
  const open = row.getAttribute("aria-expanded") !== "true";
  row.setAttribute("aria-expanded", String(open));
  if (part) part.hidden = !open;
}
function initDisclosures() {
  // Tool rows: the chevron opens the row's part (its code box). Rows inside the stage are bound in initStage,
  // because Replay replaces their markup.
  for (const row of $$("[data-row]")) {
    if (row.closest("[data-stage]")) continue;
    row.addEventListener("click", () => toggleRow(row));
  }
  // Copy buttons (commands, team page link, and coding-agent setup prompts).
  let copyLive = null;
  const announceCopy = (message) => {
    if (!copyLive) {
      copyLive = document.createElement("p");
      copyLive.className = "sr-only";
      copyLive.setAttribute("aria-live", "polite");
      copyLive.setAttribute("data-copy-live", "");
      document.body.append(copyLive);
    }
    copyLive.textContent = "";
    requestAnimationFrame(() => {
      copyLive.textContent = message;
    });
  };
  for (const button of $$("[data-copy]")) {
    const label = $("span", button);
    const defaultLabel = label?.textContent ?? "Copy";
    const iconUse = $("svg use", button);
    const defaultHref = iconUse?.getAttribute("href") ?? null;
    // The hero's coding-agent prompt, a composer: its bar confirms the copy, or selects the prompt and says so when
    // the browser refuses, and keeps saying it a while longer.
    const composer = button.closest("[data-agent-cta]");
    let resetTimer = 0;
    button.addEventListener("click", async () => {
      const text = button.getAttribute("data-copy") ?? "";
      const ok = await copyText(text);
      clearTimeout(resetTimer);
      button.classList.toggle("is-copied", ok);
      if (iconUse && defaultHref) {
        iconUse.setAttribute("href", ok ? `${ICONS}#i-check` : defaultHref);
      }
      if (label) label.textContent = ok ? "Copied" : "Select and copy";
      if (composer) {
        composer.classList.toggle("is-copied", ok);
        composer.classList.toggle("is-failed", !ok);
        if (!ok) selectContents($("[data-agent-prompt]", composer));
      }
      announceCopy(
        ok
          ? "Copied to clipboard."
          : composer
            ? "Could not copy automatically. The prompt is selected: copy it with Control+C or Command+C."
            : "Could not copy automatically. Select and copy the text.",
      );
      resetTimer = setTimeout(
        () => {
          button.classList.remove("is-copied");
          composer?.classList.remove("is-copied", "is-failed");
          if (iconUse && defaultHref) iconUse.setAttribute("href", defaultHref);
          if (label) label.textContent = defaultLabel;
        },
        composer && !ok ? 6000 : 1800,
      );
    });
  }
  // A click anywhere on the composer copies, unless it ends a selection of the visitor's own.
  for (const composer of $$("[data-agent-cta]")) {
    const button = $("[data-copy]", composer);
    composer.addEventListener("click", (event) => {
      if (!button || (event.target instanceof Element && event.target.closest("[data-copy]"))) return;
      if (String(window.getSelection?.() ?? "").trim()) return;
      button.click();
    });
  }
}

/** Select an element's text, so that the visitor can copy it by hand. */
function selectContents(element) {
  const selection = window.getSelection?.();
  if (!element || !selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
}

/* ------------------------------------------------------------------ composer popovers (laptop) */
/** Moves focus among `items` with the arrow keys, Home and End; returns the new index or null. */
function arrowIndex(event, current, count, { wrap = false } = {}) {
  const last = count - 1;
  const step = (delta) => (wrap ? (current + delta + count) % count : Math.min(Math.max(current + delta, 0), last));
  switch (event.key) {
    case "ArrowDown":
    case "ArrowRight":
      return step(1);
    case "ArrowUp":
    case "ArrowLeft":
      return step(-1);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

const popovers = { close: () => {} };
function initPopovers() {
  const triggers = $$("[data-pop]");
  const close = (trigger, refocus = false) => {
    const pop = document.getElementById(trigger.getAttribute("aria-controls"));
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (refocus) trigger.focus();
  };
  popovers.close = close;
  const closeAll = (except) => triggers.forEach((trigger) => trigger !== except && close(trigger));
  for (const trigger of triggers) {
    const pop = document.getElementById(trigger.getAttribute("aria-controls"));
    if (!pop) continue;
    trigger.addEventListener("click", () => {
      const open = pop.hidden;
      closeAll(trigger);
      pop.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
      if (open) {
        const target =
          $("[role=option][aria-selected=true]", pop) ?? $("[aria-pressed=true]:not(:disabled)", pop) ?? $("button:not(:disabled)", pop);
        target?.focus();
      }
    });
    pop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(trigger, true);
      }
    });
  }
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".pop-anchor")) closeAll();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAll();
  });

  // Worker menu: choosing another worker applies to the next message, as in the product.
  const workerTrigger = $("[data-pop=worker]");
  const workerPop = $("#pop-worker");
  // Arrows, Home and End move between the workers that can be chosen; Enter or Space chooses (a button's click).
  workerPop?.addEventListener("keydown", (event) => {
    const options = $$(".wopt:not(:disabled)", workerPop);
    const current = options.indexOf(document.activeElement);
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || !options.length) return;
    event.preventDefault();
    const next = current < 0 ? (event.key === "ArrowUp" || event.key === "End" ? options.length - 1 : 0) : arrowIndex(event, current, options.length);
    options[next].focus();
  });
  for (const option of $$("#pop-worker .wopt")) {
    option.addEventListener("click", () => {
      if (option.disabled) return;
      for (const other of $$("#pop-worker .wopt")) other.setAttribute("aria-pressed", String(other === option));
      $("[data-worker-label]", workerTrigger).textContent = option.dataset.worker;
      composerNote.worker = option.dataset.worker;
      composerNote.render();
      close(workerTrigger, true);
    });
  }
}

/** The dock note above the laptop's plan: what the next message will use when it differs from the running turn. */
const composerNote = {
  worker: "hetzner-vps",
  model: null,
  render() {
    const note = $("[data-worker-note]");
    if (!note) return;
    const parts = [];
    if (this.model) parts.push(this.model);
    if (this.worker !== "hetzner-vps") parts.push(`on ${this.worker}`);
    note.hidden = parts.length === 0;
    note.textContent = parts.length ? `Next message: ${parts.join(", ")}. The current turn keeps its model and worker.` : "";
  },
};

/* ------------------------------------------------------------------ model and effort picker */
// The models this illustrative account's connections offer, as `otti get models` lists them: names, IDs and
// efforts come from MODELS in ./models.js; `claude-opus-5.6-max` is a fixed-effort ID. Each group names the connection
// its models come through: Claude and GPT through API keys (Anthropic, OpenAI), the open-weight models through LiteLLM,
// the OpenAI-compatible endpoint the Setup step draws.
const EXPOSED = ["claude-opus-5.6", "claude-sonnet-5.6", "claude-opus-5.6-max", "gpt-sol-6.1", "gpt-astra-6", "qwen3-coder-480b", "gpt-oss-120b"];
const SERVED_BY = { claude: "Anthropic", gpt: "OpenAI", open: "LiteLLM", custom: "LiteLLM" };
// A model's maker's mark (`mark` in MODELS), as the web app draws it next to a model's name (ModelMakerMark.tsx).
const MAKER_MARK = {
  claude: `<svg class="b b--claude" aria-hidden="true" focusable="false"><use href="${BRANDS}#b-claude"/></svg>`,
  openai: `<svg class="b" aria-hidden="true" focusable="false"><use href="${BRANDS}#b-openai"/></svg>`,
  qwen: `<svg class="b b--qwen" aria-hidden="true" focusable="false"><use href="${BRANDS}#b-qwen"/></svg>`,
};
// A group's mark: its one maker's. The open-weight models come from several makers, so their group shows a box and
// each of its rows its model's mark.
const FAMILY_MARK = {
  claude: MAKER_MARK.claude,
  gpt: MAKER_MARK.openai,
  open: icon("box"),
  custom: icon("server"),
};
const DEFAULT_MODEL = { id: "claude-opus-5.6", effort: "high" };

/** Display name in menus: a fixed-effort ID reads as its model plus the pinned effort. */
function displayName(model) {
  return model.fixedEffort ? `${modelInfo(model.base).name} · ${EFFORT_LABELS[model.fixedEffort]}` : model.name;
}
function effortMeta(model) {
  if (model.fixedEffort) return `${EFFORT_LABELS[model.fixedEffort]} only`;
  if (!model.efforts.length) return "no effort";
  return effortSummary(model);
}
function optionLabel(model) {
  if (model.fixedEffort) return `${modelInfo(model.base).name}, fixed at ${EFFORT_LABELS[model.fixedEffort]} (${model.id})`;
  if (!model.efforts.length) return `${model.name}, no effort setting`;
  return `${model.name}, efforts ${model.efforts.map((e) => EFFORT_LABELS[e]).join(", ")}`;
}

function initModelPicker() {
  const host = $("[data-mpick]");
  const chip = $("[data-pop=model]");
  if (!host || !chip) return;
  const models = EXPOSED.map(modelInfo);
  const groups = MODEL_FAMILIES.map((family) => ({ family, list: models.filter((model) => model.family === family.id) })).filter((group) => group.list.length);
  // Two columns: Claude and GPT on the left, the rest on the right.
  const columns = [groups.slice(0, 2), groups.slice(2)];
  const groupHtml = ({ family, list }) =>
    `<div class="mpick__group" role="group" aria-label="${escapeHtml(`${family.name}, through ${SERVED_BY[family.id]}`)}">` +
    `<p class="mpick__glabel" aria-hidden="true">${FAMILY_MARK[family.id] ?? ""}${escapeHtml(family.name)} <span>${escapeHtml(SERVED_BY[family.id] ?? "")}</span></p>` +
    list
      .map(
        (model) =>
          `<div class="mopt" role="option" id="mopt-${model.id.replace(/\./g, "_")}" tabindex="-1" aria-selected="false" data-id="${model.id}" aria-label="${escapeHtml(optionLabel(model))}">` +
          `${family.id === "open" ? (MAKER_MARK[model.mark] ?? "") : ""}<span class="mopt__name">${escapeHtml(displayName(model))}</span><span class="mopt__meta">${escapeHtml(effortMeta(model))}</span>${icon("check", "mopt__check")}</div>`,
      )
      .join("") +
    `</div>`;
  host.innerHTML =
    `<div class="mpick__models" role="listbox" aria-label="Model">${columns.map((col) => `<div class="mpick__col">${col.map(groupHtml).join("")}</div>`).join("")}</div>` +
    `<div class="mpick__effort"><span class="mpick__elabel" id="mpick-effort-label">Effort</span><div class="eseg" role="radiogroup" aria-labelledby="mpick-effort-label" data-eseg></div><p class="mpick__none" data-enone hidden></p></div>` +
    `<p class="mpick__foot" data-mfoot></p>`;

  const options = $$("[role=option]", host);
  const eseg = $("[data-eseg]", host);
  const none = $("[data-enone]", host);
  const foot = $("[data-mfoot]", host);
  const state = { ...DEFAULT_MODEL };
  const pop = $("#pop-model");
  const closePop = () => popovers.close(chip, true);

  const renderChip = (model) => {
    $("[data-model-mark]", chip).innerHTML = MAKER_MARK[model.mark] ?? FAMILY_MARK[model.family] ?? "";
    $("[data-model-name]", chip).textContent = model.fixedEffort ? modelInfo(model.base).name : model.name;
    // As in the app: a model without efforts shows its name alone; a fixed-effort ID shows its pinned effort.
    const effort = model.fixedEffort ?? (model.efforts.length ? state.effort : null);
    const effortEl = $("[data-model-effort]", chip);
    effortEl.hidden = !effort;
    if (effort) $("[data-model-effort-label]", chip).textContent = EFFORT_LABELS[effort];
  };
  const renderEfforts = (model, focus = false) => {
    eseg.innerHTML = model.efforts
      .map(
        (effort) =>
          `<button type="button" role="radio" aria-checked="${effort === state.effort}" tabindex="${effort === state.effort ? 0 : -1}" data-effort="${effort}">${EFFORT_LABELS[effort]}</button>`,
      )
      .join("");
    eseg.hidden = !model.efforts.length;
    none.hidden = Boolean(model.efforts.length);
    none.textContent = model.fixedEffort
      ? `Fixed at ${EFFORT_LABELS[model.fixedEffort]} by this model ID.`
      : model.efforts.length
        ? ""
        : "This model takes no effort setting.";
    if (focus) $("[aria-checked=true]", eseg)?.focus();
  };
  const render = ({ focusOption = false } = {}) => {
    const model = modelInfo(state.id);
    for (const option of options) {
      const on = option.dataset.id === state.id;
      option.setAttribute("aria-selected", String(on));
      option.tabIndex = on ? 0 : -1;
      if (on && focusOption) option.focus();
    }
    renderEfforts(model);
    const effort = model.efforts.length ? state.effort : null;
    foot.innerHTML = `<code>${escapeHtml(model.id)}</code>${effort ? ` · effort <code>${effort}</code>` : ""} · applies to the next message`;
    renderChip(model);
    const changed = state.id !== DEFAULT_MODEL.id || (effort && state.effort !== DEFAULT_MODEL.effort);
    composerNote.model = changed ? `${displayName(model)}${effort ? ` · ${EFFORT_LABELS[effort]}` : ""}` : null;
    composerNote.render();
  };
  const choose = (id, { focusOption = false } = {}) => {
    const model = modelInfo(id);
    state.id = id;
    if (model.efforts.length && !model.efforts.includes(state.effort)) state.effort = model.defaultEffort ?? model.efforts[0];
    render({ focusOption });
  };

  // Model list: selection follows focus. Up and Down walk the list; Left and Right jump between the columns.
  const column = (option) => $$(".mpick__col", host).indexOf(option.closest(".mpick__col"));
  host.addEventListener("click", (event) => {
    const option = event.target.closest("[role=option]");
    if (option) choose(option.dataset.id, { focusOption: true });
    const effortButton = event.target.closest("[data-effort]");
    if (effortButton) {
      state.effort = effortButton.dataset.effort;
      render();
      $("[aria-checked=true]", eseg)?.focus();
    }
  });
  host.addEventListener("keydown", (event) => {
    const option = event.target.closest("[role=option]");
    const effortButton = event.target.closest("[data-effort]");
    if (event.key === "Enter") {
      event.preventDefault();
      closePop();
      return;
    }
    if (option) {
      const index = options.indexOf(option);
      let next = null;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const target = event.key === "ArrowRight" ? 1 : 0;
        if (column(option) !== target) {
          const mine = options.filter((o) => column(o) === column(option));
          const theirs = options.filter((o) => column(o) === target);
          next = options.indexOf(theirs[Math.min(mine.indexOf(option), theirs.length - 1)]);
        } else next = index;
      } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        next = arrowIndex(event, index, options.length);
      } else if (event.key === " ") {
        next = index;
      }
      if (next === null) return;
      event.preventDefault();
      choose(options[next].dataset.id, { focusOption: true });
    } else if (effortButton) {
      const buttons = $$("[data-effort]", eseg);
      const next = arrowIndex(event, buttons.indexOf(effortButton), buttons.length);
      if (next === null) return;
      event.preventDefault();
      state.effort = buttons[next].dataset.effort;
      render();
      $("[aria-checked=true]", eseg)?.focus();
    }
  });
  pop?.addEventListener("focusout", (event) => {
    // Tabbing out of the popover closes it, so it never hides the composer behind a forgotten menu.
    if (!pop.hidden && event.relatedTarget && !pop.contains(event.relatedTarget) && event.relatedTarget !== chip) popovers.close(chip);
  });
  render();
}

/* ------------------------------------------------------------------ the stage: one session on three devices */
function initStage() {
  const stage = $("[data-stage]");
  if (!stage) return;
  const devices = { phone: $("#dev-phone"), laptop: $("#dev-laptop"), term: $("#dev-term") };
  const tabs = $$(".stage__tab", stage);
  const live = $("[data-live]", stage);
  let shown = "phone";

  // The phone and the terminal fill from the top, like the app; once their content outgrows the screen they keep
  // the newest lines in view.
  const settle = () => {
    for (const box of $$(".phone__scroll, .term__scroll", stage)) {
      const content = box.firstElementChild;
      if (!content || box.clientHeight === 0) continue;
      const pad = parseFloat(getComputedStyle(box).paddingTop) || 0;
      box.classList.toggle("is-full", content.offsetHeight > box.clientHeight - pad + 0.5);
    }
  };
  const show = (name) => {
    shown = name;
    for (const [key, el] of Object.entries(devices)) el?.classList.toggle("is-shown", key === name);
    for (const tab of tabs) {
      const on = tab.dataset.show === name;
      tab.setAttribute("aria-pressed", String(on));
      if (on) tab.classList.remove("has-new");
    }
    fitLaptop();
    settle();
  };
  tabs.forEach((tab) => tab.addEventListener("click", () => show(tab.dataset.show)));

  // Below the desktop breakpoint the laptop is drawn at 960 px and scaled to fit, like a screenshot.
  const laptop = devices.laptop;
  const fitLaptop = () => {
    if (!laptop) return;
    const width = laptop.clientWidth || stage.clientWidth;
    laptop.style.setProperty("--fit", desktopStage.matches ? "1" : String(Math.min(1, width / 960)));
  };
  // Refit in the next frame: rescaling the laptop changes the stage's height, which, done inside the observer's own
  // callback, makes WebKit report "ResizeObserver loop completed with undelivered notifications".
  let fitFrame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => {
      fitLaptop();
      settle();
    });
  }).observe(stage);
  desktopStage.addEventListener("change", fitLaptop);
  show("phone");
  document.fonts?.ready.then(settle);

  const flag = (device) => {
    if (desktopStage.matches || device === shown) return;
    tabs.find((tab) => tab.dataset.show === device)?.classList.add("has-new");
  };

  /* ---------------- the session */
  const nest = { laptop: $("[data-nest=laptop]"), phone: $("[data-nest=phone]") };
  const tx = { laptop: $("[data-tx=laptop]"), phone: $("[data-tx=phone]") };
  const term = $("[data-term]");
  const draft = $("[data-phone-draft]");
  const phoneSend = $("[data-send]");
  const phoneStop = $("[data-phone-stop]");
  const tryBox = $("[data-try]");
  const STEER = "Also exempt /healthz from the limiter.";
  const TRY_LABEL = "Click here to steer the agent";
  const initial = {
    laptopTx: tx.laptop?.innerHTML,
    phoneTx: tx.phone?.innerHTML,
    term: term?.innerHTML,
    side: $(".app__side")?.innerHTML,
    phoneHead: $(".phone__head")?.innerHTML,
    plan: $(".app__main .plan")?.innerHTML,
    planMini: $(".plan--mini")?.innerHTML,
    laptopRight: $(".dev-laptop .composer__right")?.innerHTML,
  };
  let running = false;
  let timers = [];
  // The session's clock (Working · 9 calls · 4m 12s) counts from when it starts, and the counters are written once a
  // second only while the stage is near the viewport and the tab is visible: writing text lays the page out, and the
  // page is long. Nothing is written off screen, and the counters are right again the moment they come back.
  const START = 4 * 60 + 12;
  let clock = { from: START, since: performance.now(), stopped: false };
  const seconds = () => (clock.stopped ? clock.from : clock.from + Math.floor((performance.now() - clock.since) / 1000));
  let calls = 9;
  let stageNear = true;

  const setCounters = () => {
    if (!stageNear || document.hidden) return;
    const elapsed = seconds();
    const text = `${Math.floor(elapsed / 60)}m ${String(elapsed % 60).padStart(2, "0")}s`;
    for (const el of $$("[data-elapsed]", stage)) if (el.textContent !== text) el.textContent = text;
    for (const el of $$("[data-calls]", stage)) if (el.textContent !== `${calls} calls`) el.textContent = `${calls} calls`;
  };
  let ticker = setInterval(setCounters, 1000);
  document.addEventListener("visibilitychange", setCounters);
  if ("IntersectionObserver" in window)
    new IntersectionObserver(
      (entries) => {
        stageNear = entries[entries.length - 1].isIntersecting;
        setCounters();
      },
      { rootMargin: "100% 0px" },
    ).observe(stage);

  const announce = (text) => {
    if (live) live.textContent = text;
  };

  const row = ({ iconName, verb, arg, prose, meta = [], tone = "", spin = false }) => {
    const li = document.createElement("li");
    const iconHtml = spin
      ? `<span class="spin" aria-hidden="true">${icon("loader-circle")}</span>`
      : icon(iconName, tone === "violet" ? "i--violet" : "");
    const argHtml = arg ? `<code class="line__arg">${escapeHtml(arg)}</code>` : prose ? `<span class="line__prose">${escapeHtml(prose)}</span>` : "";
    const metaHtml = meta
      .map((m) => `<span class="sep" aria-hidden="true">·</span><span class="${m.cls ?? "line__muted"}">${escapeHtml(m.text)}</span>`)
      .join("");
    li.innerHTML = `<span class="line">${icon("chevron-right", "i--sm i--chev i--ghost")}${iconHtml}<span class="line__verb">${escapeHtml(verb)}</span>${argHtml}${metaHtml}</span>`;
    return li;
  };
  const termLine = (html) => {
    if (!term) return;
    const span = document.createElement("span");
    span.className = "is-new";
    span.innerHTML = html + "\n";
    // Look the cursor up each time: Replay restores the terminal's markup.
    term.insertBefore(span, $(".t-c", term));
    settle();
  };
  const mark = (el) => {
    el.classList.add("is-new");
    return el;
  };
  const toBoth = (makeRow) => {
    for (const device of ["laptop", "phone"]) {
      const target = nest[device];
      if (!target) continue;
      const el = makeRow(device);
      target.append(mark(el));
      flag(device);
    }
    settle();
  };
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const duration = (seconds) => (seconds >= 60 ? `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s` : `${seconds}s`);
  const elapsedText = () => duration(seconds());
  let segmentStart = seconds();

  // A finished stretch of work folds into one segment line, as the transcript does.
  const fold = (block, summary, took) => {
    if (!block) return;
    const head = $(".line--live", block);
    if (head) {
      head.classList.remove("line--live");
      head.innerHTML = `${icon("chevron-right", "i--sm")}<span class="line__sum">${escapeHtml(summary)}</span><span class="sep" aria-hidden="true">·</span><span class="line__muted">${took}</span>`;
    }
    const nested = $(".tx__nest", block);
    if (nested) nested.hidden = true;
    block.classList.replace("tx__live", "tx__done");
  };
  const liveBlock = () => {
    const li = document.createElement("li");
    li.className = "tx__live";
    li.innerHTML =
      `<span class="line line--live"><span class="spin" aria-hidden="true">${icon("loader-circle")}</span>` +
      `<span class="line__verb line__verb--strong">Working</span><span class="sep" aria-hidden="true">·</span>` +
      `<span class="line__muted" data-calls>${calls} calls</span><span class="sep" aria-hidden="true">·</span>` +
      `<span class="line__muted" data-elapsed>${elapsedText()}</span></span><ol class="tx__nest"></ol>`;
    return li;
  };
  const tryButton = () => {
    if (!tryBox) return;
    tryBox.innerHTML = `<button type="button" class="linkbtn" data-send-alt>${TRY_LABEL}</button>`;
    $("[data-send-alt]", tryBox).addEventListener("click", steer);
  };

  const steer = () => {
    if (running) return;
    running = true;
    phoneSend?.classList.remove("is-hint");
    if (phoneSend) phoneSend.disabled = true;
    const tryWasFocused = tryBox?.contains(document.activeElement);
    tryBox?.setAttribute("hidden", "");
    if (tryWasFocused) phoneSend?.focus();

    // 1. The message leaves the phone and lands everywhere.
    const bubble = () => {
      const li = document.createElement("li");
      li.className = "tx__user tx__user--steer";
      li.innerHTML = `<span class="tx__tag">${icon("corner-down-right")}Steer</span><p class="bubble">${escapeHtml(STEER)}</p>`;
      return li;
    };
    for (const device of ["laptop", "phone"]) {
      if (!tx[device]) continue;
      fold($(".tx__live", tx[device]), "Ran 4 commands, edited 2 files, started 2 subagents", elapsedText());
      tx[device].append(mark(bubble()));
      // The agent's next steps continue below the message.
      const block = liveBlock();
      tx[device].append(mark(block));
      nest[device] = $(".tx__nest", block);
      flag(device);
    }
    segmentStart = seconds();
    termLine(`<span class="t-k">steer</span>  <span class="t-v">${escapeHtml(STEER)}</span>`);
    flag("term");
    if (draft) {
      draft.textContent = "Ask a question or describe a task...";
      draft.classList.add("is-empty");
    }
    if (phoneSend) phoneSend.hidden = true;
    if (phoneStop) phoneStop.hidden = false;
    announce("Sent from the phone as a steer message. It appears on the laptop and in the terminal, followed by the agent's next steps.");

    // 2. The agent continues, visible on every device. Under reduced motion the same steps arrive without movement
    // (see styles.css), at the same pace.
    later(900, () => {
      calls += 1;
      setCounters();
      toBoth(() => row({ iconName: "pencil-line", verb: "Edited", arg: "src/middleware/rate-limit.ts", meta: [{ text: "+3", cls: "add" }] }));
      termLine(`<span class="t-k">tool</span>   edit <span class="t-v">src/middleware/rate-limit.ts</span> <span class="t-ok">+3</span>`);
    });
    later(1900, () => {
      calls += 1;
      setCounters();
      toBoth((device) => row({ iconName: "terminal", verb: "Ran", prose: "Integration tests", meta: device === "laptop" ? [{ text: "exit 0" }, { text: "11s" }] : [{ text: "exit 0" }] }));
      termLine(`<span class="t-k">tool</span>   shell <span class="t-d">integration tests ·</span> <span class="t-ok">exit 0</span>`);
    });
    later(3100, () => {
      toBoth(() => {
        const li = row({ iconName: "git-branch", verb: "Subagent finished", arg: "test/rate-limit-load", tone: "violet" });
        $(".line__verb", li).classList.add("line__verb--strong");
        return li;
      });
      termLine(`<span class="t-k">note</span>   subagent finished <span class="t-v">test/rate-limit-load</span>`);
      settleSub(1);
    });
    later(4100, () => {
      calls += 1;
      setCounters();
      toBoth((device) => row({ iconName: "terminal", verb: "Ran", arg: device === "laptop" ? "git merge --no-ff test/rate-limit-load" : "git merge test/rate-limit-load", meta: [{ text: "exit 0" }] }));
      termLine(`<span class="t-k">tool</span>   shell <span class="t-v">git merge test/rate-limit-load</span>`);
    });
    later(5200, () => {
      toBoth(() => {
        const li = row({ iconName: "git-branch", verb: "Subagent finished", arg: "review/rate-limit", tone: "violet" });
        $(".line__verb", li).classList.add("line__verb--strong");
        return li;
      });
      termLine(`<span class="t-k">note</span>   subagent finished <span class="t-v">review/rate-limit</span>`);
      settleSub(0);
    });
    later(6300, () => {
      calls += 1;
      setCounters();
      toBoth((device) => row({ iconName: "terminal", verb: "Ran", arg: device === "laptop" ? "git merge --no-ff review/rate-limit" : "git merge review/rate-limit", meta: [{ text: "exit 0" }] }));
      termLine(`<span class="t-k">tool</span>   shell <span class="t-v">git merge review/rate-limit</span>`);
      setPlan(4, "Merge and deploy to staging");
    });
    later(7300, () => {
      calls += 2;
      setCounters();
      toBoth((device) => row({ iconName: "terminal", verb: "Ran", prose: "Deploy to staging", meta: device === "laptop" ? [{ text: "exit 0" }, { text: "38s" }] : [{ text: "exit 0" }] }));
      termLine(`<span class="t-k">tool</span>   shell <span class="t-d">deploy to staging ·</span> <span class="t-ok">exit 0</span>`);
      setPlan(5, null);
    });
    later(8300, finish);
  };

  const settleSub = (index) => {
    const subRows = $$(".tree__subs .tree__row--sub");
    const rowEl = subRows[index];
    if (!rowEl) return;
    const spinner = $(".spin", rowEl);
    if (spinner) spinner.outerHTML = `<svg class="i i--muted" role="img" aria-label="Finished"><use href="${ICONS}#i-bot"/></svg>`;
    const remaining = $$(".tree__subs .spin").length;
    if (remaining === 0) {
      for (const pillSpin of $$(".sub-pill .spin", stage)) pillSpin.remove();
    }
  };

  const setPlan = (done, now) => {
    const percent = `${(done / 5) * 100}%`;
    for (const plan of $$(".plan", stage)) {
      const count = $(".plan__count", plan);
      if (count) count.textContent = `${done}/5 done`;
      const bar = $(".plan__bar i", plan);
      if (bar) bar.style.width = percent;
      const l2 = $(".plan__l2", plan);
      if (l2) l2.innerHTML = now ? `<span class="line__muted">now</span> ${escapeHtml(now)}` : `<span class="line__muted">All tasks done</span>`;
      if (!now) {
        // "Working on" becomes "Plan" (the phone's compact banner has no prefix).
        const prefix = $(".plan__l1 .line__muted", plan);
        if (prefix) prefix.textContent = "Plan";
        const planIcon = $(".plan__icon use", plan);
        planIcon?.setAttribute("href", `${ICONS}#i-circle-check`);
        $(".plan__icon", plan)?.style.setProperty("color", "var(--ok)");
      }
    }
    const items = $$("#plan-tasks li");
    items.forEach((item, index) => {
      item.classList.toggle("is-done", index < done);
      item.classList.toggle("is-now", index === done);
      $("use", item)?.setAttribute("href", `${ICONS}#i-${index < done ? "circle-check" : "circle"}`);
    });
  };

  const finish = () => {
    clearInterval(ticker);
    clock = { from: seconds(), since: 0, stopped: true };
    // The live block folds into a segment line, and the agent reports.
    for (const device of ["laptop", "phone"]) {
      fold($(".tx__live", tx[device]), "Ran 4 commands, edited 1 file", duration(Math.max(1, seconds() - segmentStart)));
      const li = document.createElement("li");
      li.className = "tx__agent";
      li.innerHTML = `<p>Done. <code class="line__arg">/healthz</code> is exempt, GPT's two fixes are merged, and staging is running the limiter. The load test returns 429 from request 101, with Retry-After.</p>`;
      tx[device]?.append(mark(li));
      flag(device);
    }
    termLine(`<span class="t-k">agent</span>  Done. /healthz is exempt; staging runs the limiter.`);
    termLine(`<span class="t-d">session idle · Ctrl-C to stop following</span>`);
    // Idle everywhere: spinners stop, Stop becomes Send.
    const activeChat = $(".tree__row--chat.is-active .spin");
    if (activeChat) activeChat.outerHTML = `<svg class="i" role="img" aria-label="Idle"><use href="${ICONS}#i-message-square"/></svg>`;
    const laptopRight = $(".dev-laptop .composer__right");
    if (laptopRight) laptopRight.innerHTML = `<span class="sendbtn" style="opacity:.45">${icon("send")}</span>`;
    if (phoneStop) phoneStop.hidden = true;
    if (phoneSend) {
      phoneSend.hidden = false;
      phoneSend.disabled = true;
      phoneSend.style.opacity = ".45";
    }
    const proc = $(".tree__proc");
    if (proc) proc.hidden = true;
    announce("The agent finished: the review is merged and staging runs the limiter. The same result shows on the laptop, the phone and in the terminal.");
    if (tryBox) {
      tryBox.removeAttribute("hidden");
      tryBox.innerHTML = `<button type="button" class="linkbtn linkbtn--icon" data-replay>${icon("refresh-cw")}Replay</button>`;
      $("[data-replay]", tryBox).addEventListener("click", reset);
    }
  };

  const reset = () => {
    timers.forEach(clearTimeout);
    timers = [];
    running = false;
    if (tx.laptop) tx.laptop.innerHTML = initial.laptopTx;
    if (tx.phone) tx.phone.innerHTML = initial.phoneTx;
    if (term) term.innerHTML = initial.term;
    const side = $(".app__side");
    if (side) side.innerHTML = initial.side;
    const head = $(".phone__head");
    if (head) head.innerHTML = initial.phoneHead;
    const plan = $(".app__main .plan");
    if (plan) plan.innerHTML = initial.plan;
    const mini = $(".plan--mini");
    if (mini) mini.innerHTML = initial.planMini;
    const right = $(".dev-laptop .composer__right");
    if (right) right.innerHTML = initial.laptopRight;
    // Re-bind the pieces that were replaced.
    nest.laptop = $("[data-nest=laptop]");
    nest.phone = $("[data-nest=phone]");
    rebind();
    if (draft) {
      draft.textContent = STEER;
      draft.classList.remove("is-empty");
    }
    if (phoneStop) phoneStop.hidden = true;
    if (phoneSend) {
      phoneSend.hidden = false;
      phoneSend.disabled = false;
      phoneSend.style.opacity = "";
    }
    clock = { from: START, since: performance.now(), stopped: false };
    segmentStart = seconds();
    calls = 9;
    setCounters();
    clearInterval(ticker);
    ticker = setInterval(setCounters, 1000);
    tryButton();
    $("[data-send-alt]", tryBox)?.focus();
    for (const tab of tabs) tab.classList.remove("has-new");
    settle();
    announce(`Replay ready. ${TRY_LABEL}.`);
  };

  // Rows and toggles inside the stage, bound again after Replay replaces their markup.
  const rebind = () => {
    for (const rowButton of $$("[data-row]", stage)) rowButton.onclick = () => toggleRow(rowButton);
    const planHead = $("[data-plan]", stage);
    if (planHead) {
      planHead.onclick = () => {
        const open = planHead.getAttribute("aria-expanded") !== "true";
        planHead.setAttribute("aria-expanded", String(open));
        const tasks = $("#plan-tasks");
        if (tasks) tasks.hidden = !open;
      };
    }
    const pill = $("[data-toggle-subs]", stage);
    if (pill) {
      pill.onclick = () => {
        const open = pill.getAttribute("aria-expanded") !== "true";
        pill.setAttribute("aria-expanded", String(open));
        const subs = $("#sub-list");
        if (subs) subs.hidden = !open;
      };
    }
  };
  rebind();

  phoneSend?.addEventListener("click", steer);
  $("[data-send-alt]", tryBox)?.addEventListener("click", steer);

  // Invite the first send with a short pulse on the phone's Send (not under reduced motion).
  if (!reduceMotion.matches && phoneSend) {
    phoneSend.classList.add("is-hint");
    setTimeout(() => phoneSend.classList.remove("is-hint"), 9000);
  }
  setCounters();
}

/* ------------------------------------------------------------------ machines: one account setup, any worker */
const JOBS = {
  vps: { host: "hetzner-vps", say: "hetzner-vps, the always-on VPS, runs the rate-limit job and deploys staging with KUBECONFIG." },
  gpu: { host: "gpu-box", say: "gpu-box, the GPU server, retrains the ranking model with the train-ranker skill." },
  ios: { host: "mac-vm", say: "mac-vm, the macOS VM, builds the iOS app and sends it to TestFlight with ASC_API_KEY." },
  new: { host: "new-macbook", say: "" },
};
const SETUP_ITEMS = "instructions, skills, models, secrets, git access, MCP servers, memory and worktrees";

function initSwap() {
  const root = $("[data-swap]");
  if (!root) return;
  const radios = $$("[data-job]", root);
  const hosts = Object.fromEntries($$("[data-host]", root).map((el) => [el.dataset.host, el]));
  const list = $("[data-acct]", root);
  const rows = $$(".srow", list);
  const checks = rows.map((row) => $(".srow__ok", row));
  const hostLabel = $("[data-swap-host]", root);
  const live = $("[data-swap-live]");
  const steps = $$("[data-new-term] [data-step]", root);
  const newStatus = $("[data-new-status]", root);
  const readyStatus = newStatus?.innerHTML;
  rows.forEach((row, index) => row.style.setProperty("--n", String(index)));
  let current = "vps";
  let timers = [];

  const say = (text) => {
    if (live) live.textContent = text;
  };
  const allChecked = () => {
    for (const check of checks) check.innerHTML = icon("check");
    rows.forEach((row) => row.classList.remove("is-arrived"));
    steps.forEach((step) => step.classList.remove("is-pending"));
    if (newStatus) {
      newStatus.innerHTML = readyStatus;
      newStatus.classList.remove("is-waiting");
    }
  };

  // A new laptop: the two commands run, it connects, and the account setup arrives item by item.
  const connectNew = () => {
    for (const check of checks) check.innerHTML = icon("circle", "i--muted");
    steps.forEach((step) => step.classList.add("is-pending"));
    if (newStatus) {
      newStatus.classList.add("is-waiting");
      newStatus.innerHTML = `<span class="spin" aria-hidden="true">${icon("loader-circle")}</span><span>Connecting</span>`;
    }
    say("new-macbook: running npx --registry https://npm.octomerge.dev @octomerge/otti-worker auth, then start.");
    steps.forEach((step, index) => timers.push(setTimeout(() => step.classList.remove("is-pending"), 250 + index * 520)));
    const arrive = 250 + steps.length * 520;
    rows.forEach((row, index) =>
      timers.push(
        setTimeout(() => {
          checks[index].innerHTML = icon("check");
          replay(row, "is-arrived");
        }, arrive + index * 120),
      ),
    );
    timers.push(
      setTimeout(() => {
        if (newStatus) {
          newStatus.innerHTML = readyStatus;
          newStatus.classList.remove("is-waiting");
        }
        say(`new-macbook connected and is ready: the ${SETUP_ITEMS} arrived with it.`);
      }, arrive + rows.length * 120 + 150),
    );
  };

  const select = (job, { focus = false } = {}) => {
    if (!JOBS[job]) return;
    timers.forEach(clearTimeout);
    timers = [];
    current = job;
    radios.forEach((radio) => {
      const on = radio.dataset.job === job;
      radio.setAttribute("aria-checked", String(on));
      radio.tabIndex = on ? 0 : -1;
      if (on && focus) radio.focus();
    });
    // Every worker stays laid out in the same cell (see styles.css); only the chosen one is visible.
    for (const [key, el] of Object.entries(hosts)) el.classList.toggle("is-off", key !== job);
    replay(hosts[job], "is-in");
    if (hostLabel) {
      hostLabel.textContent = JOBS[job].host;
      replay(hostLabel, "is-new");
    }
    allChecked();
    if (job === "new") connectNew();
    else {
      replay(list, "is-ticking");
      say(`${JOBS[job].say} Same account setup: ${SETUP_ITEMS}.`);
    }
  };

  radios.forEach((radio) => radio.addEventListener("click", () => select(radio.dataset.job)));
  $("[data-swap-jobs]", root)?.addEventListener("keydown", (event) => {
    const index = radios.findIndex((radio) => radio.dataset.job === current);
    const next = arrowIndex(event, index, radios.length, { wrap: true });
    if (next === null) return;
    event.preventDefault();
    select(radios[next].dataset.job, { focus: true });
  });
}

/* ------------------------------------------------------------------ start from an issue: the launch dialog */
function initLaunch() {
  const root = $("[data-launch]");
  if (!root) return;
  const open = $("[data-launch-open]", root);
  const dialog = $("[data-launch-dialog]", root);
  const form = $("[data-launch-form]", root);
  const result = $("[data-launch-result]", root);
  const status = $("[data-launch-status]", root);
  const start = $("[data-launch-start]", root);
  const cancel = $("[data-launch-cancel]", root);
  const live = document.createElement("p");
  live.className = "sr-only";
  live.setAttribute("aria-live", "polite");
  root.append(live);
  // Until you confirm, the issue shows no session: that is the point of the dialog.
  status.hidden = true;

  const showResult = (html, cancelled) => {
    form.hidden = true;
    result.hidden = false;
    result.classList.toggle("is-cancelled", cancelled);
    result.innerHTML = html;
    $("[data-launch-again]", result)?.addEventListener("click", reset);
    $("[data-launch-again]", result)?.focus();
  };
  const reset = () => {
    form.hidden = false;
    result.hidden = true;
    status.hidden = true;
    status.classList.remove("is-new");
    replay(dialog, "is-flash");
    start.focus();
    live.textContent = "Octomerge's dialog is open again. Nothing has started.";
  };
  start.addEventListener("click", () => {
    showResult(
      `${icon("circle-check")}<span><b>Session started</b> on <code>issue/412-retry-failed-webhooks</code>, on hetzner-vps. The issue now shows its status.</span>` +
        `<button type="button" class="linkbtn" data-launch-again>Replay</button>`,
      false,
    );
    status.hidden = false;
    replay(status, "is-new");
    live.textContent = "Session started. The GitHub issue now shows the session's status: running on issue/412-retry-failed-webhooks.";
  });
  cancel.addEventListener("click", () => {
    showResult(
      `${icon("info")}<span><b>Nothing started.</b> The launch link stays on the issue until you use it.</span>` +
        `<button type="button" class="linkbtn" data-launch-again>Open the launch link again</button>`,
      true,
    );
    live.textContent = "Cancelled. Nothing started.";
  });
  open.addEventListener("click", () => {
    if (form.hidden) reset();
    else {
      replay(dialog, "is-flash");
      start.focus();
      live.textContent = "Octomerge's dialog for issue 412: confirm to start the session.";
    }
  });
}

/* ------------------------------------------------------------------ the close: Otti comes to life */
// The close's Otti is a poster until its live self takes over: a worker draws it on a canvas (./otti3d/). Nothing
// of it is fetched before the page has loaded and gone idle and the close is within 400px of the viewport, and
// nothing at all where the poster does better: with reduced motion or Save-Data, on a slow connection or a small
// device, or without an OffscreenCanvas for the worker to draw on. The build serves the module under a
// content-hashed path and rewrites this one.
const OTTI = "/landing/otti3d/mount.js";
function initOtti() {
  const slot = $("[data-otti3d]");
  const connection = navigator.connection;
  if (!slot || reduceMotion.matches || !("OffscreenCanvas" in window) || !("IntersectionObserver" in window)) return;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
  if (navigator.deviceMemory < 4 || navigator.hardwareConcurrency < 4) return;
  const whenNear = () => {
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        // A failed load leaves the poster.
        import(OTTI).then(({ mount }) => mount(slot)).catch(() => {});
      },
      { rootMargin: "400px" },
    );
    near.observe(slot);
  };
  const whenIdle = () => ("requestIdleCallback" in window ? requestIdleCallback(whenNear, { timeout: 3000 }) : setTimeout(whenNear, 300));
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}

/* ------------------------------------------------------------------ boot */
initNav();
initDisclosures();
initPopovers();
initModelPicker();
initStage();
initSwap();
initLaunch();
initOtti();

/* ================================================================== TEAMS SECTION · JS (start)
   Your team's sessions, next to yours (#teams): the rail's two questions pick a view of the Octomerge window (a
   radiogroup: arrows, Home and End); the mention flow (choose Alex's session in the composer, send, and your agent
   reads his conversation with otti); and the driver bar's Copy link, as the app has it (shared-session-driver-bar.tsx):
   it copies the link of Alex's session, with the app's success toast, then your session opens with the link pasted
   into your message as his session's chip, and Send runs the mention flow. Alex's session isn't touched. Everything is
   local to the page.
   One block, with the TEAMS SECTION blocks of landing.html and styles.css; it uses the page's helpers ($, $$, icon,
   escapeHtml, replay, arrowIndex, reduceMotion, ICONS) and ends by calling initTeams(). */
const TEAM_URL = {
  see: "octomerge.dev/t/acme/s/7c1e2d0",
  ref: "octomerge.dev/b/storefront/issue/412-retry-failed-webhooks/chat/a83f1d2",
};
// The sidebar row of the session each view shows.
const TEAM_ROW = { see: "alex", ref: "mine" };
const TEAM_SAY = {
  see: "See your team's sessions: Alex Kim's session is open, read-only, while it works. Your session and Priya Shah's are beside it in the sidebar, by branch and pull request.",
  ref: "Reference a teammate's work: your session's composer offers Alex Kim's session as a mention. Choose it, then send.",
};
// What Copy link copies: the session's team link, the address of Alex's session here (TEAM_URL.see).
const TEAM_LINK = "https://octomerge.dev/t/acme/s/7c1e2d0";
const TEAM_CHIP = `<span class="tm__chip" title="Alex Kim's session"><span class="tm__av" aria-hidden="true">A</span><span class="tm__chipl">Dead-letter queue</span></span>`;
const TEAM_DECISION = "Committed and pushed 3f9c2ab: dead letters now go to webhook_dead_letters, kept 30 days, and bun run webhooks:replay sends one again. Starting the load test.";

function initTeams() {
  const root = $("[data-team]");
  if (!root) return;
  const section = root.closest("section") ?? root;
  const radios = $$("[data-team-view]", root);
  const items = Object.fromEntries($$("[data-team-q]", root).map((el) => [el.dataset.teamQ, el]));
  const panes = Object.fromEntries($$("[data-team-pane]", root).map((el) => [el.dataset.teamPane, el]));
  const rows = Object.fromEntries($$("[data-team-row]", root).map((el) => [el.dataset.teamRow, el]));
  const url = $("[data-team-url]", root);
  const live = $("[data-team-live]", root.parentElement);
  const replays = Object.fromEntries($$("[data-team-replay]", root).map((el) => [el.dataset.teamReplay, el]));
  let current = "see";
  let shown = null; // the view on screen
  const say = (text) => {
    if (live) live.textContent = text;
  };
  const mark = (el) => {
    el.classList.add("is-new");
    settleSoon();
    return el;
  };
  const li = (html, className = "") => {
    const el = document.createElement("li");
    if (className) el.className = className;
    el.innerHTML = html;
    return el;
  };
  const toolRow = ({ iconName, verb, arg, meta = [], strong = false, tone = "" }) =>
    li(
      `<span class="line">${icon("chevron-right", "i--sm i--chev i--ghost")}${icon(iconName, tone)}` +
        `<span class="line__verb${strong ? " line__verb--strong" : ""}">${escapeHtml(verb)}</span>` +
        (arg ? `<code class="line__arg">${escapeHtml(arg)}</code>` : "") +
        meta.map((m) => `${m.cls === "add" ? "" : `<span class="sep" aria-hidden="true">·</span>`}<span class="${m.cls ?? "line__muted"}">${escapeHtml(m.text)}</span>`).join("") +
        `</span>`,
    );
  const workingRow = () =>
    li(`<span class="line line--live"><span class="spin" aria-hidden="true">${icon("loader-circle")}</span><span class="line__verb line__verb--strong">Working</span></span>`);
  // A session of yours in the sidebar: working (cyan spinner) or done (emerald check).
  const STATUS = {
    working: `<span class="spin" role="img" aria-label="Working">${icon("loader-circle")}</span>`,
    done: `<svg class="i tm__done" role="img" aria-label="Done"><use href="${ICONS}#i-circle-check"/></svg>`,
  };
  const setStatus = (row, state) => {
    const status = $("[data-team-status]", row);
    const who = $("[data-team-who]", row);
    if (status) status.innerHTML = STATUS[state];
    if (who) who.textContent = `You · ${state}`;
  };
  const copy = (text) => navigator.clipboard?.writeText(text).catch(() => undefined);

  // Transcripts fill from the top while they fit, then keep the newest lines in view (as the app does).
  const settle = () => {
    for (const box of $$(".tm__scroll", root)) {
      const content = box.firstElementChild;
      if (!content || box.clientHeight === 0) continue;
      box.classList.remove("is-short");
      box.classList.toggle("is-short", content.offsetHeight <= box.clientHeight - 18);
    }
  };
  let settleFrame = 0;
  const settleSoon = () => {
    cancelAnimationFrame(settleFrame);
    settleFrame = requestAnimationFrame(settle);
  };
  new ResizeObserver(settleSoon).observe($("[data-team-win]", root));
  document.fonts?.ready.then(settleSoon);

  /* ---------------- menus: a button and its menu, as the app's dropdowns behave (arrows, Home and End move; Escape closes
     it and gives the focus back; Tab closes it) */
  const menuOf = (button, menu, onAct) => {
    const menuItems = () => $$("[role=menuitem]", menu).filter((item) => !item.hidden);
    const focusItem = (index) => {
      const list = menuItems();
      list.forEach((item, i) => (item.tabIndex = i === index ? 0 : -1));
      list[index]?.focus();
    };
    const open = ({ focus = true } = {}) => {
      menu.hidden = false;
      button.setAttribute("aria-expanded", "true");
      menuItems().forEach((item, i) => (item.tabIndex = i === 0 ? 0 : -1));
      if (focus) focusItem(0);
    };
    const close = ({ refocus = false } = {}) => {
      if (menu.hidden) return;
      menu.hidden = true;
      button.setAttribute("aria-expanded", "false");
      if (refocus) button.focus();
    };
    button.addEventListener("click", () => (menu.hidden ? open() : close()));
    button.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        open({ focus: false });
        focusItem(event.key === "ArrowUp" ? menuItems().length - 1 : 0);
      } else if (event.key === "Escape" && !menu.hidden) {
        event.preventDefault();
        close();
      }
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close({ refocus: true });
        return;
      }
      if (event.key === "Tab") {
        close();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const list = menuItems();
      focusItem(arrowIndex(event, Math.max(0, list.indexOf(document.activeElement)), list.length, { wrap: true }));
    });
    menu.addEventListener("click", (event) => {
      const item = event.target.closest("[data-team-act]");
      if (item && item.getAttribute("aria-disabled") !== "true") onAct(item.dataset.teamAct);
    });
    return { open, close, focusItem, isOpen: () => !menu.hidden };
  };

  /* ---------------- the message menu on Alex's 13:52 message (MessageActions in the app; read-only, so no Fork) */
  const messageMenu = menuOf($("[data-team-menubtn]", root), $("[data-team-menu]", root), (action) => {
    if (action === "copy") {
      copy(TEAM_DECISION);
      messageMenu.close({ refocus: true });
      say("Message copied.");
    } else if (action === "reference") {
      copy(`${TEAM_LINK}?item=agent%3A9c4e2a1`);
      messageMenu.close({ refocus: true });
      say("Reference copied: the link to Alex Kim's message, which opens his session at it.");
    }
  });

  // A click elsewhere in the page closes the menu (the rail's questions and Replay decide for themselves).
  document.addEventListener("click", (event) => {
    if (messageMenu.isOpen() && !event.target.closest(".tm__mact, [data-team-view], [data-team-replay]")) messageMenu.close();
  });

  /* ---------------- the picker */
  const setActive = (key) => {
    for (const [name, row] of Object.entries(rows)) {
      row.classList.toggle("is-active", name === key);
      if (name === key) row.setAttribute("aria-current", "page");
      else row.removeAttribute("aria-current");
    }
  };
  const render = () => {
    for (const [name, el] of Object.entries(panes)) el.classList.toggle("is-off", name !== current);
    if (shown !== null && current !== shown) replay(panes[current], "is-in");
    shown = current;
    if (url) url.textContent = TEAM_URL[current];
    setActive(TEAM_ROW[current]);
    // The mention option's pulses belong to the visit to Reference they started in.
    if (current !== "ref") pick?.classList.remove("is-hint");
    settle();
  };
  const select = (view, { focus = false, announce = true, hint = true } = {}) => {
    if (!items[view]) return;
    current = view;
    for (const radio of radios) {
      const on = radio.dataset.teamView === view;
      radio.setAttribute("aria-checked", String(on));
      radio.tabIndex = on ? 0 : -1;
      if (on && focus) radio.focus();
    }
    for (const [name, item] of Object.entries(items)) item.classList.toggle("is-on", name === view);
    messageMenu.close();
    render();
    if (view === "ref" && hint) hintPick();
    if (announce) say(TEAM_SAY[view]);
  };
  // A question you choose wins over a Copy link that hasn't opened your session yet (cancelLink, below).
  radios.forEach((radio) =>
    radio.addEventListener("click", () => {
      cancelLink();
      select(radio.dataset.teamView);
    }),
  );
  $("[data-team-picker]", root)?.addEventListener("keydown", (event) => {
    if (!event.target.closest("[data-team-view]")) return;
    const index = radios.findIndex((radio) => radio.dataset.teamView === current);
    const next = arrowIndex(event, index, radios.length, { wrap: true });
    if (next === null) return;
    event.preventDefault();
    cancelLink();
    select(radios[next].dataset.teamView, { focus: true });
  });

  /* ---------------- live: Alex's session keeps working while you read it */
  // His Working timer counts from the page's start, and is written once a second only while the window is near the
  // viewport and the tab is visible (writing text lays the page out, as the stage's counters say): it's right the
  // moment it shows.
  const since = performance.now();
  let windowNear = !("IntersectionObserver" in window);
  const tick = () => {
    if (!windowNear || document.hidden) return;
    const elapsed = 3 * 60 + 8 + Math.floor((performance.now() - since) / 1000);
    const text = `${Math.floor(elapsed / 60)}m ${String(elapsed % 60).padStart(2, "0")}s`;
    for (const el of $$("[data-team-elapsed]", root)) if (el.textContent !== text) el.textContent = text;
  };
  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  if ("IntersectionObserver" in window)
    new IntersectionObserver(
      (entries) => {
        windowNear = entries[entries.length - 1].isIntersecting;
        tick();
      },
      { rootMargin: "100% 0px" },
    ).observe($("[data-team-win]", root));
  tick();
  // Once the window has been in view for a few seconds, Alex's load test reports back, in the session and the sidebar.
  const nest = $("[data-team-nest]", root);
  let arrived = false;
  const loadTestDone = () => {
    if (arrived || !nest) return;
    arrived = true;
    $("[data-team-waiting]", nest)?.remove();
    nest.append(mark(toolRow({ iconName: "git-branch", tone: "i--violet", verb: "Subagent finished", arg: "test/retry-queue-load", strong: true })));
    nest.append(mark(toolRow({ iconName: "terminal", verb: "Ran", arg: "git merge --no-ff test/retry-queue-load", meta: [{ text: "exit 0" }] })));
    const sub = $("[data-team-substatus]", root);
    if (sub) sub.innerHTML = `<svg class="i" role="img" aria-label="Finished"><use href="${ICONS}#i-bot"/></svg>`;
    $("[data-team-subpill] .spin", root)?.remove();
    $("[data-team-subpill]", root)?.setAttribute("aria-label", "1 sub-agent, finished");
  };
  if ("IntersectionObserver" in window) {
    let timer = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        clearTimeout(timer);
        if (visible && !arrived)
          timer = setTimeout(() => {
            loadTestDone();
            observer.disconnect();
          }, 4500);
      },
      { threshold: 0.4 },
    );
    observer.observe($("[data-team-win]", root));
  }

  /* ---------------- reference: mention Alex's session, send, your agent reads it with otti */
  const ref = panes.ref;
  const refTx = $("[data-team-tx=ref]", ref);
  const mention = $("[data-team-mention]", ref);
  const pick = $("[data-team-pick]", ref);
  const field = $("[data-team-field]", ref);
  const send = $("[data-team-send]", ref);
  const refInitial = { tx: refTx?.innerHTML, field: field?.innerHTML };
  let refTimers = [];
  let refState = "draft"; // draft, ready, running, done
  // The mention option pulses three times the first time Reference opens with the option showing, inviting the pick
  // (not under reduced motion). Leaving Reference ends the pulses (render, above), and they don't come back.
  let hinted = false;
  const hintPick = () => {
    if (hinted || reduceMotion.matches || !pick || !mention || mention.hidden) return;
    hinted = true;
    pick.classList.add("is-hint");
  };
  const unhint = (event) => {
    if (event.animationName === "tm-hint") pick.classList.remove("is-hint");
  };
  pick?.addEventListener("animationend", unhint);
  pick?.addEventListener("animationcancel", unhint);

  // Alex's session's chip takes the place of the typed "@dead" in your message, and Send is ready.
  const mentionAlex = () => {
    refState = "ready";
    $("[data-team-typed]", field)?.insertAdjacentHTML("beforebegin", TEAM_CHIP);
    $("[data-team-typed]", field)?.remove();
    mention.hidden = true;
    send.disabled = false;
  };
  const choose = () => {
    if (refState !== "draft") return;
    mentionAlex();
    send.focus();
    say("Alex Kim's session is mentioned in your message. Send it.");
  };
  const sendMention = () => {
    if (refState !== "ready") return;
    refState = "running";
    send.classList.add("is-busy");
    send.setAttribute("aria-disabled", "true");
    send.setAttribute("aria-label", "Stop: your agent is working");
    send.innerHTML = icon("square");
    refTx.append(mark(li(`<p class="bubble">Document the dead-letter queue in docs/webhooks.md, with how to replay a delivery. <span class="tm__nb">See&nbsp;${TEAM_CHIP}.</span></p>`, "tx__user")));
    field.textContent = "Ask a question or describe a task...";
    field.classList.add("is-empty");
    const working = mark(workingRow());
    refTx.append(working);
    setStatus(rows.mine, "working");
    say("Sent. Your agent reads Alex Kim's conversation with otti.");
    const later = (ms, fn) => refTimers.push(setTimeout(fn, ms));
    const before = (el) => refTx.insertBefore(mark(el), working);
    later(900, () => {
      // The command agents use for their own history, on the mentioned session; the box shows its last turn.
      const run = li(
        `<button type="button" class="line line--btn" aria-expanded="true">${icon("chevron-right", "i--sm i--chev")}${icon("terminal")}` +
          `<span class="line__verb">Ran</span><code class="line__arg">otti conversation overview 7c1e2d0 <span class="tm__nb">--skeleton</span></code></button>` +
          `<div class="part"><pre class="codebox codebox--wrap"><span class="dim">## User — 2026-11-11T13:20:44Z — node 2a7f0c9</span>\n` +
          `Send deliveries that fail all 8 attempts to a…\n` +
          `<span class="dim">[Agent work w2: 14 calls — inspect with conversation inspect-work]</span>\n` +
          `<span class="dim">## Agent commentary</span>\n` +
          `<span class="hl">Committed and pushed 3f9c2ab: dead letters now go to webhook_dead_letters, kept 30 days, and bun run webhooks:replay sends one again.</span></pre></div>`,
        "tm__run",
      );
      const toggle = $("button", run);
      toggle.addEventListener("click", () => {
        const open = toggle.getAttribute("aria-expanded") !== "true";
        toggle.setAttribute("aria-expanded", String(open));
        $(".part", run).hidden = !open;
        settleSoon();
      });
      before(run);
    });
    later(2100, () => before(toolRow({ iconName: "pencil-line", verb: "Edited", arg: "docs/webhooks.md", meta: [{ text: "+18", cls: "add" }] })));
    later(3100, () => {
      working.remove();
      refTx.append(
        mark(
          li(
            `<p>Alex's session settled it in <code>3f9c2ab</code>: dead letters go to <code>webhook_dead_letters</code> for 30 days, and <code>bun run webhooks:replay</code> sends one again. That's now in <code>docs/webhooks.md</code>.</p>`,
            "tx__agent",
          ),
        ),
      );
      refState = "done";
      setStatus(rows.mine, "done");
      send.classList.remove("is-busy");
      send.setAttribute("aria-label", "Send (the composer is empty)");
      send.innerHTML = icon("send");
      if (replays.ref) replays.ref.hidden = false;
      say("Your agent read Alex Kim's conversation with otti and used its decision and its commit, 3f9c2ab, in docs/webhooks.md. Alex's session is unchanged.");
    });
  };
  const resetRef = () => {
    refTimers.forEach(clearTimeout);
    refTimers = [];
    refState = "draft";
    if (refTx) refTx.innerHTML = refInitial.tx;
    if (field) {
      field.innerHTML = refInitial.field;
      field.classList.remove("is-empty");
    }
    if (mention) mention.hidden = false;
    if (send) {
      send.disabled = true;
      send.classList.remove("is-busy");
      send.removeAttribute("aria-disabled");
      send.setAttribute("aria-label", "Send the message with the mention");
      send.innerHTML = icon("send");
    }
    setStatus(rows.mine, "done");
    if (replays.ref) replays.ref.hidden = true;
  };
  pick?.addEventListener("click", choose);
  send?.addEventListener("click", sendMention);
  replays.ref?.addEventListener("click", () => {
    resetRef();
    pick?.focus();
    say("Replay ready: choose Alex Kim's session in the composer, then send.");
  });

  /* ---------------- Copy link: the driver bar copies the link of Alex's session, and the app's success toast says so.
     The demo then opens your session with the link pasted into your message, where the composer makes it his
     session's chip, as a mention: Send runs the flow above. */
  const copyLink = $("[data-team-copylink]", root);
  const toast = $("[data-team-toast]", root);
  let linkTimers = [];
  let checkTimer = 0;
  // The button's icon is a check while the link is fresh on the clipboard, as the app's is.
  const linkIcon = (copied) => {
    const svg = $("svg", copyLink);
    if (svg) svg.outerHTML = copied ? icon("check", "tm__ok") : icon("copy");
  };
  // Stops a Copy link that hasn't opened your session yet (a question chosen in the rail wins), and its toast.
  const cancelLink = () => {
    linkTimers.forEach(clearTimeout);
    linkTimers = [];
    if (toast) toast.hidden = true;
  };
  // The toast stands just above the shown view's dock, over the transcript: never over the driver bar and its check,
  // nor over the message the link is pasted into.
  const placeToast = (pane) => {
    const dock = $(".tm__dock", pane);
    if (toast && dock) toast.style.bottom = `${dock.offsetHeight + 4}px`;
  };
  const pasteLink = () => {
    // Send takes the focus if the focus was in the section: on Copy link, or on the page, where Safari leaves it after a
    // click.
    const focusHere = document.activeElement === document.body || section.contains(document.activeElement);
    if (refState === "done") resetRef();
    // The link is pasted in place of the pick, so the option doesn't pulse.
    select("ref", { announce: false, hint: false });
    if (refState === "draft") {
      mentionAlex();
      say("Reference a teammate's work: the link is pasted into your message as a chip for Alex Kim's session. Send it.");
    } else if (refState === "ready") say("Reference a teammate's work: your message already mentions Alex Kim's session. Send it.");
    else say("Reference a teammate's work: your agent is reading Alex Kim's session with otti.");
    placeToast(panes.ref);
    if (focusHere) send.focus();
  };
  copyLink?.addEventListener("click", () => {
    cancelLink();
    copy(TEAM_LINK);
    linkIcon(true);
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => linkIcon(false), 1500);
    placeToast(panes.see);
    toast.hidden = false;
    replay(toast, "is-in");
    say("Link copied. Paste it in a chat to point your agent at this session.");
    linkTimers.push(
      setTimeout(
        () => {
          pasteLink();
          linkTimers.push(setTimeout(() => (toast.hidden = true), 700));
        },
        reduceMotion.matches ? 600 : 1400,
      ),
    );
  });
  select("see", { announce: false });
}
initTeams();
/* ================================================================== TEAMS SECTION · JS (end) */

/* ================================================================== BROWSER SECTION · JS (start)
   Your own browser for every agent (#browser): six films, one at a time, with a tab for each (a tablist: arrows, Home
   and End). Nothing of them loads before the page has loaded and gone idle and the section is within 400px of the
   viewport; then the chosen film plays, muted, while the section is on screen and the tab visible, the chosen tab
   filling as it plays, and the next follows when it ends. A film fades in over the one before it once it plays, so
   the screen is never blank. Pause stops them; a tab chosen while paused shows its film's poster. With reduced motion,
   Save-Data or a 2g connection the posters stay until Play. The films come from media.octomerge.dev in byte ranges
   (Safari needs them; browser-gallery.ts names them), their posters from the bundle (GALLERY_FILMS, by each tab's
   data-film).
   One block, with the BROWSER SECTION blocks of landing.html and styles.css; it uses the page's helpers ($, $$, icon,
   arrowIndex, reduceMotion) and ends by calling initGallery(). */
const GALLERY_FILMS = {
  takeover: { video: galleryFilmUrl("takeover"), poster: takeoverPoster },
  "port-forward": { video: galleryFilmUrl("port-forward"), poster: portForwardPoster },
  "signed-in": { video: galleryFilmUrl("signed-in"), poster: signedInPoster },
  "not-blocked": { video: galleryFilmUrl("not-blocked"), poster: notBlockedPoster },
  debug: { video: galleryFilmUrl("debug"), poster: debugPoster },
  automate: { video: galleryFilmUrl("automate"), poster: automatePoster },
};
function initGallery() {
  const root = $("[data-gallery]");
  if (!root) return;
  const screen = $(".gal__screen", root);
  const poster = $("[data-gal-poster]", root);
  const caption = $("[data-gal-caption]", root);
  const toggle = $("[data-gal-toggle]", root);
  const tabs = $$('[role="tab"]', root);
  const connection = navigator.connection;
  const lean = connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "");
  let index = 0;
  // Whether the films play: Pause and Play set it.
  let playing = !reduceMotion.matches && !lean;
  // Whether they may load (the page loaded and idle, the section near) and whether they may play (on screen, visible).
  let near = false;
  let onScreen = false;
  // The chosen film's video, whether it plays and has faded in, and the film before it, beneath it until then.
  let top = null;
  let ready = false;
  let under = null;

  const bar = (position) => $(".gal__bar", tabs[position]);
  const live = () => playing && near && onScreen && document.visibilityState === "visible";

  const showToggle = () => {
    toggle.hidden = false;
    toggle.setAttribute("aria-label", playing ? "Pause the films" : "Play the films");
    toggle.innerHTML = icon(playing ? "pause" : "play");
  };

  const drop = (video) => {
    if (!video) return;
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
  };

  // The chosen tab fills as its film plays: a CSS animation on the compositor, set from the video's clock whenever it
  // starts playing again (after a pause or a stall), held while it doesn't.
  const fill = (video) => {
    if (video !== top || !video.duration) return;
    const element = bar(index);
    element.style.animation = "none";
    void element.offsetWidth;
    element.style.animation = `gal-fill ${video.duration}s linear ${-video.currentTime}s forwards`;
  };
  const hold = (video) => {
    if (video === top) bar(index).style.animationPlayState = "paused";
  };

  const film = () => {
    const video = document.createElement("video");
    video.className = "gal__video";
    // The attributes as well as the properties: some browsers let a video play by itself only when both say muted.
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    for (const name of ["muted", "playsinline", "disablepictureinpicture", "disableremoteplayback"]) video.setAttribute(name, "");
    video.setAttribute("aria-hidden", "true");
    video.preload = "auto";
    video.src = GALLERY_FILMS[tabs[index].dataset.film].video;
    video.addEventListener("playing", () => {
      fill(video);
      if (video !== top || ready) return;
      ready = true;
      video.classList.add("is-in");
      const beneath = under;
      under = null;
      setTimeout(() => drop(beneath), reduceMotion.matches ? 0 : 350);
    });
    video.addEventListener("pause", () => hold(video));
    video.addEventListener("waiting", () => hold(video));
    video.addEventListener("ended", () => {
      if (video === top) choose((index + 1) % tabs.length);
    });
    screen.insertBefore(video, toggle);
    return video;
  };

  const sync = () => {
    if (!near) return;
    if (playing && !top) top = film();
    if (!top) return;
    if (live()) {
      top.play().catch((error) => {
        // A browser that refuses to start it (an autoplay policy, Low Power Mode) shows Play; an interrupted play is
        // no refusal.
        if (error?.name !== "NotAllowedError") return;
        playing = false;
        showToggle();
        if (!ready) {
          drop(top);
          top = null;
        }
      });
    } else top.pause();
  };

  function choose(next, { focus = false } = {}) {
    if (next === index) return;
    tabs.forEach((tab, position) => {
      const chosen = position === next;
      tab.setAttribute("aria-selected", String(chosen));
      tab.tabIndex = chosen ? 0 : -1;
      bar(position).style.animation = "";
    });
    if (focus) tabs[next].focus();
    screen.setAttribute("aria-labelledby", tabs[next].id);
    const text = $(".gal__text", tabs[next]);
    caption.innerHTML = `<strong>${escapeHtml($("b", text).textContent)}.</strong> ${escapeHtml($("span", text).textContent)}`;
    poster.src = GALLERY_FILMS[tabs[next].dataset.film].poster;
    // While the films play, the one showing stays beneath the next until it fades in; paused, the poster shows.
    if (top && ready && playing) {
      drop(under);
      under = top;
      under.pause();
    } else drop(top);
    top = null;
    ready = false;
    index = next;
    sync();
  }

  tabs.forEach((tab, position) => tab.addEventListener("click", () => choose(position)));
  root.querySelector('[role="tablist"]').addEventListener("keydown", (event) => {
    const next = arrowIndex(event, index, tabs.length, { wrap: true });
    if (next === null) return;
    event.preventDefault();
    choose(next, { focus: true });
  });
  toggle.addEventListener("click", () => {
    playing = !playing;
    showToggle();
    // Paused before the film showed, the poster stays.
    if (!playing && !ready) {
      drop(top);
      top = null;
    }
    sync();
  });
  showToggle();

  if (!("IntersectionObserver" in window)) {
    near = onScreen = true;
    sync();
    return;
  }
  new IntersectionObserver(
    (entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      sync();
    },
    { threshold: 0.25 },
  ).observe(screen);
  document.addEventListener("visibilitychange", sync);
  const whenNear = () => {
    const nearby = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        nearby.disconnect();
        near = true;
        sync();
      },
      { rootMargin: "400px" },
    );
    nearby.observe(root);
  };
  const whenIdle = () => ("requestIdleCallback" in window ? requestIdleCallback(whenNear, { timeout: 3000 }) : setTimeout(whenNear, 300));
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}
initGallery();
/* ================================================================== BROWSER SECTION · JS (end) */

/* ================================================================== FILM · JS (start)
   The launch film: the cover beside the headline, the hero's button and the footer's link open it in the page's
   player, a modal dialog. Nothing of it loads before then: the dialog is empty until it opens, and then gets a video
   of the cut that fits (9:16 on a phone held upright, else 16:9) with its files in the order AV1, H.264 (a browser
   plays the first it can) and the cut's poster, and the captions, on, once the film's metadata is in. The server
   serves the captions for each opening whose film loads and counts it by where the film was started (`?from=`). The
   film starts with sound: the click is the visitor's. Esc, Close or a click on the backdrop closes the player, which
   empties it (the film's source released) and gives the focus back to what opened it. One block, with FILM · HTML in
   landing.html and FILM · CSS in styles.css; it uses the page's helpers ($, $$) and ends by calling initFilm(). */
const FILM_POSTERS = { landscape: filmPosterLandscape, portrait: filmPosterPortrait };
const phoneUpright = window.matchMedia("(max-width: 40rem) and (orientation: portrait)");
function initFilm() {
  const dialog = $("[data-film-player]");
  const screen = dialog && $("[data-film-screen]", dialog);
  const openers = $$("[data-film-open]");
  // Without a modal dialog the buttons do nothing and the footer's link opens the film's file.
  if (!dialog || !screen || !openers.length || typeof dialog.showModal !== "function") return;
  let opener = null;
  // A click on the backdrop closes the player only when the press began there too: a drag along the video's timeline
  // that ends outside it doesn't.
  let pressedBackdrop = false;

  const empty = () => {
    for (const video of $$("video", screen)) {
      video.pause();
      video.removeAttribute("src");
      video.replaceChildren();
      video.load();
    }
    screen.replaceChildren();
  };

  const open = (entry, from) => {
    const cut = phoneUpright.matches ? "portrait" : "landscape";
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.preload = "auto";
    video.poster = FILM_POSTERS[cut];
    video.tabIndex = 0;
    video.setAttribute("aria-labelledby", "film-title");
    for (const file of FILM_SOURCES[cut]) {
      const source = document.createElement("source");
      source.src = `${FILM_MEDIA_ORIGIN}${file.path}`;
      source.type = file.type;
      video.append(source);
    }
    const track = document.createElement("track");
    track.kind = "captions";
    track.srclang = "en";
    track.label = "English";
    track.default = true;
    track.src = `${FILM_CAPTIONS_PATH}?from=${encodeURIComponent(entry)}`;
    // The captions join the video once its film's metadata is in: Safari on iOS 27 refuses, as media-src violations
    // of the page's policy (which allows them), every source of a video that has a <track> when the source starts
    // loading, and the film never started.
    video.addEventListener(
      "loadedmetadata",
      () => {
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

  for (const element of openers) {
    element.addEventListener("click", (event) => {
      // The footer's link opened in a new tab or window, or saved, is the file itself.
      const elsewhere = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (element instanceof HTMLAnchorElement && elsewhere) return;
      event.preventDefault();
      open(element.dataset.filmOpen, element);
    });
  }
  $("[data-film-close]", dialog)?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("pointerdown", (event) => {
    pressedBackdrop = event.target === dialog;
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && pressedBackdrop) dialog.close();
    pressedBackdrop = false;
  });
  dialog.addEventListener("close", () => {
    empty();
    document.documentElement.classList.remove("film-open");
    opener?.focus({ preventScroll: true });
    opener = null;
  });
}
initFilm();
/* ================================================================== FILM · JS (end) */
