import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Bot,
  Drama,
  FilePenLine,
  FileSearch,
  Globe,
  ListChecks,
  MessageCircleQuestion,
  MousePointerClick,
  Moon,
  Plug,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import {
  formatWrappedCompact,
  formatWrappedDate,
  formatWrappedDuration,
  formatWrappedHour,
  formatWrappedInteger,
  wrappedChronotype,
  wrappedFigures,
  wrappedMonthName,
  WRAPPED_ARCHETYPE_COPY,
  WRAPPED_CHRONOTYPE_COPY,
  type WrappedArchetype,
  type WrappedCard,
  type WrappedFigure,
  type WrappedPerson,
  type WrappedStats,
  type WrappedToolCategory,
} from "../../../shared/wrapped";
import { WrappedMark, type WrappedSlide, type WrappedTheme } from "./story";

// ---------------------------------------------------------------------------------------------------------------------
// The palette
// ---------------------------------------------------------------------------------------------------------------------

const INK = "#060a18";
const C = { lime: "#c6f432", cyan: "#22d3ee", pink: "#ff5d8f", amber: "#ffb547", violet: "#8b5cf6", mist: "#cbd5e1", dim: "#7c89a6" } as const;
const LANE_COLORS = [C.cyan, C.violet, C.lime, C.pink, C.amber];

const themes = {
  ink: { bg: INK, fg: "#ffffff", accent: C.lime, backdrop: "#1b1f4a" },
  lime: { bg: C.lime, fg: INK, accent: INK, backdrop: C.lime },
  cyan: { bg: C.cyan, fg: INK, accent: INK, backdrop: C.cyan },
  violet: { bg: "#6d3df5", fg: "#ffffff", accent: C.lime, backdrop: C.violet },
  amber: { bg: C.amber, fg: INK, accent: INK, backdrop: C.amber },
  pink: { bg: C.pink, fg: INK, accent: INK, backdrop: C.pink },
  aurora: { bg: `linear-gradient(160deg, ${C.lime} 0%, ${C.cyan} 48%, ${C.violet} 100%)`, fg: INK, accent: INK, backdrop: C.cyan },
} satisfies Record<string, WrappedTheme>;

// ---------------------------------------------------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------------------------------------------------

function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Where a count-up's width starts (Anybody's width axis, %): it stretches to its final width as it counts. */
const COUNT_UP_STRETCH_FROM = 55;

/**
 * A number counting up to `value`, its width stretching from condensed to wide as it goes: Anybody's width axis is
 * the story's signature move. `format` writes each frame's value.
 */
export function CountUp({
  value,
  format = formatWrappedInteger,
  durationMs = 1600,
  delayMs = 150,
  stretch = [COUNT_UP_STRETCH_FROM, 112],
  className,
  style,
}: {
  value: number;
  format?: (value: number) => string;
  durationMs?: number;
  delayMs?: number;
  stretch?: [from: number, to: number];
  className?: string;
  style?: CSSProperties;
}) {
  const [progress, setProgress] = useState(() => (prefersReducedMotion() ? 1 : 0));
  useEffect(() => {
    if (prefersReducedMotion()) return setProgress(1);
    let frame = 0;
    const start = performance.now() + delayMs;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / durationMs));
      // easeOutExpo: fast, then settling.
      setProgress(t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs, delayMs]);
  const shown = progress >= 1 ? value : value * progress;
  return (
    <span
      className={className}
      style={{ ...style, fontStretch: `${stretch[0] + (stretch[1] - stretch[0]) * progress}%` }}
      aria-label={format(value)}
    >
      <span aria-hidden>{format(Number.isInteger(value) ? Math.round(shown) : shown)}</span>
    </span>
  );
}

/** Slow colour glows behind a chapter. */
function Glows({ colors }: { colors: Array<[color: string, x: string, y: string, size: string]> }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {colors.map(([color, x, y, size], index) => (
        <span
          key={index}
          className="wrapped-glow"
          style={{ background: color, left: x, top: y, width: size, height: size, opacity: 0.55, animationDelay: `${index * -5}s` }}
        />
      ))}
    </div>
  );
}

/** Otti, large and faint, in a bright chapter's corner: the mark's arms as the year's branches. */
function FieldMark({ color = INK, opacity = 0.08 }: { color?: string; opacity?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" className="wrapped-fade pointer-events-none absolute -bottom-[18cqw] -right-[22cqw] h-[95cqw] w-[95cqw] rotate-[-14deg]" style={{ opacity }}>
      <g fill="none" stroke={color} strokeWidth={5.6} strokeLinecap="round">
        <path d="M27.5 31A55.11 55.11 0 0 1 22 55M21.5 30A14.54 14.54 0 0 1 8 44.5M36.5 31A55.11 55.11 0 0 0 42 55M42.5 30A14.54 14.54 0 0 0 56 44.5" />
      </g>
      <g fill={color}>
        <circle cx={22} cy={55} r={5.2} />
        <circle cx={8} cy={44.5} r={5.2} />
        <circle cx={42} cy={55} r={5.2} />
        <circle cx={56} cy={44.5} r={5.2} />
        <path fillRule="evenodd" d="M16 20a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM23.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0ZM35.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0Z" />
      </g>
    </svg>
  );
}

/**
 * A chapter's stage: its content fills the frame (`min-h-full`, so `mt-auto` and centring work), and when it needs more
 * height than the frame has (a short or wide frame: a desktop's 9:16, a small phone) it is scaled down, from the top
 * centre, until it fits: nothing is ever cut off.
 */
