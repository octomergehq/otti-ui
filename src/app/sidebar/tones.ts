/**
 * The list's tones, on the product's tokens and Tailwind's palette. Text reaches 4.5:1 and icons 3:1 on the list, on a
 * hovered row (`bg-muted`) and on the selected row (cyan at 8%), in both themes. Small coloured text takes the darker
 * shade of its colour in the light theme, as the landing page does. A tone that only reaches 4.5:1 on the list (`t3`)
 * gives way to `t2` where its row is hovered or selected.
 *
 * Colours follow the landing page's roles: cyan is live work and nothing else, violet a question to the user and a
 * merge, emerald done, amber what asks for attention, grey people and whatever is someone else's.
 */
export const TONE = {
  /** Names; a project; a selected or flagged session. */
  t1: "text-foreground",
  /** A shade lighter: done, stopped and idle sessions' names, sub-agents, branch headings. */
  t2: "text-slate-600 dark:text-slate-300",
  /** The lightest text: quiet rows, captions, a teammate's session's name. */
  t3: "text-muted-foreground",
  /** Grey icons: idle and stopped sessions, everything of a teammate's, the chevrons. */
  dim: "text-muted-foreground/85",
  live: "text-cyan-600 dark:text-cyan-400",
  liveText: "text-cyan-700 dark:text-cyan-400",
  ask: "text-violet-600 dark:text-violet-400",
  ok: "text-emerald-600 dark:text-emerald-400",
  okText: "text-emerald-700 dark:text-emerald-400",
  warn: "text-amber-700 dark:text-amber-400",
  bad: "text-red-600 dark:text-red-400",
  badText: "text-red-700 dark:text-red-400",
} as const;

/** The selected row: the open session's, or the open project page's. */
export const SELECTED_ROW = "bg-cyan-600/[0.08] ring-1 ring-inset ring-cyan-600/30 dark:bg-cyan-400/[0.08] dark:ring-cyan-400/30";
/** Chats chosen together (list-selection.tsx), and what stands over the list for them. */
export const CHOSEN_FILL = "bg-cyan-600/[0.15] dark:bg-cyan-400/[0.18]";
/** The row of one: filled, without the ring that says which is open. */
export const CHOSEN_ROW = `${CHOSEN_FILL} hover:bg-cyan-600/[0.2] data-[menu=open]:bg-cyan-600/[0.2] dark:hover:bg-cyan-400/[0.24] dark:data-[menu=open]:bg-cyan-400/[0.24]`;
/** A pointed-at row, and the row whose menu is open. */
export const HOVERED_ROW = "hover:bg-muted data-[menu=open]:bg-muted";
/** `t3` text in a row: `t2` while the row is hovered or selected, where `t3` would fall under 4.5:1. */
export const QUIET_TEXT = "text-muted-foreground group-hover/row:text-slate-600 dark:group-hover/row:text-slate-300 group-data-[selected=true]/row:text-slate-600 dark:group-data-[selected=true]/row:text-slate-300 group-data-[menu=open]/row:text-slate-600 dark:group-data-[menu=open]/row:text-slate-300";
