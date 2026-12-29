/**
 * The first screen's picture plays on: one chat in a browser, on a phone and in a terminal (pictures/index.ts, `stage`). Its
 * button sends the message that is written on the phone, and the chat goes on in all three. Every part that arrives is in the
 * page already, in a template, with when it comes, where it goes and what it takes the place of, so that nothing is made
 * here. With reduced motion the parts arrive at the same pace, without moving.
 */

/** "1m 08s", as the app writes how long something takes. */
const duration = (seconds: number) => (seconds >= 60 ? `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s` : `${seconds}s`);
const secondsOf = (text: string) => [...text.matchAll(/(\d+)([hms])/g)].reduce((sum, [, amount, unit]) => sum + Number(amount) * { h: 3600, m: 60, s: 1 }[unit as "h" | "m" | "s"], 0);

export function playStage(stage: HTMLElement, announce: (message: string) => void) {
  const devices = stage.querySelector<HTMLElement>(".stage__devices");
  const next = stage.querySelector<HTMLTemplateElement>("template[data-next]");
  const send = stage.querySelector<HTMLButtonElement>("button[data-send]");
  const replay = stage.querySelector<HTMLButtonElement>("button[data-replay]");
  if (!devices || !next || !send || !replay) return;
  const before = devices.innerHTML;
  let timers: number[] = [];

  /** How long the agent has worked goes on while the picture is on screen: each clock counts from what it says when it
   * appears. */
  const clocks = new WeakMap<Element, { from: number; since: number }>();
  let onScreen = !("IntersectionObserver" in window);
  if (!onScreen) new IntersectionObserver((entries) => (onScreen = entries.at(-1)!.isIntersecting)).observe(stage);
  const tick = () => {
    for (const clock of devices.querySelectorAll("[data-clock]")) {
      const start = clocks.get(clock) ?? { from: secondsOf(clock.textContent ?? ""), since: performance.now() };
      clocks.set(clock, start);
      const text = duration(start.from + Math.floor((performance.now() - start.since) / 1000));
      if (onScreen && document.visibilityState === "visible" && clock.textContent !== text) clock.textContent = text;
    }
  };
  tick();
  setInterval(tick, 1000);

  const arrive = (part: HTMLElement) => {
    for (const place of devices.querySelectorAll(part.dataset.to!)) {
      if (part.dataset.out) for (const gone of place.querySelectorAll(`:scope > ${part.dataset.out}`)) gone.remove();
      const copy = part.cloneNode(true) as HTMLElement;
      for (const child of copy.children) child.classList.add("is-new");
      place.append(...copy.childNodes);
      // The terminal's newest line stays in view; the chat's does by its layout.
      place.scrollTop = place.scrollHeight;
    }
    tick();
  };

  send.addEventListener("click", () => {
    send.hidden = true;
    announce("Sent from the phone while the agent works. The message arrives in the browser and in the terminal, and the agent goes on with it.");
    const parts = [...next.content.querySelectorAll<HTMLElement>("[data-after]")];
    timers = parts.map((part) => window.setTimeout(() => arrive(part), Number(part.dataset.after)));
    timers.push(
      window.setTimeout(() => {
        replay.hidden = false;
        if (document.activeElement === document.body) replay.focus({ preventScroll: true });
        announce("The agent is done. The same answer shows in the browser, on the phone and in the terminal.");
      }, Math.max(...parts.map((part) => Number(part.dataset.after))) + 600),
    );
  });
  // The phone's own Send too, for a mouse or a finger.
  devices.addEventListener("click", (event) => {
    if (!send.hidden && event.target instanceof Element && event.target.closest(".stage__phone .app-send")) send.click();
  });
  replay.addEventListener("click", () => {
    timers.forEach(clearTimeout);
    devices.innerHTML = before;
    tick();
    replay.hidden = true;
    send.hidden = false;
    send.focus({ preventScroll: true });
  });
  stage.classList.add("is-ready");
}
