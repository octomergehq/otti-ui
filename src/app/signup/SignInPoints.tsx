/**
 * What the sign-in card says under its heading: the product's selling points,
 * one line at a time, where the server's edition shows them
 * (sign-in-points.ts); elsewhere the tagline alone.
 *
 * The six lines play once, four seconds each, and the card comes to rest on its
 * tagline. The tagline and all six are in the page from the start, stacked in
 * one cell, so the block is as tall as its tallest line and the buttons under
 * it never move. They are a list a screen reader reads in order, whichever one
 * shows, and no live region: nothing interrupts every four seconds.
 *
 * The clock is the current dot's fill, a CSS animation (sign-in-points.css):
 * when it ends the line leaves, and when that ends the next one shows. The
 * pointer on the block and a hidden page hold the clock; with reduced motion
 * no animation runs, so the first line stands still and only the dots change
 * it. A dot shows its line and stops the sequence there. Pause stops it, as
 * does keyboard focus on the controls; Play goes on with the next line, and
 * starts over from the last one and from the rest. The controls are one
 * toolbar, so one Tab stop before the sign-in buttons: the arrow keys move
 * between them.
 */
import { useEffect, useState, type KeyboardEvent } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PRODUCT_NAME } from "@/app/product-name";
import { cn } from "@/lib/utils";
import { SIGN_IN_POINTS, SIGN_IN_POINTS_SHOWN, SIGN_IN_TAGLINE } from "./sign-in-points";

const COUNT = SIGN_IN_POINTS.length;

/** The measure of the lines and the tagline: narrower than the card, so that each takes two rows, as the tagline
 * does, in a phone's card and in a desktop's alike. */
const MEASURE = "mx-auto max-w-[19rem] text-balance";
/** In the narrowest card (a 320 px screen) two rows need 8 px of the card's padding on each side. */
const BLEED = "-mx-2";

const prefersReducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The toolbar's buttons, and which of them an event came from. */
function toolbarButtons(toolbar: HTMLElement, target: EventTarget) {
  const buttons = Array.from(toolbar.querySelectorAll("button"));
  return { buttons, at: buttons.findIndex((button) => button === target) };
}

/** Under the card's heading: the selling points where the edition shows them, its tagline elsewhere. */
export function SignInPoints() {
  return SIGN_IN_POINTS_SHOWN ? <Points /> : <p className={cn(MEASURE, "mt-1.5 text-muted-foreground")}>{SIGN_IN_TAGLINE}</p>;
}

function Points() {
  // With reduced motion nothing plays, and there is nothing to pause.
  const [still] = useState(prefersReducedMotion);
  // The line that shows; COUNT once they have played and the card rests on its tagline.
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(!still);
  // The line that shows is leaving: its clock has run.
  const [leaving, setLeaving] = useState(false);
  // Until the first change: the first line waits for the card to paint.
  const [opening, setOpening] = useState(true);
  const [away, setAway] = useState(() => document.hidden);
  // The toolbar's one Tab stop: the pause button first, so it is easy to find; a dot where there is none.
  const [tabStop, setTabStop] = useState(still ? 0 : COUNT);

  useEffect(() => {
    const update = () => setAway(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const show = (index: number, play: boolean) => {
    setShown(index);
    setPlaying(play);
    setLeaving(false);
    setOpening(false);
  };
  const stop = () => {
    setPlaying(false);
    setLeaving(false);
  };

  const onToolbarKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const { buttons, at } = toolbarButtons(event.currentTarget, event.target);
    const moves: Record<string, number> = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 };
    const next = moves[event.key];
    if (at < 0 || next === undefined) return;
    event.preventDefault();
    buttons[(next + buttons.length) % buttons.length]!.focus();
  };

  return (
    <div
      className="signin-points mt-1.5"
      data-playing={playing || undefined}
      data-opening={opening || undefined}
      data-away={away || undefined}
      data-rest={shown === COUNT || undefined}
      onAnimationEnd={(event) => {
        const part = (event.target as HTMLElement).dataset.part;
        if (part === "clock" && playing) setLeaving(true);
        else if (part === "point" && leaving) show(shown + 1, shown + 1 < COUNT);
      }}
    >
      <div className={cn(BLEED, "grid *:col-start-1 *:row-start-1")}>
        <p data-part="tagline" className={cn(MEASURE, "text-muted-foreground")}>
          {SIGN_IN_TAGLINE}
        </p>
        <ul role="list" aria-label={`What ${PRODUCT_NAME} does`} className="grid *:col-start-1 *:row-start-1">
          {SIGN_IN_POINTS.map((point, index) => (
            <li
              key={point}
              data-part="point"
              data-shown={index === shown || undefined}
              data-leaving={(index === shown && leaving) || undefined}
              className={cn(MEASURE, "font-medium tracking-[-0.01em]")}
            >
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div
        role="toolbar"
        aria-label={`What ${PRODUCT_NAME} does, one line at a time`}
        className="mt-3 flex items-center justify-center"
        onKeyDown={onToolbarKey}
        onFocus={(event) => {
          const { at } = toolbarButtons(event.currentTarget, event.target);
          if (at >= 0) setTabStop(at);
          // Keyboard focus stops the sequence, as Pause does; a click's focus leaves that to the click.
          if (playing && event.target.matches(":focus-visible")) stop();
        }}
      >
        {SIGN_IN_POINTS.map((point, index) => (
          <button
            key={point}
            type="button"
            tabIndex={tabStop === index ? 0 : -1}
            aria-label={`Show: ${point}`}
            aria-current={index === shown || undefined}
            onClick={() => show(index, false)}
            className="group grid size-6 cursor-pointer place-items-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className={cn("block h-1.5 overflow-hidden rounded-full bg-muted-foreground/80 group-hover:bg-muted-foreground", index === shown ? "w-5" : "w-1.5")}>
              {index === shown ? <span data-part="clock" className="block h-full origin-left bg-foreground" /> : null}
            </span>
          </button>
        ))}
        {still ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            tabIndex={tabStop === COUNT ? 0 : -1}
            aria-label={playing ? "Pause" : "Play"}
            title={playing ? "Pause" : "Play"}
            onClick={() => (playing ? stop() : show(shown >= COUNT - 1 ? 0 : shown + 1, true))}
            className="ml-1 cursor-pointer text-muted-foreground"
          >
            {playing ? <Pause aria-hidden className="fill-current" /> : <Play aria-hidden className="fill-current" />}
          </Button>
        )}
      </div>
    </div>
  );
}
