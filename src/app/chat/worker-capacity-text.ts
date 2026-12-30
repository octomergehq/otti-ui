/**
 * What a worker runs at once and the load of its host, and how many
 * agents this r5d server runs, as the worker menu and Settings → Workers word
 * them. Pure formatting: nothing here reads from the server, and every input
 * may be missing, since older servers and workers report none.
 */
import type { AgentCapacityView, WorkerCapacityView, WorkerLoadView } from "../../../contract";
import { FREE_PLAN } from "../../../shared/billing-plans";
import { formatAge } from "../../../shared/external-freshness";
import { startsLeftOnFree } from "../../../shared/free-places";
import { PRODUCT_NAME } from "@/app/product-name";

/** Older releases of r5d-worker, from before command slots were chosen per worker, run this many, whatever the owner chooses. */
export const LEGACY_COMMAND_SLOTS = 8;
/** Memory or disk at least this full (percent used) is shown as a warning. */
const HIGH_USE_PERCENT = 90;

/** The slots a picker shows: agent commands where a conversation picks
 * its worker, terminals on the Shell page. */
export type SlotKind = "commands" | "terminals";
export type SlotUsage = { used: number; total: number };
type Space = { totalBytes: number; availableBytes: number };
/** One part of a capacity line, such as "CPU 13%"; `warn` when it is used up or nearly so. */
export type CapacitySegment = { key: string; text: string; warn: boolean };
/** What a worker last reported, as `PromptWorker` carries it. */
export type CapacityReport = { capacity?: WorkerCapacityView | null; load?: WorkerLoadView | null; reportAge?: string | null };

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** "5.9Gi": a size in binary units. */
export function formatBytes(value: number): string {
  const units = ["B", "Ki", "Mi", "Gi", "Ti", "Pi"];
  let amount = value;
  let unitIndex = 0;
  while (Math.abs(amount) >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex++;
  }
  const formatted = amount >= 100 || Number.isInteger(amount) ? amount.toFixed(0) : amount.toFixed(1);
  return `${formatted}${units[unitIndex]}`;
}

export function freeSlots(usage: SlotUsage): number {
  return Math.max(0, usage.total - usage.used);
}

/** "12 of 16 command slots free", "All 16 command slots in use" or "3 of 8 terminals free". */
export function freeSlotsText(kind: SlotKind, usage: SlotUsage): string {
  const [one, many] = kind === "commands" ? ["command slot", "command slots"] : ["terminal", "terminals"];
  const free = freeSlots(usage);
  if (free > 0) return `${free} of ${usage.total} ${plural(usage.total, one, many)} free`;
  if (usage.total > 1) return `All ${usage.total} ${many} in use`;
  return usage.total === 1 ? `Its only ${one} is in use` : `No ${many}`;
}

/** "3 agents running": the signed-in account's agents on one worker. */
export function agentsSegment(running: number): CapacitySegment {
  return { key: "agents", text: `${running} ${plural(running, "agent", "agents")} running`, warn: false };
}

/** The signed-in account's running agents on the worker `label`; 0 without a report. */
export function runningAgentsOn(view: AgentCapacityView | null | undefined, label: string): number {
  return view?.mineByWorker.find((entry) => entry.workerLabel === label)?.running ?? 0;
}

/** The share of a memory or disk total in use, in whole percent; null without a total. */
export function usedPercent(space: Space | null | undefined): number | null {
  if (!space || !(space.totalBytes > 0)) return null;
  return Math.round(((space.totalBytes - Math.min(space.availableBytes, space.totalBytes)) / space.totalBytes) * 100);
}

/** The 1-minute load average per CPU, in whole percent: above 100 while work waits for a CPU. */
export function cpuPercent(cpu: WorkerLoadView["cpu"] | undefined): number | null {
  return cpu && cpu.cores > 0 ? Math.round((cpu.load1 / cpu.cores) * 100) : null;
}

/** "13% · 0.52, 0.61, 0.70 (1, 5, 15 min) on 4 CPUs". */
export function cpuLoadText(cpu: NonNullable<WorkerLoadView["cpu"]>): string {
  const loads = [cpu.load1, cpu.load5, cpu.load15].map((value) => value.toFixed(2)).join(", ");
  return `${cpuPercent(cpu)}% · ${loads} (1, 5, 15 min) on ${cpu.cores} ${plural(cpu.cores, "CPU", "CPUs")}`;
}

/** "22% · load 1.76 on 8 CPUs": the worker menu's tooltip, the last minute only. */
export function cpuShortText(cpu: NonNullable<WorkerLoadView["cpu"]>): string {
  return `${cpuPercent(cpu)}% · load ${cpu.load1.toFixed(2)} on ${cpu.cores} ${plural(cpu.cores, "CPU", "CPUs")}`;
}

