import { z } from "zod";
import { cascadeResumePlanSchema } from "./cascade-resume";

/**
 * Stop and continue choices. A Stop, and
 * every input that continues a chat, can mean more than one thing in an
 * orchestration of agents. Wherever it does, the request says which: the web
 * app asks in a popover on the button that was pressed, otti asks for a flag,
 * and the server refuses a request that leaves a choice open (409
 * `stop_choice_required`, `continue_choice_required`). Nothing is chosen by
 * default.
 */

/** What happens to subagents: when stopping, those that work under the chat;
 * when an edit or a rollback moves the conversation back, those started after
 * that node. `stop`: they stop (quietly, after a move). `continue`: they keep
 * working, or continue when they were stopped. */
export const SUBAGENT_CHOICES = ["stop", "continue"] as const;
export const subagentChoiceSchema = z.enum(SUBAGENT_CHOICES);
export type SubagentChoice = z.infer<typeof subagentChoiceSchema>;

/** Whether the agent that started a stopped subagent is told: `tell`, with
 * the user's reason if they give one; `quiet`, never. */
export const PARENT_CHOICES = ["tell", "quiet"] as const;
export const parentChoiceSchema = z.enum(PARENT_CHOICES);
export type ParentChoice = z.infer<typeof parentChoiceSchema>;

/** A chat stopped together with other sessions: `all` of them continue
 * (silently: the stop notices they left are removed), or only `this` one. */
export const GROUP_CHOICES = ["all", "this"] as const;
export const groupChoiceSchema = z.enum(GROUP_CHOICES);
export type GroupChoice = z.infer<typeof groupChoiceSchema>;

/** A move back to a node where the conversation was on another Git branch:
 * `switch` back to that branch, or `stay` on the current one. */
export const BRANCH_CHOICES = ["switch", "stay"] as const;
export const branchChoiceSchema = z.enum(BRANCH_CHOICES);
export type BranchChoice = z.infer<typeof branchChoiceSchema>;

const sessionIdsSchema = z.array(z.string().min(1).max(200)).max(1001);

/** What a Stop says. A choice that doesn't apply is ignored. */
export const stopChoicesSchema = z
  .object({
    subagents: subagentChoiceSchema.optional(),
    parent: parentChoiceSchema.optional(),
  })
  .strict();
export type StopChoices = z.infer<typeof stopChoicesSchema>;

/** What an input that continues a chat says. A choice that doesn't apply is
 * ignored; the session lists refuse a request whose sessions changed since
 * the user saw them. */
export const continueChoicesSchema = z
  .object({
    group: groupChoiceSchema.optional(),
    /** With `group: all`: the sessions the user saw continue. */
    groupSessionIds: sessionIdsSchema.optional(),
    /** With `group: all` or `subagents: continue`: the user confirms that interrupted tool calls of the sessions that
     * continue run again. */
    confirmPendingToolReplay: z.literal(true).optional(),
    subagents: subagentChoiceSchema.optional(),
    /** With `subagents`: the subagents the user saw. */
    subagentSessionIds: sessionIdsSchema.optional(),
    branch: branchChoiceSchema.optional(),
  })
  .strict();
export type ContinueChoices = z.infer<typeof continueChoicesSchema>;

/** A session a choice concerns, as the popover and otti's refusals list it. */
export const choiceSessionSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  branchName: z.string().nullable(),
  projectId: z.string().nullable(),
  /** 1 for a direct subagent of the chat the choice is about, +1 per level below it; 0 for its parent. */
  depth: z.number().int().nonnegative(),
  /** queued, running, waiting, blocked, stopped or idle. */
  state: z.string(),
});
export type ChoiceSession = z.infer<typeof choiceSessionSchema>;

/** What a Stop of a chat asks (`GET /api/sessions/:id/stop-choices`). */
export const stopChoicePlanSchema = z.object({
  sessionId: z.string(),
  /** The job's main chat: a subagent's chat offers Stop all, a Stop of that chat with `subagents: stop`. */
  rootSessionId: z.string(),
  /** The subagents a Stop with `subagents: stop` reaches below it: every working one at any depth, and the idle ones
   * between this chat and them. Empty: no `subagents` choice. */
  workingSubagents: z.array(choiceSessionSchema),
  /** The agent that started this chat, which a Stop of it tells unless it is `quiet`. Null: no `parent` choice. */
  parent: choiceSessionSchema.nullable(),
});
export type StopChoicePlan = z.infer<typeof stopChoicePlanSchema>;

export const STOP_CHOICE_NAMES = ["subagents", "parent"] as const;
export type StopChoiceName = (typeof STOP_CHOICE_NAMES)[number];

