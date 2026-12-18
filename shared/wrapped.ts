/**
 * Octomerge Wrapped: a person's year with their agents, told as a story in the app, which its owner may share as a
 * public, read-only page. The shapes the server, the web app and the link preview's picture share.
 *
 * A shared Wrapped shows counts, models and tools with the owner's name, handle and picture; project names only when
 * the owner turns them on when sharing; conversation names never; no cost. It is a snapshot taken when shared (sharing
 * again updates it), at an unlisted random link, `/wrapped/<id>`, that comes back when it is shared again.
 */
import { z } from "zod";
import { modelMakerSchema } from "./model-maker";

/** The owner's page: their own Wrapped (`?year=` for another year). */
export const WRAPPED_PATH = "/wrapped";
/** A share's ID: ten letters and digits, never only digits, so it never reads as a year. */
export const WRAPPED_SHARE_ID_PATTERN = /^(?=[0-9A-Za-z]*[A-Za-z])[0-9A-Za-z]{10}$/;
/** The earliest year a Wrapped can be asked for; the years offered are those with recorded work. */
export const WRAPPED_FIRST_YEAR = 2024;

/** A shared Wrapped's page, which anyone with the link reads. */
export function wrappedSharePath(shareId: string): string {
  return `${WRAPPED_PATH}/${encodeURIComponent(shareId)}`;
}

/** A shared Wrapped's picture (a JPEG): the link preview's (`og`, 1200 x 630) or a phone story's (`story`, 1080 x
 * 1920). `version` names the snapshot, so that sharing again names a new picture; `download` asks to save it. */
export function wrappedCardPath(shareId: string, version: string, options: { format?: "og" | "story"; download?: boolean } = {}): string {
  const query = new URLSearchParams({ v: version });
  if (options.format === "story") query.set("format", "story");
  if (options.download) query.set("download", "1");
  return `/api/public/wrapped/${encodeURIComponent(shareId)}/card.jpg?${query}`;
}

/** Whether a path is a shared Wrapped's page (`/wrapped/<id>`): the web app shows it to anyone, signed in or not. */
export function isWrappedSharePagePath(pathname: string): boolean {
  const match = /^\/wrapped\/([^/]+)\/?$/.exec(pathname);
  return Boolean(match && WRAPPED_SHARE_ID_PATTERN.test(match[1]!));
}

/** Whether a path is one of Wrapped's pages, the owner's or a shared one (a mistyped link's too, which says it isn't
 * shared): they fill the window, without the app's chrome. */
export function isWrappedPagePath(pathname: string): boolean {
  return /^\/wrapped(?:\/[^/]+)?\/?$/.test(pathname);
}

/** The year a person most likely means by "my Wrapped", given today's local date (`month` 1 to 12): the year before
 * in January, when the new one has barely started and last year's is the one to look back on, else this year. Only
 * years with recorded work are offered. */
export function defaultWrappedYear(years: readonly number[], today: { year: number; month: number }): number | null {
  if (years.length === 0) return null;
  if (today.month === 1 && years.includes(today.year - 1)) return today.year - 1;
  return years.includes(today.year) ? today.year : Math.max(...years);
}

// ---------------------------------------------------------------------------------------------------------------------
// Tool categories
// ---------------------------------------------------------------------------------------------------------------------

export const WRAPPED_TOOL_CATEGORIES = ["shell", "edits", "reads", "browser", "web", "subagents", "questions", "plans", "mcp", "waits"] as const;
export type WrappedToolCategory = (typeof WRAPPED_TOOL_CATEGORIES)[number];

const TOOL_CATEGORY_BY_NAME: Readonly<Record<string, WrappedToolCategory>> = {
  shell: "shell",
  shell_start: "shell",
  edit: "edits",
  write: "edits",
  edit_file: "edits",
  create_file: "edits",
  apply_patch: "edits",
  str_replace_based_edit_file: "edits",
  read: "reads",
  grep: "reads",
  find: "reads",
  ls: "reads",
  read_file: "reads",
  cli_read_file: "reads",
  view_image: "reads",
  call_browser_tool: "browser",
  web_search: "web",
  web_fetch: "web",
  web_read: "web",
  web_research: "web",
  cli_search_web: "web",
  start_subagent: "subagents",
  ask_user_questions: "questions",
  request_env_variables: "questions",
  show_plan: "plans",
  update_task_status: "plans",
  cli_update_steps: "plans",
  call_mcp: "mcp",
  lookup_mcp: "mcp",
  cli_call_mcp_tool: "mcp",
  wait: "waits",
};