/** "5.9Gi of 16Gi used (37%)". */
export function usedSpaceText(space: Space): string {
  return `${formatBytes(Math.max(0, space.totalBytes - space.availableBytes))} of ${formatBytes(space.totalBytes)} used (${usedPercent(space) ?? 0}%)`;
}

/** "47Gi of 100Gi used (47%) · 53Gi free". */
export function diskText(disk: Space): string {
  return `${usedSpaceText(disk)} · ${formatBytes(disk.availableBytes)} free`;
}

/** "CPU 13%", "Memory 37%" and "Disk 47%", as far as the host reported them. */
export function loadSegments(load: WorkerLoadView | null | undefined): CapacitySegment[] {
  if (!load) return [];
  const cpu = cpuPercent(load.cpu);
  const memory = usedPercent(load.memory);
  const disk = usedPercent(load.disk);
  const segments: CapacitySegment[] = [];
  if (cpu !== null) segments.push({ key: "cpu", text: `CPU ${cpu}%`, warn: cpu >= 100 });
  if (memory !== null) segments.push({ key: "memory", text: `Memory ${memory}%`, warn: memory >= HIGH_USE_PERCENT });
  if (disk !== null) segments.push({ key: "disk", text: `Disk ${disk}%`, warn: disk >= HIGH_USE_PERCENT });
  return segments;
}

/** When the worker last reported its slots or load: the newer of the two, or null. */
export function reportTime(capacity: WorkerCapacityView | null | undefined, load: WorkerLoadView | null | undefined): number | null {
  const times = [capacity?.reportedAt, load?.sampledAt].map((value) => (value ? Date.parse(value) : Number.NaN)).filter(Number.isFinite);
  return times.length ? Math.max(...times) : null;
}

/** How old that report is at `now` (the estimated server clock), such as "20 s ago". */
export function reportAge(capacity: WorkerCapacityView | null | undefined, load: WorkerLoadView | null | undefined, now: number): string | null {
  const time = reportTime(capacity, load);
  return time === null ? null : formatAge(now - time);
}

/** Command slots the worker asks of a keeper that cannot apply them yet. */
export function pendingCommandSlotsText(pending: number): string {
  return `${pending} command ${plural(pending, "slot applies", "slots apply")} once the worker restarts while no command runs: its keeper was started by an earlier release and keeps its slots while it runs commands.`;
}

/**
 * One stat of a worker in the worker menu:
 * the account's agents running on it, its slots of a kind in use, and the CPU,
 * memory and disk of its host, which the menu draws as meters. `label` and
 * `text` are its exact numbers in words, for the hover tooltip (which doubles
 * as the icons' legend) and for screen readers, so the meters never carry a
 * value alone. `warn`: used up or nearly so (every slot in use, CPU at 100 %
 * or more, memory or disk at 90 % or more).
 */
export type WorkerStat =
  | { key: "agents"; label: string; text: string; warn: false; count: number }
  | { key: "slots"; label: string; text: string; warn: boolean; used: number; total: number }
  | { key: "cpu" | "memory" | "disk"; label: string; text: string; warn: boolean; percent: number };

/**
 * A worker's stats as the worker menu shows them, as far as they are known:
 * `agents`, the account's agents running on it, is shown also when it
 * is 0, and left out only while unknown (null); slots and load only once the
 * worker reported them.
 */
export function workerStats(worker: CapacityReport, kind: SlotKind, agents: number | null): WorkerStat[] {
  const stats: WorkerStat[] = [];
  if (agents !== null) stats.push({ key: "agents", label: "Your agents", text: `${agents} running here`, warn: false, count: agents });
  const slots = worker.capacity?.[kind];
  if (slots)
    stats.push({ key: "slots", label: kind === "commands" ? "Command slots" : "Terminals", text: `${slots.used} of ${slots.total} in use`, warn: freeSlots(slots) === 0, used: slots.used, total: slots.total });
  const load = worker.load;
  const cpu = cpuPercent(load?.cpu);
  if (load?.cpu && cpu !== null) stats.push({ key: "cpu", label: "CPU", text: cpuShortText(load.cpu), warn: cpu >= 100, percent: cpu });
  const memory = usedPercent(load?.memory);
  if (load?.memory && memory !== null) stats.push({ key: "memory", label: "Memory", text: usedSpaceText(load.memory), warn: memory >= HIGH_USE_PERCENT, percent: memory });
  const disk = usedPercent(load?.disk);
  if (load?.disk && disk !== null) stats.push({ key: "disk", label: "Disk", text: diskText(load.disk), warn: disk >= HIGH_USE_PERCENT, percent: disk });
  return stats;
}

/** The stats in one sentence for screen readers: "Your agents: 1 running here. Command slots: 0 of 16 in use. CPU: …". */
export function workerStatsText(stats: readonly WorkerStat[]): string {
  return stats.map((stat) => `${stat.label}: ${stat.text}.`).join(" ");
}

/** What the tooltip adds under a worker's stats, when it matters: what a
 * command or shell started now meets with every slot in use, and command
 * slots that apply only after a restart. */