/** The inputs a continuation preview is for: a message (or a reply), a Resume, a move of the head (a rollback). */
export const CONTINUE_INPUTS = ["message", "resume", "head"] as const;
export const continueInputSchema = z.enum(CONTINUE_INPUTS);
export type ContinueInput = z.infer<typeof continueInputSchema>;

export const choiceBranchStatusSchema = z.enum(["live", "archived", "archiving", "deleting", "deleted"]);

/** What continuing a chat asks (`GET /api/sessions/:id/continue-choices`). */
export const continueChoicePlanSchema = z.object({
  /** The sessions stopped together with this chat that `group: all` continues; null: no `group` choice. */
  group: cascadeResumePlanSchema.nullable(),
  /** Subagents started after the node the input moves back to, still working or stopped; null: no `subagents` choice.
   * Continuing the stopped ones may run their interrupted tool calls again: `confirmPendingToolReplay` confirms it. */
  subagents: z
    .object({
      nodeId: z.string(),
      sessions: z.array(choiceSessionSchema),
      requiresToolReplayConfirmation: z.boolean(),
      pendingToolNames: z.array(z.string()),
    })
    .nullable(),
  /** The conversation was on another branch at that node; null: no `branch` choice. An unavailable branch
   * (`branchStatus` not live) offers only to stay: the popover says so, and the request needs no choice. */
  branch: z.object({ currentBranch: z.string(), nodeBranch: z.string(), branchStatus: choiceBranchStatusSchema }).nullable(),
});
export type ContinueChoicePlan = z.infer<typeof continueChoicePlanSchema>;

export const CONTINUE_CHOICE_NAMES = ["group", "subagents", "branch", "confirmPendingToolReplay"] as const;
export type ContinueChoiceName = (typeof CONTINUE_CHOICE_NAMES)[number];

export const STOP_CHOICE_REQUIRED = "stop_choice_required";
export const CONTINUE_CHOICE_REQUIRED = "continue_choice_required";
/** The sessions a request named (`groupSessionIds`, `subagentSessionIds`) are no longer the ones the choice concerns. */
export const CONTINUE_CHOICES_CHANGED = "continue_choices_changed";

/** A refused Stop: the choices it left open and what each concerns. */
export const stopChoiceRefusalSchema = z.object({
  error: z.string(),
  code: z.literal(STOP_CHOICE_REQUIRED),
  required: z.array(z.enum(STOP_CHOICE_NAMES)),
  choices: stopChoicePlanSchema,
});
export type StopChoiceRefusal = z.infer<typeof stopChoiceRefusalSchema>;

/** A refused continuation: the choices it left open (or whose sessions changed) and what each concerns. */
export const continueChoiceRefusalSchema = z.object({
  error: z.string(),
  code: z.enum([CONTINUE_CHOICE_REQUIRED, CONTINUE_CHOICES_CHANGED]),
  required: z.array(z.enum(CONTINUE_CHOICE_NAMES)),
  choices: continueChoicePlanSchema,
});
export type ContinueChoiceRefusal = z.infer<typeof continueChoiceRefusalSchema>;

/** Which choices a plan leaves open for `chosen`. */
export function openStopChoices(plan: StopChoicePlan, chosen: StopChoices): StopChoiceName[] {
  const open: StopChoiceName[] = [];
  if (plan.workingSubagents.length && !chosen.subagents) open.push("subagents");
  if (plan.parent && !chosen.parent) open.push("parent");
  return open;
}

/** Which choices a plan leaves open for `chosen`. The group's replay confirmation is asked only with `group: all`. */
export function openContinueChoices(plan: ContinueChoicePlan, chosen: ContinueChoices): ContinueChoiceName[] {
  const open: ContinueChoiceName[] = [];
  if (plan.group && !chosen.group) open.push("group");
  if (plan.group && chosen.group === "all" && plan.group.requiresToolReplayConfirmation && chosen.confirmPendingToolReplay !== true)
    open.push("confirmPendingToolReplay");
  if (plan.subagents?.sessions.length && !chosen.subagents) open.push("subagents");
  if (plan.subagents?.sessions.length && chosen.subagents === "continue" && plan.subagents.requiresToolReplayConfirmation
    && chosen.confirmPendingToolReplay !== true && !open.includes("confirmPendingToolReplay"))
    open.push("confirmPendingToolReplay");
  if (plan.branch && plan.branch.branchStatus === "live" && !chosen.branch) open.push("branch");
  return open;
}

/** Whether a continuation preview asks anything at all (an unavailable branch is still said). */
export function continuePlanAsks(plan: ContinueChoicePlan): boolean {
  return !!plan.group || !!plan.subagents?.sessions.length || !!plan.branch;
}

export const EMPTY_CONTINUE_PLAN: ContinueChoicePlan = { group: null, subagents: null, branch: null };
