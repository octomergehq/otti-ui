/**
 * The plan format. A plan is any Markdown file whose content has an H1
 * title, a `## Tasks` section and, in that section, only task lines:
 *
 *   - [ ] task-id: Description
 *   - [x] task-id: Description   (done)
 *
 * Task IDs are lowercase kebab-case. Everything else in the file is free
 * Markdown, YAML front matter included. `show_plan` and the chat's plan banner
 * decide whether a file can be rendered with the same function, `validatePlan`.
 */

export const PLAN_TASK_ID_REGEX = /^[a-z0-9][a-z0-9-]*$/;
export const PLAN_TASK_LINE_REGEX = /^- \[( |x)\] ([a-z0-9][a-z0-9-]*): (.+)$/;
const TASKS_HEADING = /^## Tasks\s*$/;
const SECTION_HEADING = /^##\s+/;
const TITLE = /^# (.*\S)\s*$/;
const FENCE = /^\s{0,3}(```|~~~)/;
/** Plans are read whole, by the worker and from the synchronized copy alike. */
export const PLAN_MAX_BYTES = 1024 * 1024;

export interface PlanTask {
  id: string;
  description: string;
  checked: boolean;
  /** 1-based line number in the file. */
  line: number;
}

export interface Plan {
  title: string;
  tasks: PlanTask[];
  completed: number;
  /** The first task that is not done; null when every task is. */
  current: PlanTask | null;
}

/** Why a file cannot be rendered as a plan, with its 1-based line when it has one. */
export interface PlanIssue {
  line?: number;
  message: string;
}

export type PlanValidation = { ok: true; plan: Plan } | { ok: false; issues: PlanIssue[] };

const TASK_LINE_HINT = 'Use "- [ ] task-id: Description" or "- [x] task-id: Description" with a lowercase kebab-case task ID.';

/** The structure of a plan file: its title and the bounds of its Tasks section.
 * A leading YAML front matter block and fenced code blocks hold no headings. */
function outline(lines: readonly string[]) {
  let start = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((line, index) => index > 0 && (line.trim() === "---" || line.trim() === "..."));
    if (end > 0) start = end + 1;
  }
  let title: string | null = null;
  let tasksStart = -1;
  let tasksEnd = lines.length;
  let fenced = false;
  for (let index = start; index < lines.length; index++) {
    const line = lines[index]!;
    if (FENCE.test(line)) fenced = !fenced;
    if (fenced) continue;
    if (title === null) title = TITLE.exec(line)?.[1]?.trim() ?? null;
    if (tasksStart === -1) {
      if (TASKS_HEADING.test(line)) tasksStart = index;
    } else if (SECTION_HEADING.test(line)) {
      tasksEnd = index;
      break;
    }
  }
  return { title, tasks: tasksStart === -1 ? null : { start: tasksStart, end: tasksEnd } };
}

/**
 * Whether `content` can be rendered as a plan and, when it can, its title and
 * tasks. The one validation shared by `show_plan` and the chat's banner.
 */
export function validatePlan(content: string): PlanValidation {
  if (content.length > PLAN_MAX_BYTES) return { ok: false, issues: [{ message: "The file is larger than 1 MiB." }] };
  const lines = content.split(/\r?\n/);
  const { title, tasks: range } = outline(lines);
  const issues: PlanIssue[] = [];
  if (!title) issues.push({ message: "Add an H1 title, for example \"# Implementation plan\"." });
  if (!range) {
    issues.push({ message: `Add a "## Tasks" section of task lines. ${TASK_LINE_HINT}` });
    return { ok: false, issues };
  }
  const tasks: PlanTask[] = [];
  const seen = new Set<string>();
  for (let index = range.start + 1; index < range.end; index++) {
    const line = lines[index] ?? "";
    if (!line.trim()) continue;
    const match = PLAN_TASK_LINE_REGEX.exec(line);
    const description = match?.[3]?.trim();
    if (!match || !description) {
      issues.push({ line: index + 1, message: `Line ${index + 1} in "## Tasks" is not a task line. ${TASK_LINE_HINT}` });
      continue;
    }
    const id = match[2]!;
    if (seen.has(id)) issues.push({ line: index + 1, message: `Line ${index + 1} repeats the task ID "${id}".` });
    seen.add(id);
    tasks.push({ id, description, checked: match[1] === "x", line: index + 1 });
  }
  if (!tasks.length && !issues.length) issues.push({ line: range.start + 1, message: `The "## Tasks" section has no tasks. ${TASK_LINE_HINT}` });
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    plan: { title: title!, tasks, completed: tasks.filter((task) => task.checked).length, current: tasks.find((task) => !task.checked) ?? null },
  };
}

/** The reasons a file is not a plan, one per line. */
export function formatPlanIssues(issues: readonly PlanIssue[]): string {
  return issues.map((issue) => `- ${issue.message}`).join("\n");
}

/** Checks or unchecks one task, keeping the rest of the file and its line endings. */
export function updateTaskCheckbox(content: string, taskId: string, checked: boolean): string {
  if (!PLAN_TASK_ID_REGEX.test(taskId)) throw new Error(`Invalid task ID: ${taskId}`);
  const lines = content.split(/\r?\n/);
  const range = outline(lines).tasks;
  if (!range) throw new Error('The plan has no "## Tasks" section.');
  for (let index = range.start + 1; index < range.end; index++) {
    const match = PLAN_TASK_LINE_REGEX.exec(lines[index] ?? "");
    if (!match || match[2] !== taskId) continue;
    lines[index] = `- [${checked ? "x" : " "}] ${match[2]}: ${match[3]!.trim()}`;
    return lines.join(content.includes("\r\n") ? "\r\n" : "\n");
  }
  throw new Error(`The plan has no task "${taskId}".`);
}