export function workerStatNotes({ capacity }: CapacityReport, kind: SlotKind): string[] {
  const notes: string[] = [];
  const slots = capacity?.[kind];
  if (slots && freeSlots(slots) === 0)
    notes.push(
      kind === "commands"
        ? "Every command slot is in use: they are shared by every chat on this worker, and a command started now is refused until one ends."
        : "Every terminal is in use, the Shell page's and the command line's: a new one is refused until one ends.",
    );
  if (kind === "commands" && capacity?.pendingCommandSlots) notes.push(pendingCommandSlotsText(capacity.pendingCommandSlots));
  return notes;
}

/** Settings → Workers' line under a worker: "Commands 4/16 · Terminals 1/8 · CPU 13% · Memory 37% · Disk 47%". */
export function workerUsageSegments(capacity: WorkerCapacityView | null | undefined, load: WorkerLoadView | null | undefined): CapacitySegment[] {
  const slots: CapacitySegment[] = [];
  for (const [kind, name] of [["commands", "Commands"], ["terminals", "Terminals"]] as const) {
    const usage = capacity?.[kind];
    if (usage) slots.push({ key: kind, text: `${name} ${usage.used}/${usage.total}`, warn: freeSlots(usage) === 0 });
  }
  return [...slots, ...loadSegments(load)];
}

export type AgentCapacitySummary = {
  /** The limit that binds first: "Your agents: 10 of 10 running", for an
   * account on Free the places all of them share, "Agents on Free: 32 of 32
   * running", or this server's, "Agents on this server: 48 of 48 running"
   * (always the server's for an account that only the server limits, an
   * administrator without a limit of their own). */
  text: string;
  /** `busy`: close to a limit; `full`: a new agent of this account waits. */
  tone: "normal" | "busy" | "full";
  /** What a new agent of this account does now, such as "A new agent waits
   * until one of yours ends."; empty while nothing is near a limit. */
  state: string;
  /** What the numbers mean, and the signed-in account's own agents. */
  details: string;
};

/** The worker menu's notice near a limit: the agents this r5d server
 * runs, for every account together, those of accounts on Free where the
 * signed-in account is one, and its own, with its limit. The menu shows it
 * only while `tone` is `busy` or `full`. */
export function agentCapacitySummary(view: AgentCapacityView): AgentCapacitySummary {
  const mineLimit = view.mine.limit ?? null;
  // What accounts on Free share runs out before the server does, for one of them: the last places are for accounts that
  // run fewer agents.
  const serverFree = view.limit - view.running;
  const freeStarts = view.free ? startsLeftOnFree(view.mine.running, view.free.running, view.free.limit) : Infinity;
  const onFree = freeStarts < serverFree;
  const shared = onFree && view.free ? view.free : { running: view.running, limit: view.limit };
  const free = Math.min(freeStarts, serverFree);
  const mineFree = mineLimit === null ? Infinity : mineLimit - view.mine.running;
  const starts = Math.max(0, Math.min(free, mineFree));
  const serverBusy = shared.running > 0 && free <= Math.max(1, Math.floor(shared.limit / 10));
  const mineBusy = mineLimit !== null && view.mine.running > 0 && mineFree <= Math.max(1, Math.floor(mineLimit / 10));
  const tone = starts <= 0 ? "full" : serverBusy || mineBusy ? "busy" : "normal";
  const state =
    mineLimit === 0 ? "Your account's limit is 0: it starts no new agents until the limit is raised."
    : mineFree <= 0 ? "A new agent waits until one of yours ends."
    : free <= 0 ? (!onFree ? "A new agent waits until one ends." : shared.running < shared.limit ? "A new agent waits: the last places are for accounts that run fewer agents." : "A new agent waits until one of them ends.")
    : tone === "busy" ? `Only ${starts} more ${plural(starts, "agent starts", "agents start")} right away.`
    : "";
  const mine = `${view.mine.running} running${view.mine.queued ? `, ${view.mine.queued} waiting` : ""}`;
  // Your own limit when it binds first (or as soon), else the server's.
  const mineBinds = mineLimit !== null && mineFree <= free;
  return {
    text: mineBinds
      ? `Your agents: ${view.mine.running} of ${mineLimit} running${view.mine.queued ? ` · ${view.mine.queued} waiting` : ""}`
      : `Agents on ${onFree ? FREE_PLAN.name : "this server"}: ${shared.running} of ${shared.limit} running`,
    tone,
    state,
    details: `At most ${view.limit} ${plural(view.limit, "agent runs", "agents run")} at once on this ${PRODUCT_NAME} server, for all accounts together${view.free ? `, at most ${view.free.limit} of them for accounts on ${FREE_PLAN.name}` : ""}${mineLimit === null ? "; your account has no limit of its own" : `, and at most ${mineLimit} of yours`}; others wait and start by themselves when one ends. Yours: ${mine}.`,
  };
}