/** The category a tool call counts toward in Wrapped, by the tool's name; null for the rest (they count only in the total). */
export function wrappedToolCategory(toolName: string): WrappedToolCategory | null {
  const known = TOOL_CATEGORY_BY_NAME[toolName];
  if (known) return known;
  if (toolName.startsWith("browser_")) return "browser";
  if (toolName.startsWith("mcp__")) return "mcp";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Archetypes
// ---------------------------------------------------------------------------------------------------------------------

export const WRAPPED_ARCHETYPES = [
  "conductor",
  "night-owl",
  "early-bird",
  "marathoner",
  "weekend-warrior",
  "shell-whisperer",
  "browser-pilot",
  "deep-thinker",
  "explorer",
  "builder",
] as const;
export type WrappedArchetype = (typeof WRAPPED_ARCHETYPES)[number];

/** How each archetype reads: its title and the line under it. */
export const WRAPPED_ARCHETYPE_COPY: Readonly<Record<WrappedArchetype, { title: string; line: string }>> = {
  conductor: { title: "The Conductor", line: "You don't run an agent. You run an orchestra." },
  "night-owl": { title: "The Night Owl", line: "Your agents do their best work after dark." },
  "early-bird": { title: "The Early Bird", line: "Merged before the coffee was ready." },
  marathoner: { title: "The Marathoner", line: "Day after day after day. The streak is the point." },
  "weekend-warrior": { title: "The Weekend Warrior", line: "Saturdays are for shipping." },
  "shell-whisperer": { title: "The Shell Whisperer", line: "Your agents live in the terminal, and so do you." },
  "browser-pilot": { title: "The Browser Pilot", line: "Clicking, typing, checking: your agents drive the web." },
  "deep-thinker": { title: "The Deep Thinker", line: "Maximum effort. Every single time." },
  explorer: { title: "The Explorer", line: "New models, new projects, new ideas." },
  builder: { title: "The Builder", line: "Steady hands, shipped work." },
};

// ---------------------------------------------------------------------------------------------------------------------
// Chronotypes: when in the day the agents work (the Rhythm chapter's title)
// ---------------------------------------------------------------------------------------------------------------------

export const WRAPPED_CHRONOTYPES = ["night-owl", "early-bird", "morning-sprinter", "afternoon-architect", "twilight-shipper", "always-on"] as const;
export type WrappedChronotype = (typeof WRAPPED_CHRONOTYPES)[number];

/** How each chronotype reads: its title and the line under it. */
export const WRAPPED_CHRONOTYPE_COPY: Readonly<Record<WrappedChronotype, { title: string; line: string }>> = {
  "night-owl": { title: "Night Owl", line: "Lights out, agents on." },
  "early-bird": { title: "Early Bird", line: "Agents at work before breakfast." },
  "morning-sprinter": { title: "Morning Sprinter", line: "Fast out of the gate, every morning." },
  "afternoon-architect": { title: "Afternoon Architect", line: "Afternoons are for building." },
  "twilight-shipper": { title: "Twilight Shipper", line: "The day's work ships at dusk." },
  "always-on": { title: "Always-On Builder", line: "Some agent is always awake." },
};

/**
 * The chronotype of a day of steps (`rhythm.hours`, by local hour): steps spread over 21 hours or more with no part of
 * the day ahead (always on); else nights (22:00 to 05:00) or early mornings (05:00 to 09:00) when they hold a large
 * share or the peak hour; else evenings (18:00 to 22:00) when they lead the afternoon; else the morning (09:00 to
 * 13:00) or the afternoon (13:00 to 18:00), whichever holds more. Null without steps.
 */
export function wrappedChronotype(hours: readonly number[]): WrappedChronotype | null {
  const total = hours.reduce((sum, steps) => sum + steps, 0);
  if (total <= 0) return null;
  const share = (from: number, to: number) => {
    let steps = 0;
    for (let hour = from; hour !== to; hour = (hour + 1) % 24) steps += hours[hour] ?? 0;
    return steps / total;
  };
  const night = share(22, 5);
  const early = share(5, 9);
  const morning = share(9, 13);
  const afternoon = share(13, 18);
  const evening = share(18, 22);
  const peak = hours.indexOf(Math.max(...hours));
  const activeHours = hours.filter((steps) => steps > 0).length;
  if (activeHours >= 21 && Math.max(night, early, morning, afternoon, evening) < 0.34) return "always-on";
  if (night >= 0.28 || peak >= 22 || peak <= 3) return "night-owl";
  if (early >= 0.24 || (peak >= 5 && peak <= 8)) return "early-bird";
  if (evening >= 0.28 && evening >= afternoon) return "twilight-shipper";
  return morning >= afternoon ? "morning-sprinter" : "afternoon-architect";
}

// ---------------------------------------------------------------------------------------------------------------------
// The stats
// ---------------------------------------------------------------------------------------------------------------------

const count = z.number().int().nonnegative();
const share = z.number().min(0).max(1);
/** A local calendar date, `YYYY-MM-DD`. */
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const wrappedModelSchema = z.object({
  name: z.string(),
  maker: modelMakerSchema.nullable(),
  steps: count,
  tokens: count,
  outputTokens: count,
  /** Its share of the year's tokens. */
  share,
});
export type WrappedModel = z.infer<typeof wrappedModelSchema>;

export const wrappedProjectSchema = z.object({
  /** A project of the owner's (its name only when shown), the account workspace, or a project deleted since. */
  kind: z.enum(["project", "workspace", "deleted"]),
  /** The project's name: null when the owner keeps project names private, and for the workspace and deleted ones. */
  name: z.string().nullable(),
  steps: count,
  tokens: count,
  /** Its share of the year's tokens. */
  share,
});
export type WrappedProject = z.infer<typeof wrappedProjectSchema>;

export const wrappedStatsSchema = z.object({
  version: z.literal(1),
  year: z.number().int(),
  /** The IANA time zone its days and hours are read in: the owner's, when it was made. Empty in a shared Wrapped,
   * whose readers learn the owner's local days and hours but not where they are. */
  timeZone: z.string(),
  generatedAt: z.string(),
  /** The last local date it counts: today for the year in progress, else December 31. */
  through: localDate,
  /** The first local date of the year with agent work, if any. */
  firstDay: localDate.nullable(),
  totals: z.object({
    /** Model steps: each request an agent's model answered. */
    steps: count,
    /** Every token the models processed, input (prompt cache reads and writes included) and output, as /usage counts
     * them: Wrapped's headline measure. */
    tokens: count,
    inputTokens: count,
    outputTokens: count,
    cacheReadTokens: count,
    /** Conversations started this year (sub-agents apart), and the sub-agents agents started. */
    conversations: count,
    subagents: count,
    /** Branches and projects with work this year, and the machines (workers) conversations ran on. */
    branches: count,
    projects: count,
    machines: count,
    /** Messages: the owner's own, the agents' replies, and agents' messages to each other (reports, directions). */
    messagesWritten: count,
    agentReplies: count,
    agentMessages: count,
    /** Every tool call the agents made. */
    toolCalls: count,
    /** Hours agents worked, summed over conversations, and hours with at least one agent at work (quarter-hour steps). */
    agentHours: z.number().nonnegative(),
    activeHours: z.number().nonnegative(),
    activeDays: count,
  }),
  rhythm: z.object({
    /** Steps per local hour of day (0 = midnight). */
    hours: z.array(count).length(24),
    /** Steps per weekday, Monday first. */
    weekdays: z.array(count).length(7),
    /** Steps per month. */
    months: z.array(count).length(12),
    /** Steps per local date of the year, January 1 first, through `through`. */
    days: z.array(count).max(366),
    peakHour: z.number().int().min(0).max(23).nullable(),
    /** Shares of steps taken between 22:00 and 06:00, between 05:00 and 09:00, and on Saturdays and Sundays. */
    nightShare: share,
    morningShare: share,
    weekendShare: share,
  }),
  peaks: z.object({
    busiestDay: z.object({ date: localDate, steps: count }).nullable(),
    longestStreak: z.object({ days: count, start: localDate, end: localDate }).nullable(),
    /** The most agents at work in one quarter hour, and when (local, `YYYY-MM-DDTHH:MM`). */
    parallel: z.object({ agents: count, at: z.string() }).nullable(),
    /** The most hours one conversation's agent worked, and the most sub-agents one conversation started. */
    longestConversationHours: z.number().nonnegative().nullable(),
    mostSubagents: count.nullable(),
    /** The longest one agent worked without a break: within one run (from a message until it ended its turn or
     * waited), until it took no step for 15 minutes. Its minutes, model steps, and the local date it started. */
    longestRun: z.object({ minutes: count, steps: count, date: localDate }).nullable(),
  }),
  /** The most used models, most tokens first, and how many models were used in all. */
  models: z.array(wrappedModelSchema).max(8),
  modelCount: count,
  efforts: z.array(z.object({ effort: z.string(), label: z.string(), steps: count, share })).max(12),
  /** Tool calls by category (`wrappedToolCategory`). */
  tools: z.object({
    shell: count,
    edits: count,
    reads: count,
    browser: count,
    web: count,
    subagents: count,
    questions: count,
    plans: count,
    mcp: count,
    waits: count,
  }),
  /** The projects with the most tokens. */
  projects: z.array(wrappedProjectSchema).max(5),
  /** Null only in a shared snapshot whose owner left the archetype card out. */
  archetype: z.enum(WRAPPED_ARCHETYPES).nullable(),
});
export type WrappedStats = z.infer<typeof wrappedStatsSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// The cards a share may leave out
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The story's cards (its chapters) that the owner chooses for a shared Wrapped,
 * in the story's order: all of them to start with. The opening card and the summary always show. A card left out
 * leaves the shared story, the summary, both pictures and the link preview, and its numbers leave the snapshot
 * (`withoutCards`), so they aren't in the shared data at all.
 */
export const WRAPPED_CARDS = ["tokens", "messages", "hours", "parallel", "tools", "work", "models", "rhythm", "calendar", "archetype"] as const;
export type WrappedCard = (typeof WRAPPED_CARDS)[number];
export const wrappedCardSchema = z.enum(WRAPPED_CARDS);

export function isWrappedCard(value: string): value is WrappedCard {
  return (WRAPPED_CARDS as readonly string[]).includes(value);
}

/** How the share dialog names each card, and what it holds. */
export const WRAPPED_CARD_COPY: Readonly<Record<WrappedCard, { title: string; holds: string }>> = {
  tokens: { title: "Tokens", holds: "Total tokens, read and written, and model steps" },
  messages: { title: "Messages", holds: "Messages sent and the agents' answers" },
  hours: { title: "Agent-hours", holds: "Hours of agent work and the longest run" },
  parallel: { title: "Most at once", holds: "The most agents at work at the same time" },
  tools: { title: "Tool calls", holds: "Shell commands, file edits and reads, browser actions" },
  work: { title: "The work", holds: "Conversations, sub-agents, projects, machines and branches" },
  models: { title: "Top models", holds: "The models used most, and their efforts" },
  rhythm: { title: "Rhythm", holds: "Time of day, peak hour and busiest weekday" },
  calendar: { title: "Day by day", holds: "Active days, the longest streak and the busiest day" },
  archetype: { title: "Archetype", holds: "The archetype the year reads as" },
};

const zeros = (length: number) => new Array<number>(length).fill(0);

/** Values as their shape only: each against the largest, on a scale of 1,000 (a value above zero stays above zero). */
function relative(values: readonly number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((value) => (value > 0 && max > 0 ? Math.max(1, Math.round((value / max) * 1000)) : 0));
}

/**
 * A Wrapped without the numbers of the `hidden` cards: what a share stores when its owner leaves cards out. Each such
 * card's numbers become zero, empty or null, so that they aren't in the shared data at all; what reads a snapshot
 * shows none of them (`hiddenCards`), so the zeros are never shown either. A number no card left shows can't be
 * worked out from the rest either: without the Tokens card, no count of tokens or steps is left anywhere (a model's or
 * a project's tokens divided by its share would give the total back, and the steps by day or hour add up to it).
 */
export function withoutCards(stats: WrappedStats, hidden: Iterable<WrappedCard>): WrappedStats {
  const off = new Set(hidden);
  if (off.size === 0) return stats;
  const totals = { ...stats.totals };
  const rhythm = { ...stats.rhythm };
  const peaks = { ...stats.peaks };
  const rest: Pick<WrappedStats, "firstDay" | "models" | "modelCount" | "efforts" | "tools" | "projects" | "archetype"> = {
    firstDay: stats.firstDay,
    models: stats.models,
    modelCount: stats.modelCount,
    efforts: stats.efforts,
    tools: stats.tools,
    projects: stats.projects,
    archetype: stats.archetype,
  };
  if (off.has("tokens")) {
    Object.assign(totals, { steps: 0, tokens: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 });
    // Tokens and steps are the Tokens card's measures: the other cards keep their shares and shapes only.
    rest.models = rest.models.map((model) => ({ ...model, steps: 0, tokens: 0, outputTokens: 0 }));
    rest.projects = rest.projects.map((project) => ({ ...project, steps: 0, tokens: 0 }));
    rest.efforts = rest.efforts.map((effort) => ({ ...effort, steps: 0 }));
    Object.assign(rhythm, { hours: relative(rhythm.hours), weekdays: relative(rhythm.weekdays), months: relative(rhythm.months), days: relative(rhythm.days) });
    if (peaks.busiestDay) peaks.busiestDay = { ...peaks.busiestDay, steps: 0 };
  }
  if (off.has("messages")) Object.assign(totals, { messagesWritten: 0, agentReplies: 0, agentMessages: 0 });
  if (off.has("hours")) {
    Object.assign(totals, { agentHours: 0, activeHours: 0 });
    Object.assign(peaks, { longestRun: null, longestConversationHours: null });
  }
  if (off.has("parallel")) Object.assign(peaks, { parallel: null, mostSubagents: null });
  if (off.has("tools")) {
    totals.toolCalls = 0;
    rest.tools = Object.fromEntries(WRAPPED_TOOL_CATEGORIES.map((category) => [category, 0])) as WrappedStats["tools"];
  }
  if (off.has("work")) {
    Object.assign(totals, { conversations: 0, subagents: 0, branches: 0, projects: 0, machines: 0 });
    rest.projects = [];
    // Calls that started a sub-agent are The work's sub-agents too (the tool calls card never shows them).
    rest.tools = { ...rest.tools, subagents: 0 };
  }
  if (off.has("models")) Object.assign(rest, { models: [], modelCount: 0, efforts: [] });
  if (off.has("rhythm")) Object.assign(rhythm, { hours: zeros(24), weekdays: zeros(7), peakHour: null, nightShare: 0, morningShare: 0, weekendShare: 0 });
  if (off.has("calendar")) {
    Object.assign(rhythm, { days: [], months: zeros(12) });
    totals.activeDays = 0;
    Object.assign(peaks, { busiestDay: null, longestStreak: null });
    rest.firstDay = null;
  }
  if (off.has("archetype")) rest.archetype = null;
  return { ...stats, ...rest, totals, rhythm, peaks };
}

/** One of the numbers a Wrapped's summary, pictures and link preview lead with, and the card it belongs to. */
export type WrappedFigure = { key: "tokens" | "messages" | "hours" | "parallel" | "tools" | "days"; card: WrappedCard; value: number; label: string };

/**
 * The numbers a Wrapped leads with, in this order: total tokens, messages sent, agent-hours and the
 * most agents at once; a card left out gives its place to the next, then to tool calls and active days. At most four.
 */
export function wrappedFigures(stats: WrappedStats, hidden: Iterable<WrappedCard> = []): WrappedFigure[] {
  const off = new Set(hidden);
  const { totals, peaks } = stats;
  const worked = totals.steps > 0 || totals.agentHours > 0 || totals.toolCalls > 0 || totals.activeDays > 0;
  const figures: WrappedFigure[] = [
    { key: "tokens", card: "tokens", value: totals.tokens, label: "tokens, prompt cache included" },
    { key: "messages", card: "messages", value: totals.messagesWritten, label: "messages sent" },
    { key: "hours", card: "hours", value: Math.round(totals.agentHours), label: "agent-hours" },
    { key: "parallel", card: "parallel", value: peaks.parallel?.agents ?? (worked ? 1 : 0), label: "agents at once" },
    { key: "tools", card: "tools", value: totals.toolCalls, label: "tool calls" },
    { key: "days", card: "calendar", value: totals.activeDays, label: "active days" },
  ];
  return figures.filter((figure) => !off.has(figure.card)).slice(0, 4);
}

/** Whose Wrapped it is, as a published chat names its owner: name, handle and picture. */
export const wrappedPersonSchema = z.object({ name: z.string(), handle: z.string(), avatarUrl: z.string().nullable() });
export type WrappedPerson = z.infer<typeof wrappedPersonSchema>;

/** The owner's share of one year's Wrapped: its link stays the same when it is shared again after unsharing. The
 * cards it leaves out (`hiddenCards`) and `showProjects` stay the owner's choice for the next share. */
export const wrappedShareSchema = z.object({
  id: z.string(),
  year: z.number().int(),
  path: z.string(),
  url: z.string(),
  published: z.boolean(),
  publishedAt: z.string().nullable(),
  showProjects: z.boolean(),
  hiddenCards: z.array(wrappedCardSchema),
});
export type WrappedShare = z.infer<typeof wrappedShareSchema>;

export const wrappedQuerySchema = z.object({
  year: z.coerce.number().int().min(WRAPPED_FIRST_YEAR).max(9999).optional(),
  tz: z.string().max(100).optional(),
});

/** The owner's Wrapped: the year's stats as of now, the years with recorded work, and its share. `complete` is false
 * while older conversations' usage is still being counted (the usage backfill), so the numbers may still grow. */
export const wrappedResponseSchema = z.object({
  year: z.number().int(),
  years: z.array(z.number().int()),
  stats: wrappedStatsSchema,
  complete: z.boolean(),
  person: wrappedPersonSchema,
  share: wrappedShareSchema.nullable(),
});
export type WrappedResponse = z.infer<typeof wrappedResponseSchema>;

export const publishWrappedBodySchema = z.object({
  year: z.number().int().min(WRAPPED_FIRST_YEAR).max(9999),
  tz: z.string().max(100).optional(),
  showProjects: z.boolean(),
  /** The cards the shared story leaves out (WRAPPED_CARDS); their numbers aren't in the snapshot. */
  hiddenCards: z.array(wrappedCardSchema).max(WRAPPED_CARDS.length),
});

/** A shared Wrapped, for anyone with its link: its snapshot, whose it is, and when it was shared. */
export const publicWrappedResponseSchema = z.object({
  share: z.object({ id: z.string(), year: z.number().int(), publishedAt: z.string(), showProjects: z.boolean(), hiddenCards: z.array(wrappedCardSchema) }),
  person: wrappedPersonSchema,
  stats: wrappedStatsSchema,
  /** The link preview's picture of this snapshot (`wrappedCardPath`), also for downloading. */
  cardPath: z.string(),
});
export type PublicWrappedResponse = z.infer<typeof publicWrappedResponseSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Numbers, as the story and the picture write them
// ---------------------------------------------------------------------------------------------------------------------

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** 591819 → "591,819". */
export function formatWrappedInteger(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

/** 233318147602 → "233.3B", 5320 → "5,320", 455777754 → "455.8M", 288001 → "288K". */
export function formatWrappedCompact(value: number): string {
  const abs = Math.abs(value);
  const scaled = (divisor: number, suffix: string) => `${(value / divisor).toFixed(1).replace(/\.0$/, "")}${suffix}`;
  if (abs >= 1e12) return scaled(1e12, "T");
  if (abs >= 1e9) return scaled(1e9, "B");
  if (abs >= 1e6) return scaled(1e6, "M");
  if (abs >= 100_000) return scaled(1e3, "K");
  return formatWrappedInteger(value);
}

/** "2026-11-24" → "November 24". */
export function formatWrappedDate(date: string, options: { short?: boolean } = {}): string {
  const [, month, day] = date.split("-").map(Number) as [number, number, number];
  const name = MONTH_NAMES[month - 1] ?? "";
  return `${options.short ? name.slice(0, 3) : name} ${day}`;
}

/** 14 → "2 PM", 0 → "midnight", 12 → "noon". */
export function formatWrappedHour(hour: number): string {
  if (hour === 0) return "midnight";
  if (hour === 12) return "noon";
  return hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
}

/** 203 → "3h 23m", 47 → "47m", 240 → "4h". */
export function formatWrappedDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function wrappedMonthName(month: number): string {
  return MONTH_NAMES[month] ?? "";
}
