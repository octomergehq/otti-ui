import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Pause, Play, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ensureWrappedFonts } from "./wrapped-fonts";

/** A chapter's colours: its field (`bg`), its type (`fg`), its accent, and the colour blurred behind the story. */
export type WrappedTheme = { bg: string; fg: string; accent: string; backdrop: string };

export type WrappedSlide = {
  id: string;
  /** What the chapter says, for assistive technology (its visuals are decorative). */
  label: string;
  theme: WrappedTheme;
  /** How long it shows before the next one; null holds it (the last chapter, one with buttons). */
  durationMs: number | null;
  render: () => ReactNode;
};

const DEFAULT_SLIDE_MS = 6500;
/** A press shorter than this is a tap (next or previous); a longer one holds the chapter. */
const TAP_MS = 260;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * Wrapped's story player: one chapter at a time, full screen on a phone and a 9:16
 * frame on a wide screen, with a progress segment per chapter. A tap on the right two thirds goes on, on the left
 * third back; holding pauses; ← → and Space do the same from the keyboard, Escape closes. Each chapter moves on by
 * itself after its length unless it holds; with reduced motion nothing moves on by itself.
 */
export function WrappedStory({
  slides,
  title,
  onClose,
  closeLabel = "Close",
  startAt = 0,
}: {
  slides: WrappedSlide[];
  /** What the header says next to the mark: "Wrapped 2026", or whose it is. */
  title: ReactNode;
  onClose: () => void;
  closeLabel?: string;
  startAt?: number;
}) {
  const [index, setIndex] = useState(() => Math.min(Math.max(0, startAt), slides.length - 1));
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [round, setRound] = useState(0);
  const reducedMotion = usePrefersReducedMotion();
  const press = useRef<{ at: number; x: number; timer: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => ensureWrappedFonts(), []);
  // A shorter list (a year switched) keeps the index inside it.
  useEffect(() => setIndex((current) => Math.min(current, slides.length - 1)), [slides.length]);

  const slide = slides[index]!;
  const timed = slide.durationMs !== null && !reducedMotion;
  const indexRef = useRef(index);
  indexRef.current = index;
  const go = useCallback(
    (step: number) => {
      const current = indexRef.current;
      const next = Math.min(Math.max(0, current + step), slides.length - 1);
      // Back on the first chapter starts it again.
      if (next !== current) setIndex(next);
      else if (step < 0) setRound((value) => value + 1);
      setPaused(false);
    },
    [slides.length],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      // A key sent to the window or the document itself (a script's) has no element to look up from.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
      else if (event.key === " " || event.key === "k") {
        if (target?.closest("button, a")) return;
        event.preventDefault();
        setPaused((value) => !value);
      } else if (event.key === "Escape") onClose();
      else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  // A hidden tab doesn't move on: the chapter waits until it shows again.
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.visibilityState === "hidden");
  useEffect(() => {
    const update = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const interactive = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest("button, a, input, label, [data-wrapped-interactive]"));
  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 || interactive(event.target)) return;
    const timer = window.setTimeout(() => setHolding(true), 180);
    press.current = { at: performance.now(), x: event.clientX, timer };
  };
  const endPress = (event: React.PointerEvent, cancelled = false) => {
    const started = press.current;
    press.current = null;
    if (!started) return;
    window.clearTimeout(started.timer);
    setHolding(false);
    if (cancelled || performance.now() - started.at > TAP_MS) return;
    const box = frame.current?.getBoundingClientRect();
    const left = box ? event.clientX - box.left < box.width / 3 : false;
    go(left ? -1 : 1);
  };

  const stopped = paused || holding || hidden;
  const theme = slide.theme;
  return (
    <div className="wrapped" data-paused={stopped ? "" : undefined}>
      <div aria-hidden className="wrapped-backdrop" style={{ backgroundColor: theme.backdrop }} />
      <div
        ref={frame}
        className="wrapped-frame wrapped-grain select-none"
        style={{ background: theme.bg, color: theme.fg, transition: "background-color 500ms ease" }}
        onPointerDown={onPointerDown}
        onPointerUp={(event) => endPress(event)}
        onPointerCancel={(event) => endPress(event, true)}
        onPointerLeave={(event) => press.current && endPress(event, true)}
        onContextMenu={(event) => holding && event.preventDefault()}
      >
        <div key={`${slide.id}:${round}`} className="wrapped-slide" role="group" aria-roledescription="chapter" aria-label={`${index + 1} of ${slides.length}: ${slide.label}`}>
          {slide.render()}
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-[4cqw] pt-[3.4cqw]" style={{ color: theme.fg }}>
          <div className="wrapped-progress" role="progressbar" aria-label="Chapters" aria-valuemin={1} aria-valuemax={slides.length} aria-valuenow={index + 1}>
            {slides.map((candidate, position) => (
              <span
                key={candidate.id}
                data-state={position < index ? "done" : position === index ? "active" : "idle"}
                data-timed={position === index && timed ? "" : undefined}
                style={{ "--wrapped-slide-ms": `${candidate.durationMs ?? DEFAULT_SLIDE_MS}ms` } as CSSProperties}
              >
                <i key={position === index ? `${index}:${round}` : undefined} onAnimationEnd={position === index && timed ? () => go(1) : undefined} />
              </span>
            ))}
          </div>
          <div className="mt-[2.6cqw] flex items-center gap-[2cqw]">
            <WrappedMark className="size-[7cqw] max-h-8 max-w-8 shrink-0" />
            <div className="min-w-0 flex-1 truncate text-[clamp(12px,3.5cqw,15px)] font-semibold">{title}</div>
            {slide.durationMs !== null && !reducedMotion ? (
              <button
                type="button"
                className="wrapped-icon-button pointer-events-auto"
                onClick={() => setPaused((value) => !value)}
                aria-label={paused ? "Play" : "Pause"}
                title={paused ? "Play (Space)" : "Pause (Space)"}
              >
                {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
              </button>
            ) : null}
            <button type="button" className="wrapped-icon-button pointer-events-auto" onClick={onClose} aria-label={closeLabel} title={`${closeLabel} (Esc)`}>
              <X className="size-5" />
            </button>
          </div>
        </div>

        {index > 0 ? (
          <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:bottom-3 focus:left-3 focus:z-20" onClick={() => go(-1)}>
            Previous chapter
          </button>
        ) : null}
        {index < slides.length - 1 ? (
          <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:bottom-3 focus:right-3 focus:z-20" onClick={() => go(1)}>
            Next chapter
          </button>
        ) : null}
      </div>
      <p aria-hidden className={cn("pointer-events-none absolute bottom-3 left-0 right-0 text-center text-xs text-white/40 max-sm:hidden", index === slides.length - 1 && "invisible")}>
        Tap or press → to go on · Space pauses
      </p>
    </div>
  );
}