function FitToFrame({ className, children }: { className: string; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const frame = outer.current;
    const content = inner.current;
    if (!frame || !content) return;
    const measure = () => {
      const available = frame.clientHeight;
      const needed = content.offsetHeight;
      setScale(needed > available + 1 ? Math.max(0.5, available / needed) : 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={outer} className="absolute inset-0 z-[1] overflow-hidden">
      <div ref={inner} className={className} style={scale < 1 ? { transform: `scale(${scale})`, transformOrigin: "top center" } : undefined}>
        {children}
      </div>
    </div>
  );
}

/** A chapter's layout: its kicker, then its content, from below the header to the bottom. */
function Chapter({ kicker, children, align = "start", className }: { kicker: string; children: ReactNode; align?: "start" | "center" | "end"; className?: string }) {
  return (
    <FitToFrame
      className={`flex min-h-full flex-col px-[7cqw] pb-[9cqw] pt-[22cqw] ${align === "center" ? "justify-center" : align === "end" ? "justify-end" : "justify-start"} ${className ?? ""}`}
    >
      <p className="wrapped-kicker wrapped-rise mb-[3cqw] opacity-80">{kicker}</p>
      {children}
    </FitToFrame>
  );
}

const big = "wrapped-display block font-[900] leading-[0.86] tracking-[-0.02em] [text-wrap:balance]";
const body = "text-[clamp(14px,4.7cqw,22px)] font-medium leading-snug";
const small = "text-[clamp(12px,3.7cqw,17px)] leading-snug opacity-80";

/** Props that make an element rise into place `delay` ms after its chapter shows (wrapped.css, `[data-wrapped-rise]`). */
function rise(delay: number): { "data-wrapped-rise": string; style: CSSProperties } {
  return { "data-wrapped-rise": "", style: { "--delay": `${delay}ms` } as CSSProperties };
}

function percent(share: number): string {
  const value = share * 100;
  return `${value >= 10 || value === 0 ? Math.round(value) : value.toFixed(1)}%`;
}

/** English runs about ¾ of a word to a token. */
const WORDS_PER_TOKEN = 0.75;
/** Macbeth's length in words, by Open Source Shakespeare's count (opensourceshakespeare.org). */
const MACBETH_WORDS = 17_121;

/** What `tokens` tokens make in Macbeths, in words: "10.2 million Macbeths", "1,204 Macbeths", "40% of Macbeth". */
function inMacbeths(tokens: number): string | null {
  const plays = (tokens * WORDS_PER_TOKEN) / MACBETH_WORDS;
  const tenths = (value: number) => value.toFixed(1).replace(/\.0$/, "");
  if (plays >= 999_950_000) return `${tenths(plays / 1e9)} billion Macbeths`;
  if (plays >= 999_950) return `${tenths(plays / 1e6)} million Macbeths`;
  if (plays >= 1.5) return `${formatWrappedInteger(plays)} Macbeths`;
  if (plays >= 0.95) return "one whole Macbeth";
  if (plays >= 0.05) return `${Math.round(plays * 100)}% of Macbeth`;
  return null;
}

/** Anybody's advance widths at weight 900 and width 100%, in ems (measured with the font): what fitting reads. */
function glyphEm(glyph: string): number {
  if (/[0-9]/.test(glyph)) return 0.67;
  if (glyph === "," || glyph === "'") return 0.35;
  if (glyph === "." || glyph === ":") return 0.29;
  if (glyph === " " || glyph === "\u00a0") return 0.26;
  if (/[MW]/.test(glyph)) return 1.01;
  if (/[mw]/.test(glyph)) return 0.95;
  if (/[A-Z]/.test(glyph)) return 0.73;
  if (/[a-z]/.test(glyph)) return 0.68;
  return 0.66;
}
const emWidth = (text: string) => [...text].reduce((sum, glyph) => sum + glyphEm(glyph), 0);
/** The width a chapter's text has: the frame's, less its padding and a margin. */
const TEXT_WIDTH_CQW = 84;

/** A number's size and final width, as large as `max` (cqw) allows on one line: as wide as 112% while it fits, then
 * narrower, then smaller. */
function fitNumber(text: string, max: number, width = TEXT_WIDTH_CQW): { fontSize: string; stretch: number } {
  const em = emWidth(text);
  for (const stretch of [112, 104, 96, 88, 80, 72]) if ((em * stretch * max) / 100 <= width) return { fontSize: `${max}cqw`, stretch };
  return { fontSize: `${(width / ((em * 72) / 100)).toFixed(2)}cqw`, stretch: 72 };
}

/** A title that wraps well: its last word, when short ("6", "5.5", "PM"), stays with the one before it. */
function keepLastWord(text: string): string {
  return text.replace(/ (\S{1,3})$/, "\u00a0$1");
}

/** A title's size: as large as `max` (cqw) while its longest word fits on a line (titles wrap between words). */
function fitWords(text: string, max: number, width = TEXT_WIDTH_CQW): string {
  const longest = Math.max(...keepLastWord(text).split(/ +/).map(emWidth));
  return `${Math.min(max, width / Math.max(longest, 0.5)).toFixed(2)}cqw`;
}

/**
 * A count-up's size and final width, as fitNumber's but so that every frame fits, at the width it has then: the final
 * value isn't always the widest, since 233.96B ends as "234B" but passes "225.5B" on the way (and 1.02T "999.9B").
 * The late frames are both the longest values and the widest, so they are sampled most densely.
 */
function fitCountUp(value: number, format: (value: number) => string, max: number, width = TEXT_WIDTH_CQW): { fontSize: string; stretch: number } {
  const frames: Array<{ progress: number; em: number }> = [];
  for (let step = 0; step <= 240; step++) {
    const progress = 1 - (step / 240) ** 2;
    const shown = value * progress;
    frames.push({ progress, em: emWidth(format(Number.isInteger(value) ? Math.round(shown) : shown)) });
  }
  const widest = (stretch: number) =>
    Math.max(...frames.map(({ progress, em }) => (em * (COUNT_UP_STRETCH_FROM + (stretch - COUNT_UP_STRETCH_FROM) * progress)) / 100));
  for (const stretch of [112, 104, 96, 88, 80, 72]) if (widest(stretch) * max <= width) return { fontSize: `${max}cqw`, stretch };
  return { fontSize: `${(width / widest(72)).toFixed(2)}cqw`, stretch: 72 };
}

/** A number counting up as large as fits, on every frame of its count. */
function BigNumber({ value, format = formatWrappedInteger, max, color, durationMs }: { value: number; format?: (value: number) => string; max: number; color?: string; durationMs?: number }) {
  const fit = useMemo(() => fitCountUp(value, format, max), [value, format, max]);
  return (
    <CountUp
      value={value}
      format={format}
      durationMs={durationMs}
      stretch={[COUNT_UP_STRETCH_FROM, fit.stretch]}
      className={`${big} whitespace-nowrap`}
      style={{ fontSize: fit.fontSize, color }}
    />
  );
}

/** Arms of the year's branches converging on one merge commit: one per agent at once, up to 40. */
function MergeLanes({ count, accent }: { count: number; accent: string }) {
  const lanes = Math.max(2, Math.min(40, count));
  const merge = { x: 50, y: 26 };
  return (
    <svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 h-full w-full">
      {Array.from({ length: lanes }, (_, index) => {
        const x = 3 + (94 * index) / (lanes - 1);
        const spread = (x - 50) * 0.35;
        const d = `M${x.toFixed(2)} 150 C${x.toFixed(2)} ${(98 - Math.abs(spread)).toFixed(2)}, ${(50 + spread).toFixed(2)} 58, ${merge.x} ${merge.y}`;
        const color = LANE_COLORS[index % LANE_COLORS.length]!;
        return (
          <path
            key={index}
            d={d}
            pathLength={1}
            fill="none"
            stroke={color}
            strokeWidth={lanes > 24 ? 0.7 : 1}
            strokeLinecap="round"
            opacity={0.85}
            className="wrapped-draw"
            style={{ "--delay": `${200 + index * (1200 / lanes)}ms` } as CSSProperties}
          />
        );
      })}
      <circle cx={merge.x} cy={merge.y} r={4.2} fill={accent} className="wrapped-pulse" style={{ filter: `drop-shadow(0 0 3px ${accent})` }} />
      <circle cx={merge.x} cy={merge.y} r={2.2} fill="#ffffff" />
    </svg>
  );
}

/** The day around the clock: one bar per hour, midnight at the top, the peak hour in the accent. */
function HourClock({ hours, peak, fg, accent }: { hours: number[]; peak: number | null; fg: string; accent: string }) {
  const max = Math.max(1, ...hours);
  const inner = 30;
  const outer = 88;
  return (
    <svg viewBox="0 0 200 200" aria-hidden className="mx-auto block w-[80cqw] max-w-full">
      <circle cx={100} cy={100} r={inner - 6} fill="none" stroke={fg} strokeOpacity={0.25} strokeWidth={0.6} strokeDasharray="1.5 2.5" />
      {hours.map((value, hour) => {
        const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
        const length = 4 + ((outer - inner) * value) / max;
        const [x1, y1] = [100 + Math.cos(angle) * inner, 100 + Math.sin(angle) * inner];
        const [x2, y2] = [100 + Math.cos(angle) * (inner + length), 100 + Math.sin(angle) * (inner + length)];
        return (
          <line
            key={hour}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            pathLength={1}
            stroke={hour === peak ? accent : fg}
            strokeOpacity={hour === peak ? 1 : 0.55}
            strokeWidth={6.2}
            strokeLinecap="round"
            className="wrapped-draw"
            style={{ "--delay": `${150 + hour * 45}ms` } as CSSProperties}
          />
        );
      })}
      {[0, 6, 12, 18].map((hour) => {
        const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
        return (
          <text key={hour} x={100 + Math.cos(angle) * 96} y={100 + Math.sin(angle) * 96 + 3} textAnchor="middle" fontSize={8.5} fill={fg} fillOpacity={0.75} className="wrapped-mono">
            {String(hour).padStart(2, "0")}
          </text>
        );
      })}
    </svg>
  );
}

/** The year as twelve small month calendars, each day lit by how much happened on it. */
function YearCalendar({ stats, accent, fg }: { stats: WrappedStats; accent: string; fg: string }) {
  const days = stats.rhythm.days;
  const active = days.filter((value) => value > 0).sort((a, b) => a - b);
  const quantile = (q: number) => active[Math.min(active.length - 1, Math.floor(q * active.length))] ?? 0;
  const cuts = [quantile(0.25), quantile(0.5), quantile(0.75)];
  const level = (value: number) => (value <= 0 ? 0 : value <= cuts[0]! ? 1 : value <= cuts[1]! ? 2 : value <= cuts[2]! ? 3 : 4);
  const opacity = [0.12, 0.38, 0.58, 0.8, 1];
  const busiest = stats.peaks.busiestDay?.date ?? null;
  const year = stats.year;
  return (
    <div aria-hidden className="grid grid-cols-4 gap-x-[3cqw] gap-y-[2.6cqw]">
      {Array.from({ length: 12 }, (_, month) => {
        const first = Date.UTC(year, month, 1);
        const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        const offset = (new Date(first).getUTCDay() + 6) % 7;
        const startIndex = Math.round((first - Date.UTC(year, 0, 1)) / 86_400_000);
        return (
          <div key={month} className="wrapped-fade" style={{ "--delay": `${200 + month * 70}ms` } as CSSProperties}>
            <p className="wrapped-mono mb-[0.8cqw] text-[2.4cqw] uppercase tracking-[0.12em] opacity-70">{wrappedMonthName(month).slice(0, 3)}</p>
            <div className="grid grid-cols-7 gap-[0.45cqw]">
              {Array.from({ length: offset }, (_, index) => (
                <span key={`pad-${index}`} />
              ))}
              {Array.from({ length }, (_, day) => {
                const index = startIndex + day;
                const value = index < days.length ? days[index]! : -1;
                const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day + 1).padStart(2, "0")}`;
                return (
                  <span
                    key={day}
                    className="aspect-square rounded-[0.4cqw]"
                    style={{
                      background: value < 0 ? "transparent" : level(value) === 0 ? fg : accent,
                      opacity: value < 0 ? 1 : level(value) === 0 ? 0.1 : opacity[level(value)],
                      outline: date === busiest ? `0.4cqw solid ${fg}` : undefined,
                      outlineOffset: "0.25cqw",
                      border: value < 0 ? `1px dashed color-mix(in srgb, ${fg} 18%, transparent)` : undefined,
                    }}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const TOOL_LABELS: Record<WrappedToolCategory, { label: string; icon: LucideIcon }> = {
  shell: { label: "shell commands", icon: Terminal },
  reads: { label: "files read and searched", icon: FileSearch },
  edits: { label: "file edits", icon: FilePenLine },
  browser: { label: "browser actions", icon: MousePointerClick },
  waits: { label: "naps until something happened", icon: Moon },
  plans: { label: "plan updates", icon: ListChecks },
  web: { label: "web searches and reads", icon: Globe },
  mcp: { label: "MCP tool calls", icon: Plug },
  subagents: { label: "sub-agents started", icon: Bot },
  questions: { label: "questions for a human", icon: MessageCircleQuestion },
};

function Avatar({ person, className }: { person: WrappedPerson; className?: string }) {
  const [failed, setFailed] = useState(false);
  const initial = (person.name || person.handle || "?").trim().slice(0, 1).toUpperCase();
  return person.avatarUrl && !failed ? (
    <img src={person.avatarUrl} alt="" className={`rounded-full object-cover ${className ?? ""}`} onError={() => setFailed(true)} referrerPolicy="no-referrer" />
  ) : (
    <span aria-hidden className={`inline-flex items-center justify-center rounded-full bg-white/15 font-semibold ${className ?? ""}`}>
      {initial}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The chapters
// ---------------------------------------------------------------------------------------------------------------------

export type WrappedStoryContext = {
  /** The owner reads "you"; anyone else reads the owner's name. */
  audience: "owner" | "public";
  person: WrappedPerson;
  productName: string;
  wordmark: { base: string; accent: string };
  /** Under the first chapter's title: a year picker, a note that numbers may still grow. */
  introExtra?: ReactNode;
  /** The last chapter's buttons. */
  summaryActions: ReactNode;
  /** The cards a shared Wrapped leaves out (its owner's choice): they, and their numbers on the summary, don't show. */
  hiddenCards?: readonly WrappedCard[];
};

/** The words a chapter uses for whose year it is. */
function voice(context: WrappedStoryContext) {
  const first = (context.person.name.trim().split(/\s+/)[0] || context.person.handle || "Their").replace(/[.,]$/, "");
  return context.audience === "owner"
    ? { name: "you", Name: "You", their: "your", Their: "Your", agents: "your agents", Agents: "Your agents", was: "were", have: "have" }
    : { name: first, Name: first, their: `${first}'s`, Their: `${first}'s`, agents: `${first}'s agents`, Agents: `${first}'s agents`, was: "was", have: "has" };
}

/** The cards an archetype's reason line takes its numbers from: when one is left out, the line goes too. */
const ARCHETYPE_SOURCES: Readonly<Record<WrappedArchetype, readonly WrappedCard[]>> = {
  conductor: ["parallel", "work"],
  "night-owl": ["rhythm"],
  "early-bird": ["rhythm"],
  marathoner: ["calendar"],
  "weekend-warrior": ["rhythm"],
  "shell-whisperer": ["tools"],
  "browser-pilot": ["tools"],
  "deep-thinker": ["models"],
  explorer: ["models", "work"],
  builder: ["calendar"],
};

function archetypeReason(stats: WrappedStats, archetype: WrappedArchetype): string {
  const { totals, rhythm, peaks, tools } = stats;
  const toolShare = (value: number) => (totals.toolCalls > 0 ? value / totals.toolCalls : 0);
  switch (archetype) {
    case "conductor":
      return `${formatWrappedInteger(peaks.parallel?.agents ?? 0)} agents at once, and ${formatWrappedInteger(totals.subagents)} sub-agents started.`;
    case "night-owl":
      return `${percent(rhythm.nightShare)} of the steps between 10 PM and 6 AM.`;
    case "early-bird":
      return `${percent(rhythm.morningShare)} of the steps between 5 and 9 AM.`;
    case "marathoner":
      return `${formatWrappedInteger(peaks.longestStreak?.days ?? 0)} days in a row with agents at work.`;
    case "weekend-warrior":
      return `${percent(rhythm.weekendShare)} of the steps on Saturdays and Sundays.`;
    case "shell-whisperer":
      return `${percent(toolShare(tools.shell))} of all tool calls were shell commands.`;
    case "browser-pilot":
      return `${percent(toolShare(tools.browser))} of all tool calls drove a browser.`;
    case "deep-thinker": {
      const deep = stats.efforts.filter((effort) => effort.effort === "max" || effort.effort === "xhigh").reduce((sum, effort) => sum + effort.share, 0);
      return `${percent(deep)} of the steps at the highest efforts.`;
    }
    case "explorer":
      return `${formatWrappedInteger(stats.modelCount)} models across ${formatWrappedInteger(totals.projects)} projects.`;
    default:
      return `${formatWrappedInteger(totals.activeDays)} days of steady work.`;
  }
}

/** The chapters of one year's story, in order; a chapter without numbers to tell is left out, and so is one its owner
 * left out of a shared Wrapped (`context.hiddenCards`). */
export function buildWrappedSlides(stats: WrappedStats, context: WrappedStoryContext): WrappedSlide[] {
  const v = voice(context);
  const { totals, peaks, rhythm } = stats;
  const hidden = new Set(context.hiddenCards ?? []);
  const shows = (card: WrappedCard) => !hidden.has(card);
  const slides: WrappedSlide[] = [];
  // A year without steps has nothing to tell. One shared without its tokens card has no steps in its snapshot: it was
  // shared from a year with work (the share is offered only then).
  const empty = shows("tokens") && totals.steps === 0;

  slides.push({
    id: "intro",
    label: `${context.productName} Wrapped ${stats.year}`,
    theme: themes.ink,
    durationMs: empty ? null : 5200,
    render: () => (
      <>
        <Glows colors={[[C.violet, "45%", "-10%", "80cqw"], [C.cyan, "-30%", "55%", "75cqw"], [C.pink, "50%", "70%", "45cqw"]]} />
        <Chapter kicker={`${context.productName} Wrapped`} align="center">
          <WrappedMark wave className="wrapped-pop mb-[4cqw] h-[30cqw] w-[30cqw]" />
          <h1
            className={`${big} wrapped-rise`}
            style={{ "--delay": "120ms", fontSize: fitNumber(String(stats.year), 32).fontSize, fontStretch: `${fitNumber(String(stats.year), 32).stretch}%`, background: `linear-gradient(120deg, #fff 10%, ${C.lime} 90%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } as CSSProperties}
          >
            {stats.year}
          </h1>
          <p className={`${body} mt-[4cqw] max-w-[78cqw]`} {...rise(300)}>
            {context.audience === "owner" ? "Your year with your agents, merged into one story." : `${v.Their} year with their agents, merged into one story.`}
          </p>
          {context.introExtra ? <div className="wrapped-rise mt-[5cqw]" style={{ "--delay": "450ms" } as CSSProperties}>{context.introExtra}</div> : null}
          {!empty ? (
            <p className="wrapped-mono wrapped-fade mt-auto pt-[6cqw] text-[3cqw] uppercase tracking-[0.2em] opacity-60" style={{ "--delay": "900ms" } as CSSProperties}>
              Tap to begin →
            </p>
          ) : null}
        </Chapter>
      </>
    ),
  });

  if (empty) {
    slides.push({
      id: "summary",
      label: "Nothing to tell yet",
      theme: themes.ink,
      durationMs: null,
      render: () => (
        <Chapter kicker="Not yet" align="center">
          <p className={big} style={{ fontSize: fitWords("The story starts with the first chat.", 12) }}>The story starts with the first chat.</p>
          <p className={`${body} mt-[5cqw] opacity-80`}>
            {context.audience === "owner"
              ? `Once your agents get to work, ${stats.year}'s Wrapped fills up with their tokens, hours, tools and models.`
              : `${v.Agents} haven't done any work in ${stats.year} yet.`}
          </p>
          <div className="mt-[7cqw] flex flex-wrap gap-[3cqw]">{context.summaryActions}</div>
        </Chapter>
      ),
    });
    return slides;
  }

  // Tokens first: every token the models processed, prompt cache included, is Wrapped's headline; steps are its
  // detail. Its sense of scale is in Macbeths.
  if (shows("tokens")) {
    const novels = (totals.outputTokens * WORDS_PER_TOKEN) / 90_000;
    const cached = totals.inputTokens > 0 ? totals.cacheReadTokens / totals.inputTokens : 0;
    const macbeths = inMacbeths(totals.tokens);
    slides.push({
      id: "tokens",
      label: `${formatWrappedCompact(totals.tokens)} tokens`,
      theme: themes.lime,
      durationMs: 7000,
      render: () => (
        <>
          <FieldMark />
          <Chapter kicker="Tokens" align="center">
            <BigNumber value={totals.tokens} format={formatWrappedCompact} max={30} />
            <p className={`${body} mt-[4cqw] max-w-[80cqw]`} {...rise(450)}>
              tokens read and written by {v.agents}, prompt cache included.
            </p>
            {macbeths ? (
              <>
                <p
                  className="wrapped-pop wrapped-display mt-[5cqw] inline-flex max-w-full items-center gap-[2.2cqw] self-start rounded-[2.4cqw] px-[3.6cqw] py-[2.3cqw] text-[clamp(15px,5.6cqw,27px)] font-[800] leading-[1.05] rotate-[-2.5deg] [text-wrap:balance]"
                  style={{ "--delay": "1250ms", background: INK, color: C.lime, fontStretch: "85%" } as CSSProperties}
                >
                  <Drama aria-hidden className="size-[1.15em] shrink-0" strokeWidth={2.25} />
                  <span>{macbeths}</span>
                </p>
              </>
            ) : null}
            <dl className="mt-[6cqw] grid grid-cols-2 gap-x-[5cqw] border-t border-black/15 pt-[5cqw]" {...rise(750)}>
              <div>
                <dt className="sr-only">tokens read</dt>
                <dd className="wrapped-display text-[10cqw] font-[850] leading-none" style={{ fontStretch: "88%" }}>
                  {formatWrappedCompact(totals.inputTokens)}
                </dd>
                <dd className={`${small} mt-[1.5cqw]`}>read{cached >= 0.01 ? `, ${percent(cached)} of them from the prompt cache` : ""}</dd>
              </div>
              <div>
                <dt className="sr-only">tokens written</dt>
                <dd className="wrapped-display text-[10cqw] font-[850] leading-none" style={{ fontStretch: "88%" }}>
                  {formatWrappedCompact(totals.outputTokens)}
                </dd>
                <dd className={`${small} mt-[1.5cqw]`}>
                  written{novels >= 1 ? `: about ${formatWrappedInteger(novels)} ${Math.round(novels) === 1 ? "novel's" : "novels'"} worth, thinking included` : ", thinking included"}
                </dd>
              </div>
            </dl>
            <p className={`${small} mt-[5cqw]`} {...rise(1050)}>
              Across {formatWrappedInteger(totals.steps)} model {totals.steps === 1 ? "step" : "steps"}, each a request a model answered.
            </p>
          </Chapter>
        </>
      ),
    });
  }

  if (shows("messages") && totals.messagesWritten + totals.agentReplies > 0) {
    const ratio = totals.messagesWritten > 0 ? totals.agentReplies / totals.messagesWritten : 0;
    slides.push({
      id: "messages",
      label: `${formatWrappedInteger(totals.messagesWritten)} messages sent`,
      theme: themes.ink,
      durationMs: 7000,
      render: () => (
        <>
          <Glows colors={[[C.pink, "45%", "0%", "65cqw"], [C.cyan, "-25%", "55%", "70cqw"]]} />
          <Chapter kicker="Messages" align="center">
            <div className="wrapped-rise max-w-[78%] self-end rounded-[6cqw] rounded-br-[1.5cqw] bg-white px-[5cqw] py-[4cqw] text-[#060a18]" style={{ "--delay": "150ms" } as CSSProperties}>
              <p className="wrapped-display text-[13cqw] font-[850] leading-none">{formatWrappedInteger(totals.messagesWritten)}</p>
              <p className="mt-[1.5cqw] text-[clamp(12px,3.8cqw,17px)] font-medium">{context.audience === "owner" ? "messages you sent" : `messages ${v.name} sent`}</p>
            </div>
            <div className="wrapped-rise mt-[5cqw] max-w-[86%] self-start rounded-[6cqw] rounded-bl-[1.5cqw] px-[5cqw] py-[4cqw]" style={{ background: C.cyan, color: INK, "--delay": "550ms" } as CSSProperties}>
              <p className="wrapped-display text-[13cqw] font-[850] leading-none">{formatWrappedInteger(totals.agentReplies)}</p>
              <p className="mt-[1.5cqw] text-[clamp(12px,3.8cqw,17px)] font-medium">answers from {v.agents}</p>
            </div>
            {totals.agentMessages > 0 ? (
              <div className="wrapped-rise mt-[5cqw] max-w-[80%] self-start rounded-[6cqw] rounded-bl-[1.5cqw] px-[5cqw] py-[4cqw]" style={{ background: C.violet, "--delay": "900ms" } as CSSProperties}>
                <p className="wrapped-display text-[10cqw] font-[850] leading-none">{formatWrappedInteger(totals.agentMessages)}</p>
                <p className="mt-[1.5cqw] text-[clamp(12px,3.8cqw,17px)] font-medium">messages agents sent each other</p>
              </div>
            ) : null}
            {ratio >= 1.5 ? (
              <p className={`${small} mt-[6cqw]`} {...rise(1200)}>
                Every message got about {formatWrappedInteger(ratio)} answers back.
              </p>
            ) : null}
          </Chapter>
        </>
      ),
    });
  }

  if (shows("hours") && totals.agentHours > 0) {
    const weeks = totals.agentHours / 40;
    const atOnce = totals.activeHours > 0 ? totals.agentHours / totals.activeHours : 0;
    const longestRun = peaks.longestRun && peaks.longestRun.minutes >= 15 ? peaks.longestRun : null;
    slides.push({
      id: "hours",
      label: `${formatWrappedInteger(totals.agentHours)} agent-hours`,
      theme: themes.cyan,
      durationMs: 6500,
      render: () => (
        <>
          <FieldMark />
          <Chapter kicker="Agent-hours" align="center">
            <BigNumber value={Math.round(totals.agentHours)} max={28} />
            <p className={`${body} mt-[5cqw] max-w-[82cqw]`} {...rise(500)}>
              hours of agents at work{weeks >= 1 ? `: ${formatWrappedInteger(weeks)} ${Math.round(weeks) === 1 ? "work week" : "work weeks"}, at forty hours a week.` : "."}
            </p>
            {atOnce >= 1.05 ? (
              <p className={`${small} mt-[4cqw]`} {...rise(800)}>
                In {formatWrappedInteger(totals.activeHours)} hours with agents running, {atOnce.toFixed(1)} worked at a time on average.
              </p>
            ) : null}
            {longestRun ? (
              // The longest stretch one agent worked without a break.
              <div className="mt-[7cqw] border-t border-black/15 pt-[5cqw]" {...rise(1100)}>
                <p className="wrapped-display text-[12cqw] font-[850] leading-none" style={{ fontStretch: "88%" }}>
                  {formatWrappedDuration(longestRun.minutes)}
                </p>
                <p className={`${small} mt-[1.5cqw]`}>
                  the longest run: one agent, {formatWrappedInteger(longestRun.steps)} {longestRun.steps === 1 ? "step" : "steps"} without a break, on{" "}
                  {formatWrappedDate(longestRun.date)}.
                </p>
              </div>
            ) : null}
          </Chapter>
        </>
      ),
    });
  }

  if (shows("parallel") && peaks.parallel && peaks.parallel.agents >= 2) {
    const agents = peaks.parallel.agents;
    const [date, time] = peaks.parallel.at.split("T") as [string, string];
    const octopuses = Math.ceil(agents / 8);
    slides.push({
      id: "parallel",
      label: `${agents} agents at once`,
      theme: themes.ink,
      durationMs: 7000,
      render: () => (
        <>
          <MergeLanes count={agents} accent={C.pink} />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent via-[#060a18]/40 to-[#060a18]" />
          <Chapter kicker="Most at once" align="end">
            <BigNumber value={agents} durationMs={1300} max={40} color={C.pink} />
            <p className={`${body} mt-[2cqw]`} {...rise(400)}>
              agents at work at the same time, on {formatWrappedDate(date)} at {time}.
            </p>
            <p className={`${small} mt-[3cqw]`} {...rise(700)}>
              {agents > 8
                ? `Otti has eight arms. ${v.Name} needed ${formatWrappedInteger(octopuses)} octopuses.`
                : `${formatWrappedInteger(agents)} of Otti's eight arms, all busy at once.`}
              {peaks.mostSubagents && peaks.mostSubagents >= 2 ? ` One chat alone started ${formatWrappedInteger(peaks.mostSubagents)} sub-agents.` : ""}
            </p>
          </Chapter>
        </>
      ),
    });
  }

  if (shows("tools") && totals.toolCalls > 0) {
    // Shell commands, file edits, file reads and browser actions first, then the busiest of the
    // rest. Sub-agents are counted in the work chapter, as the conversations they are: a count of start_subagent calls
    // beside it would be a second, different number for the same thing.
    const tiles = [
      ...PRIMARY_TOOLS.map((category) => ({ category, value: stats.tools[category] })),
      ...(Object.keys(TOOL_LABELS) as WrappedToolCategory[])
        .filter((category) => category !== "subagents" && !(PRIMARY_TOOLS as readonly WrappedToolCategory[]).includes(category))
        .map((category) => ({ category, value: stats.tools[category] }))
        .sort((a, b) => b.value - a.value),
    ]
      .filter((tile) => tile.value > 0)
      .slice(0, 6);
    slides.push({
      id: "tools",
      label: `${formatWrappedInteger(totals.toolCalls)} tool calls`,
      theme: themes.ink,
      durationMs: 8000,
      render: () => (
        <>
          <Glows colors={[[C.lime, "50%", "-15%", "60cqw"], [C.cyan, "-30%", "70%", "60cqw"]]} />
          <Chapter kicker="Tool calls">
            <BigNumber value={totals.toolCalls} max={22} color={C.lime} />
            <p className={`${body} mt-[2cqw]`} {...rise(300)}>
              times {v.agents} reached for a tool.
            </p>
            <div className="mt-auto grid grid-cols-2 gap-[3cqw] pt-[5cqw]">
              {tiles.map(({ category, value }, index) => {
                const { label, icon: Icon } = TOOL_LABELS[category];
                return (
                  <div key={category} className="wrapped-rise rounded-[4cqw] border border-white/12 bg-white/[0.06] p-[3.5cqw]" style={{ "--delay": `${500 + index * 110}ms` } as CSSProperties}>
                    <Icon aria-hidden className="mb-[2cqw] size-[5.5cqw]" style={{ color: LANE_COLORS[index % LANE_COLORS.length] }} />
                    <p className="wrapped-display text-[8.5cqw] font-[800] leading-none" style={{ fontStretch: "92%" }}>
                      {formatWrappedCompact(value)}
                    </p>
                    <p className="mt-[1.5cqw] text-[clamp(11px,3.2cqw,15px)] leading-tight opacity-75">{label}</p>
                  </div>
                );
              })}
            </div>
          </Chapter>
        </>
      ),
    });
  }

  if (shows("work") && totals.conversations + totals.subagents > 0) {
    const named = stats.projects.filter((project) => project.kind === "project" && project.name).slice(0, 3);
    const topProject = stats.projects.find((project) => project.kind === "project") ?? null;
    slides.push({
      id: "work",
      label: `${formatWrappedInteger(totals.conversations)} ${totals.conversations === 1 ? "chat" : "chats"}`,
      theme: themes.pink,
      durationMs: 7500,
      render: () => (
        <Chapter kicker="The work">
          <BigNumber value={totals.conversations} max={26} />
          <p className={`${body} mt-[2cqw]`} {...rise(300)}>
            {totals.conversations === 1 ? "chat started, and with it:" : "chats started, and with them:"}
          </p>
          <dl className="mt-[5cqw] grid grid-cols-2 gap-x-[4cqw] gap-y-[4cqw]">
            {workFacts(stats)
              .filter(([value]) => value > 0)
              .map(([value, plural, singular], index) => (
                <div key={plural} {...rise(500 + index * 120)}>
                  <dt className="sr-only">{plural}</dt>
                  <dd className="wrapped-display text-[11cqw] font-[850] leading-none" style={{ fontStretch: "90%" }}>
                    {formatWrappedInteger(value)}
                  </dd>
                  <dd className={`${small} mt-[1cqw]`}>{value === 1 ? singular : plural}</dd>
                </div>
              ))}
          </dl>
          <div className="mt-auto pt-[5cqw]" {...rise(1100)}>
            {named.length > 0 ? (
              <ol className="space-y-[2cqw]">
                {named.map((project, index) => (
                  <li key={project.name} className="flex items-baseline gap-[2.5cqw] text-[clamp(13px,4cqw,18px)] font-semibold">
                    <span className="wrapped-mono opacity-60">{index + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{project.name}</span>
                    <span className="wrapped-mono opacity-80">{percent(project.share)}</span>
                  </li>
                ))}
              </ol>
            ) : topProject ? (
              <p className={body}>{v.Their} busiest project took {percent(topProject.share)} of the tokens.</p>
            ) : null}
          </div>
        </Chapter>
      ),
    });
  }

  if (shows("models") && stats.models.length > 0) {
    const top = stats.models[0]!;
    const topEffort = stats.efforts.find((effort) => effort.effort !== "none") ?? null;
    slides.push({
      id: "models",
      label: `Top model ${top.name}`,
      theme: themes.amber,
      durationMs: 7500,
      render: () => (
        <Chapter kicker="Top model">
          <div className="wrapped-pop flex items-center gap-[3cqw]" style={{ "--delay": "100ms" } as CSSProperties}>
            {top.maker ? (
              <span className="inline-flex rounded-[3cqw] bg-white p-[2cqw]">
                <ModelMakerMark maker={top.maker} className="size-[9cqw]" />
              </span>
            ) : null}
            <span className="wrapped-mono text-[3.2cqw] uppercase tracking-[0.16em] opacity-70">#1 of {formatWrappedInteger(stats.modelCount)}</span>
          </div>
          <h2 className={`${big} wrapped-rise mt-[3cqw]`} style={{ "--delay": "200ms", fontSize: fitWords(top.name, 13.5), overflowWrap: "anywhere" } as CSSProperties}>
            {keepLastWord(top.name)}
          </h2>
          <p className={`${body} mt-[3cqw]`} {...rise(400)}>
            {percent(top.share)} of {v.their} tokens.
          </p>
          <ol className="mt-auto space-y-[3cqw] pt-[5cqw]">
            {stats.models.slice(0, 5).map((model, index) => (
              <li key={model.name} {...rise(600 + index * 120)}>
                <div className="flex items-baseline justify-between gap-[3cqw] text-[clamp(12px,3.8cqw,17px)] font-semibold">
                  <span className="flex min-w-0 items-center gap-[1.5cqw] truncate">
                    <span className="wrapped-mono opacity-60">{index + 1}</span>
                    <span className="truncate">{model.name}</span>
                  </span>
                  <span className="wrapped-mono shrink-0 opacity-80">{percent(model.share)}</span>
                </div>
                <div className="mt-[1.2cqw] h-[2.2cqw] rounded-full bg-black/10">
                  <div
                    className="wrapped-grow-x h-full rounded-full"
                    style={{ width: `${Math.max(2, (model.share / Math.max(top.share, 0.0001)) * 100)}%`, background: INK, "--delay": `${700 + index * 120}ms` } as CSSProperties}
                  />
                </div>
              </li>
            ))}
          </ol>
          {topEffort ? (
            <p className={`${small} mt-[4cqw]`} {...rise(1300)}>
              {percent(topEffort.share)} of the steps at {topEffort.label === "Default" ? "the default effort" : `${topEffort.label} effort`}.
            </p>
          ) : null}
        </Chapter>
      ),
    });
  }

  if (shows("rhythm")) {
    const weekdayNames = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
    const busiestWeekday = rhythm.weekdays.indexOf(Math.max(...rhythm.weekdays));
    // The chronotype titles the chapter; the peak hour is its detail.
    const chronotype = wrappedChronotype(rhythm.hours);
    const chronotypeCopy = chronotype ? WRAPPED_CHRONOTYPE_COPY[chronotype] : null;
    const peakTitle = chronotypeCopy?.title ?? (rhythm.peakHour === null ? "Around the clock" : `Peak hour: ${formatWrappedHour(rhythm.peakHour)}`);
    slides.push({
      id: "rhythm",
      label: [chronotypeCopy?.title, rhythm.peakHour === null ? null : `peak hour ${formatWrappedHour(rhythm.peakHour)}`].filter(Boolean).join(", ") || "Rhythm",
      theme: themes.violet,
      durationMs: 7000,
      render: () => (
        <Chapter kicker="Rhythm">
          <h2 className={`${big} wrapped-rise`} style={{ fontSize: fitWords(peakTitle, 13) }}>
            {keepLastWord(peakTitle)}
          </h2>
          {chronotypeCopy ? (
            <p className={`${body} mt-[3cqw]`} {...rise(300)}>
              {chronotypeCopy.line}
              {rhythm.peakHour === null ? "" : ` Peak\u00a0hour:\u00a0${formatWrappedHour(rhythm.peakHour).replace(" ", "\u00a0")}.`}
            </p>
          ) : null}
          <div className="my-auto py-[3cqw]">
            <HourClock hours={rhythm.hours} peak={rhythm.peakHour} fg="#ffffff" accent={C.lime} />
          </div>
          <p className={body} {...rise(900)}>
            {busiestWeekday >= 0 ? `${weekdayNames[busiestWeekday]} were the busiest days. ` : ""}
            {rhythm.nightShare >= 0.2
              ? `${percent(rhythm.nightShare)} of the steps came between 10 PM and 6 AM.`
              : rhythm.morningShare >= 0.15
                ? `${percent(rhythm.morningShare)} came before 9 AM.`
                : `${percent(rhythm.weekendShare)} came on weekends.`}
          </p>
        </Chapter>
      ),
    });
  }

  if (shows("calendar") && totals.activeDays > 0) {
    slides.push({
      id: "calendar",
      label: `${totals.activeDays} active days`,
      theme: themes.ink,
      durationMs: 7500,
      render: () => (
        <Chapter kicker={`${stats.year}, day by day`}>
          <h2 className={`${big} wrapped-rise`} style={{ color: C.lime, fontSize: "15cqw" }}>
            {formatWrappedInteger(totals.activeDays)} {totals.activeDays === 1 ? "day" : "days"}
          </h2>
          <p className={`${small} mt-[2cqw]`} {...rise(200)}>
            with agents at work{stats.firstDay ? `, starting ${formatWrappedDate(stats.firstDay)}` : ""}.
          </p>
          <div className="my-auto py-[5cqw]">
            <YearCalendar stats={stats} accent={C.lime} fg="#ffffff" />
          </div>
          <div className="grid grid-cols-2 gap-[4cqw]" {...rise(1100)}>
            {peaks.longestStreak ? (
              <div>
                <p className="wrapped-display text-[9cqw] font-[800] leading-none">{formatWrappedInteger(peaks.longestStreak.days)}</p>
                <p className={`${small} mt-[1cqw]`}>
                  {peaks.longestStreak.days === 1 ? "day" : "days in a row"}, {formatWrappedDate(peaks.longestStreak.start, { short: true })} to {formatWrappedDate(peaks.longestStreak.end, { short: true })}
                </p>
              </div>
            ) : null}
            {peaks.busiestDay ? (
              <div>
                <p className="wrapped-display text-[9cqw] font-[800] leading-none">{formatWrappedDate(peaks.busiestDay.date, { short: true })}</p>
                <p className={`${small} mt-[1cqw]`}>
                  {/* Steps are the Tokens card's measure: without it, the busiest day is named without them. */}
                  {shows("tokens") ? `the busiest day: ${formatWrappedInteger(peaks.busiestDay.steps)} steps` : "the busiest day"}
                </p>
              </div>
            ) : null}
          </div>
        </Chapter>
      ),
    });
  }

  if (shows("archetype") && stats.archetype) {
    const copy = WRAPPED_ARCHETYPE_COPY[stats.archetype];
    // Its reason line names numbers of other cards: when one of them is left out, so is the line.
    const reason = ARCHETYPE_SOURCES[stats.archetype].every(shows) ? archetypeReason(stats, stats.archetype) : null;
    slides.push({
      id: "archetype",
      label: copy.title,
      theme: themes.aurora,
      durationMs: 7000,
      render: () => (
        <Chapter kicker={context.audience === "owner" ? "Your archetype" : `${v.Their} archetype`} align="center">
          <p className="wrapped-mono wrapped-fade text-[3.6cqw] opacity-70">{context.audience === "owner" ? "You are" : `${v.Name} is`}</p>
          <h2 className={`${big} wrapped-pop mt-[2cqw]`} style={{ "--delay": "250ms", fontSize: fitWords(copy.title, 17) } as CSSProperties}>
            {keepLastWord(copy.title)}
          </h2>
          <p className={`${body} mt-[5cqw] max-w-[80cqw]`} {...rise(700)}>
            {copy.line}
          </p>
          {reason ? (
            <p className={`${small} mt-[3cqw]`} {...rise(1000)}>
              {reason}
            </p>
          ) : null}
        </Chapter>
      ),
    });
  }

  slides.push({
    id: "summary",
    label: `${stats.year} in summary`,
    theme: themes.ink,
    durationMs: null,
    render: () => <SummaryPoster stats={stats} context={context} />,
  });
  return slides;
}

/** The tool categories the story and the poster always show first, in this order. */
const PRIMARY_TOOLS = ["shell", "edits", "reads", "browser"] as const satisfies readonly WrappedToolCategory[];

/** What the work produced, in this order: sub-agents, projects, machines and branches. */
function workFacts(stats: WrappedStats): Array<[value: number, plural: string, singular: string]> {
  const { totals } = stats;
  return [
    [totals.subagents, "sub-agents", "sub-agent"],
    [totals.projects, "projects", "project"],
    [totals.machines, "machines", "machine"],
    [totals.branches, "branches", "branch"],
  ];
}

/** The poster's short labels for the tool details. */
const POSTER_TOOL_LABELS: Record<(typeof PRIMARY_TOOLS)[number], string> = { shell: "shell commands", edits: "file edits", reads: "file reads", browser: "browser actions" };

/** The poster's colour for each of the numbers it leads with, and how it writes them. */
const POSTER_FIGURE_COLORS: Readonly<Record<WrappedFigure["key"], string>> = { tokens: C.lime, messages: C.cyan, hours: C.pink, parallel: C.amber, tools: "#a78bfa", days: C.mist };
const posterValue = (figure: WrappedFigure) => (figure.key === "parallel" || figure.key === "days" ? formatWrappedInteger(figure.value) : formatWrappedCompact(figure.value));

/**
 * The last chapter: the year on one poster, and what to do with it. Its numbers, in order:
 * total tokens, messages sent, agent-hours, the most agents at once, the tool details (shell commands, file edits, file
 * reads, browser actions), then conversations, sub-agents, projects, machines and branches. A shared Wrapped's poster
 * leaves out the numbers of the cards its owner left out: the next number takes the lead (wrappedFigures).
 */
function SummaryPoster({ stats, context }: { stats: WrappedStats; context: WrappedStoryContext }) {
  const { totals } = stats;
  const hidden = new Set(context.hiddenCards ?? []);
  const archetype = stats.archetype && !hidden.has("archetype") ? WRAPPED_ARCHETYPE_COPY[stats.archetype] : null;
  const [lead, ...headline] = wrappedFigures(stats, hidden);
  const tools = hidden.has("tools") ? [] : PRIMARY_TOOLS.map((category) => [formatWrappedCompact(stats.tools[category]), POSTER_TOOL_LABELS[category]] as const);
  const work: Array<readonly [string, string]> = hidden.has("work")
    ? []
    : [
        [formatWrappedCompact(totals.conversations), totals.conversations === 1 ? "chat" : "chats"],
        ...workFacts(stats).map(([value, plural, singular]) => [formatWrappedCompact(value), value === 1 ? singular : plural] as const),
      ];
  const leadFit = lead ? fitNumber(posterValue(lead), 19, 72) : null;
  return (
    <>
      <Glows colors={[[C.violet, "40%", "-15%", "70cqw"], [C.cyan, "-35%", "60%", "70cqw"]]} />
      <FitToFrame className="flex min-h-full flex-col px-[6cqw] pb-[5cqw] pt-[17cqw]">
        <div
          className="wrapped-pop relative flex flex-1 flex-col overflow-hidden rounded-[5cqw] border border-white/12 p-[5.5cqw]"
          style={{ background: "linear-gradient(165deg, #121a3d 0%, #060a18 70%)", "--delay": "80ms" } as CSSProperties}
        >
          <div className="flex items-center gap-[2cqw]">
            <WrappedMark className="size-[6.5cqw]" />
            <span className="text-[4.2cqw] font-semibold">
              {context.wordmark.base}
              <span style={{ color: C.cyan }}>{context.wordmark.accent}</span>
            </span>
            <span className="wrapped-kicker ml-auto" style={{ color: C.lime, fontSize: "2.8cqw" }}>
              Wrapped {stats.year}
            </span>
          </div>
          <div className="mt-[4cqw] flex items-center gap-[2.5cqw]">
            <Avatar person={context.person} className="size-[8.5cqw] text-[3.6cqw]" />
            <div className="min-w-0">
              <p className="truncate text-[4.2cqw] font-semibold leading-tight">{context.person.name}</p>
              {context.person.handle ? <p className="wrapped-mono truncate text-[2.9cqw] opacity-60">@{context.person.handle}</p> : null}
            </div>
          </div>

          {lead && leadFit ? (
            <>
              <p className={`${big} mt-[5cqw]`} style={{ fontSize: leadFit.fontSize, fontStretch: `${leadFit.stretch}%`, color: C.lime }}>
                {posterValue(lead)}
              </p>
              <p className="mt-[1.5cqw] text-[3.3cqw] opacity-80">{lead.label}</p>
            </>
          ) : null}

          {headline.length > 0 ? (
            <dl className="mt-[4.5cqw] grid grid-cols-3 gap-x-[3cqw]">
              {headline.map((figure) => (
                <div key={figure.key}>
                  <dt className="sr-only">{figure.label}</dt>
                  <dd className="wrapped-display text-[7.4cqw] font-[850] leading-none" style={{ color: POSTER_FIGURE_COLORS[figure.key], fontStretch: "88%" }}>
                    {posterValue(figure)}
                  </dd>
                  <dd className="mt-[1cqw] text-[2.9cqw] leading-tight opacity-75">{figure.label}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {tools.length > 0 ? (
            <>
              <p className="wrapped-kicker mt-[5cqw] opacity-60" style={{ fontSize: "2.5cqw" }}>
                Tools
              </p>
              <dl className="mt-[2cqw] grid grid-cols-4 gap-x-[2.5cqw]">
                {tools.map(([value, label]) => (
                  <div key={label}>
                    <dd className="wrapped-display text-[5cqw] font-[800] leading-none" style={{ fontStretch: "84%" }}>
                      {value}
                    </dd>
                    <dt className="mt-[0.6cqw] text-[2.6cqw] leading-tight opacity-75">{label}</dt>
                  </div>
                ))}
              </dl>
            </>
          ) : null}

          {work.length > 0 ? (
            <>
              <p className="wrapped-kicker mt-[4.5cqw] opacity-60" style={{ fontSize: "2.5cqw" }}>
                The work
              </p>
              <dl className="mt-[2cqw] grid grid-cols-3 gap-x-[3cqw] gap-y-[2cqw]">
                {work.map(([value, label]) => (
                  <div key={label}>
                    <dd className="wrapped-display text-[5cqw] font-[800] leading-none" style={{ fontStretch: "88%" }}>
                      {value}
                    </dd>
                    <dt className="mt-[0.6cqw] truncate text-[2.7cqw] opacity-75">{label}</dt>
                  </div>
                ))}
              </dl>
            </>
          ) : null}

          {archetype ? (
            <div className="mt-auto pt-[4.5cqw]">
              <span className="wrapped-kicker inline-block rounded-full border px-[3cqw] py-[1.4cqw]" style={{ color: C.lime, borderColor: C.lime, fontSize: "2.7cqw" }}>
                {archetype.title}
              </span>
            </div>
          ) : null}
        </div>
        <div className="wrapped-rise mt-[4cqw] flex shrink-0 flex-wrap items-center justify-center gap-[2cqw]" style={{ "--delay": "450ms" } as CSSProperties} data-wrapped-interactive>
          {context.summaryActions}
        </div>
      </FitToFrame>
    </>
  );
}