/** Octomerge's mark (styles/logos/logo.svg): Otti's head and four arms, each ending in a commit. */
export function WrappedMark({ className, wave = false }: { className?: string; wave?: boolean }) {
  const arms = [
    "M27.5 31A55.11 55.11 0 0 1 22 55",
    "M21.5 30A14.54 14.54 0 0 1 8 44.5",
    "M36.5 31A55.11 55.11 0 0 0 42 55",
    "M42.5 30A14.54 14.54 0 0 0 56 44.5",
  ];
  const tips: Array<[number, number]> = [
    [22, 55],
    [8, 44.5],
    [42, 55],
    [56, 44.5],
  ];
  return (
    <svg viewBox="0 0 64 64" aria-hidden focusable="false" className={className}>
      {arms.map((d, index) => (
        <g key={d} className={wave ? "wrapped-wave" : undefined} style={{ "--delay": `${index * -800}ms` } as CSSProperties}>
          <path d={d} fill="none" stroke="#8b5cf6" strokeWidth={5.6} strokeLinecap="round" />
          <circle cx={tips[index]![0]} cy={tips[index]![1]} r={5.2} fill="#06b6d4" />
        </g>
      ))}
      <path
        d="M16 20a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM23.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0ZM35.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0Z"
        fill="#06b6d4"
        fillRule="evenodd"
      />
    </svg>
  );
}
