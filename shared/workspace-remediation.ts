/**
 * Workspace remediation as chats show it: its chats' mode, what
 * each kind of incident is called, the platform notices a run records when it
 * pauses for an incident and when the incident's confirmation resumes it, and
 * the reference a pause card, a Resumed marker or a remediation agent's
 * message carries to its remediation chat. Shared by the server's chat
 * projection and the web UI.
 */

import { urlPathSegment } from "@ricsam/r5d-api/branch-names";

/** The fixed mode of an automatic workspace remediation chat, whatever its
 * incident's kind: `chat_sessions.fixedMode` and the mode of its inputs. */
export const WORKSPACE_REMEDIATION_MODE = "workspace_remediation";
/** The same mode's former name. Rows and recorded inputs that older
 * releases wrote keep it until two data backfills move them, so this release
 * reads both names and stores only the new one. The API still reports this name
 * (`reportedChatModeOf`). The next release reports the new name, and once
 * both backfills have run everywhere, drops this one. */
const RETIRED_REMEDIATION_MODE = "large_diff_remediation";

/** Whether a session's fixed mode, or an input's mode, is workspace remediation. */
export const isWorkspaceRemediationMode = (mode: unknown): boolean => mode === WORKSPACE_REMEDIATION_MODE || mode === RETIRED_REMEDIATION_MODE;

/** SQL condition: the text expression `column` names workspace remediation. */
export const workspaceRemediationModeSql = (column: string): string => `${column} IN ('${WORKSPACE_REMEDIATION_MODE}','${RETIRED_REMEDIATION_MODE}')`;

/** A recorded fixed mode as r5d names it now: `agent`, `workspace_remediation`, or none. */
export function chatModeOf(mode: unknown): "agent" | typeof WORKSPACE_REMEDIATION_MODE | null {
  return isWorkspaceRemediationMode(mode) ? WORKSPACE_REMEDIATION_MODE : mode === "agent" ? "agent" : null;
}

/** A session's fixed mode as the API reports it (`fixedMode`). For one more
 * release that is still the retired name: the previous release's web bundles
 * validate every response against a contract that knows only it, until they
 * reload. This release's contract accepts both names, so the next release
 * reports `workspace_remediation`. */
export function reportedChatModeOf(mode: unknown): "agent" | typeof RETIRED_REMEDIATION_MODE | null {
  return isWorkspaceRemediationMode(mode) ? RETIRED_REMEDIATION_MODE : mode === "agent" ? "agent" : null;
}

export const WORKSPACE_INCIDENT_KIND_NAMES = ["large_diff", "unsafe_content", "sync_conflict"] as const;
export type WorkspaceIncidentKindName = (typeof WORKSPACE_INCIDENT_KIND_NAMES)[number];

const KIND_PROSE: Record<WorkspaceIncidentKindName, string> = {
  sync_conflict: "sync conflict",
  large_diff: "large diff",
  unsafe_content: "unsafe file",
};
const KIND_AGENT: Record<WorkspaceIncidentKindName, string> = {
  sync_conflict: "Conflict Remediation",
  large_diff: "Large Diff Remediation",
  unsafe_content: "Unsafe File Remediation",
};

export const isWorkspaceIncidentKind = (value: unknown): value is WorkspaceIncidentKindName =>
  typeof value === "string" && (WORKSPACE_INCIDENT_KIND_NAMES as readonly string[]).includes(value);

/** An incident kind as prose: "sync conflict", "large diff", "unsafe file". */
export function workspaceIncidentKindProse(kind: unknown): string {
  return isWorkspaceIncidentKind(kind) ? KIND_PROSE[kind] : "workspace";
}

/** What a remediation agent is called, by the incident it remediates: a
 * conflict agent is a conflict agent, never a large-diff one. Unknown or
 * missing kinds keep the generic name. */
export function workspaceRemediationAgentLabel(kind: unknown): string {
  return isWorkspaceIncidentKind(kind) ? KIND_AGENT[kind] : "Workspace Remediation";
}

/** Why a remediation's worker is gone for good, which ends the remediation:
 * the worker `left` the account (it was removed, or its sign-in revoked), it
 * was `replaced` (another installation runs under its name, with a copy of the
 * workspace of its own), or it runs as a `remote` now, which holds no
 * workspace. A worker that is only offline is not gone. */
export type RemediationWorkerGone = "left" | "replaced" | "remote";
const GONE: readonly string[] = ["left", "replaced", "remote"] satisfies RemediationWorkerGone[];

/** Why such a remediation is over, as one sentence for people and agents. */
export function remediationWorkerGoneText(workerLabel: string, gone: RemediationWorkerGone): string {
  const why = gone === "replaced"
    ? `Another installation runs as worker '${workerLabel}' now, with a new copy of the workspace`
    : gone === "remote"
      ? `Worker '${workerLabel}' runs as a remote now, which holds no workspace`
      : `Worker '${workerLabel}' is no longer one of your workers`;
  return `${why}, so there is nothing left to repair.`;
}

/** What an active remediation that no agent works on needs its owner for: its
 * agent asks them something (`question`), it still waits for the answer to a
 * question they dismissed without telling it (`unanswered`), it stopped
 * (`stopped`: a Stop, a model that failed, a recovery that waits for them), or
 * it ended its turn and left the remediation open (`ended`). Until they act,
 * the remediation stands still, and the chats on its worker with it. */
export const REMEDIATION_NEEDS = ["question", "unanswered", "stopped", "ended"] as const;
export type RemediationNeed = (typeof REMEDIATION_NEEDS)[number];

/** Why it needs them, completing "… needs you: ". `asked` is whom the text
 * addresses: its owner, or an agent of theirs, which reads "the user". */
export function remediationNeedText(need: RemediationNeed, asked: "you" | "the user" = "you"): string {
  switch (need) {
    case "question":
      return `its agent asks ${asked} something`;
    case "unanswered":
      return `its agent still waits for ${asked === "you" ? "your" : "the user's"} answer`;
    case "stopped":
      return "its agent has stopped";
    default:
      return "its agent ended without finishing it";
  }
}

/** What a remediation that needs you says in every place that names it,
 * before what waits for it there. */
export const remediationNeedsYouText = (workerLabel: string, need: RemediationNeed): string => `The repair of worker ${workerLabel} needs you: ${remediationNeedText(need)}.`;

/** Why the chat of a remediation that isn't done can't be deleted: only that
 * chat finishes it, and the chats on its worker wait for it. */
export const remediationChatDeletionRefusal = (workerLabel: string): string => `This chat repairs worker ${workerLabel}. Finish the repair first, or remove the worker.`;

/** The remediation a chat waits for, as the chat's status names it while it
 * needs the chat's owner: what for, and its own chat. */
export type RemediationNeedingUser = {
  needsUser: RemediationNeed;
  remediationSessionId: string;
  /** The remediation chat's project and branch: a per-project incident's chat is a branch chat. */
  originProjectId?: string | null;
  originBranchName?: string | null;
};

/** The `reason` of the `runtime-paused` node a run records when it stops at a
 * step boundary because its worker's workspace is under remediation. */
export const WORKSPACE_REMEDIATION_PAUSE_REASON = "workspace_unavailable";

/** What that node records: the incident and its remediation chat. Older
 * nodes carry only the reason. */
export type WorkspaceRemediationPauseNotice = {
  reason: typeof WORKSPACE_REMEDIATION_PAUSE_REASON;
  incidentId?: string;
  kind?: string;
  workerLabel?: string;
  remediationSessionId?: string;
  /** The remediation chat's project and branch: a per-project incident's chat is a branch chat. */
  originProjectId?: string | null;
  originBranchName?: string | null;
  since?: string;
};

/** A pause card's, Resumed marker's or remediation message's link to the
 * incident's remediation chat. `paused`: the run stopped at the incident's
 * gate; `resumed`: the incident's confirmation resumed the session;
 * `message`: the remediation agent chose to tell the session something;
 * `outcome`: the outcome every paused session received in older releases,
 * as transcripts recorded it. */
export type WorkspaceRemediationNoticeRef = {
  state: "paused" | "resumed" | "message" | "outcome";
  incidentId: string;
  remediationSessionId: string;
  kind?: string;
  workerLabel?: string;
  originProjectId?: string | null;
  originBranchName?: string | null;
  /** `resumed`: nobody finished the remediation, its worker is gone. */
  ended?: RemediationWorkerGone;
};

const text = (value: unknown, max = 200) => (typeof value === "string" && value.length > 0 && value.length <= max ? value : undefined);

export function isWorkspaceRemediationPause(payload: unknown): payload is WorkspaceRemediationPauseNotice {
  return !!payload && typeof payload === "object" && (payload as { reason?: unknown }).reason === WORKSPACE_REMEDIATION_PAUSE_REASON;
}

/**
 * Whether the workspace incident `incidentId` on a session's worker holds the
 * session: the session has work the incident keeps from starting.
 * That is queued work (a message, a wake), a wait whose timer ran out, or a
 * run that stopped at the incident's gate: idle at a `runtime-paused` node
 * of it (a node naming no incident counts, one naming another incident does
 * not). Every other session on the worker keeps its own status: one parked
 * in `wait` keeps waiting for its own timer or event, a running agent pauses
 * at its next step boundary, and a finished or stopped one stays as it is.
 * The chat's status and every other status (`sessionExecutionStatus`: r5dctl,
 * the lists, a parent's children) decide with this, so they agree. `head` is
 * the display payload of the session's head node.
 */
export function workspaceRemediationHolds(session: { state: string; waitDue: boolean; head: unknown }, incidentId?: string | null): boolean {
  if (session.state === "queued") return true;
  if (session.state === "waiting") return session.waitDue;
  if (session.state !== "idle" || !isWorkspaceRemediationPause(session.head)) return false;
  const head = session.head as { type?: unknown; incidentId?: unknown };
  return head.type === "runtime-paused" && (!incidentId || typeof head.incidentId !== "string" || head.incidentId === incidentId);
}

/** The remediation chat a pause notice names, when it names one. */
export function workspaceRemediationPauseRef(payload: WorkspaceRemediationPauseNotice): WorkspaceRemediationNoticeRef | undefined {
  return noticeRef("paused", payload);
}

/** The ref of a notice's incident fields, or none when they are missing. */
function noticeRef(state: WorkspaceRemediationNoticeRef["state"], notice: unknown): WorkspaceRemediationNoticeRef | undefined {
  if (!notice || typeof notice !== "object") return undefined;
  const value = notice as Record<string, unknown>;
  const incidentId = text(value.incidentId), remediationSessionId = text(value.remediationSessionId);
  if (!incidentId || !remediationSessionId) return undefined;
  return {
    state,
    incidentId,
    remediationSessionId,
    ...(text(value.kind) ? { kind: value.kind as string } : {}),
    ...(text(value.workerLabel) ? { workerLabel: value.workerLabel as string } : {}),
    ...(text(value.originProjectId) ? { originProjectId: value.originProjectId as string } : {}),
    ...(text(value.originBranchName, 300) ? { originBranchName: value.originBranchName as string } : {}),
    ...(GONE.includes(String(value.ended)) ? { ended: value.ended as RemediationWorkerGone } : {}),
  };
}

/** The pause notice's text in the transcript. Only the user reads it: the
 * pause is no message to the agent, which continues where it stopped. */
export function workspaceRemediationPauseText(payload: WorkspaceRemediationPauseNotice): string {
  const worker = text(payload.workerLabel);
  if (!text(payload.incidentId) || !worker)
    return "Paused: this conversation's worker was under workspace remediation. The task continues by itself once the remediation finishes.";
  const since = text(payload.since, 64);
  const at = since && Number.isFinite(Date.parse(since)) ? `, since ${since.slice(0, 16).replace("T", " ")} UTC` : "";
  return `Paused: the workspace on worker '${worker}' is under remediation (${workspaceIncidentKindProse(payload.kind)}, incident ${payload.incidentId}${at}). ` +
    "Every agent on that worker waits until the remediation agent finishes; this task then continues by itself where it stopped.";
}

/** The `reason` of the `runtime-resumed` marker the end of an incident
 * records in each conversation it resumes. */
export const WORKSPACE_REMEDIATION_RESUME_REASON = "workspace_remediation";

/** What that marker records: the incident and its remediation chat, as the
 * pause notice it follows names them, when the incident's end resumed the
 * conversation, and why its worker is gone when that ended it. */
export type WorkspaceRemediationResumeNotice = {
  reason: typeof WORKSPACE_REMEDIATION_RESUME_REASON;
  incidentId: string;
  kind?: string;
  workerLabel?: string;
  remediationSessionId: string;
  originProjectId?: string | null;
  originBranchName?: string | null;
  resumedAt?: string;
  ended?: RemediationWorkerGone;
};

export function isWorkspaceRemediationResume(payload: unknown): payload is WorkspaceRemediationResumeNotice {
  return !!payload && typeof payload === "object" && (payload as { reason?: unknown }).reason === WORKSPACE_REMEDIATION_RESUME_REASON;
}

/** The remediation chat a Resumed marker names. */
export function workspaceRemediationResumeRef(payload: WorkspaceRemediationResumeNotice): WorkspaceRemediationNoticeRef | undefined {
  return noticeRef("resumed", payload);
}

/** The Resumed marker's text in the transcript. Only the user reads it. */
export function workspaceRemediationResumeText(payload: WorkspaceRemediationResumeNotice): string {
  const worker = text(payload.workerLabel);
  if (worker && GONE.includes(String(payload.ended)))
    return `${remediationWorkerGoneText(worker, payload.ended!)} The workspace remediation this task was paused for is over (${workspaceIncidentKindProse(payload.kind)}, incident ${payload.incidentId})` +
      `${payload.ended === "replaced" ? ", and the task continues where it stopped" : ": the task needs another worker to go on"}. The agent reads neither this nor the pause.`;
  return `Resumed: the workspace remediation${worker ? ` on worker '${worker}'` : ""} finished (${workspaceIncidentKindProse(payload.kind)}, incident ${payload.incidentId}), and this task continues where it stopped. ` +
    "The agent reads neither this nor the pause, only a message the remediation agent chose to send it.";
}

/** The remediation chat a remediation agent's message names. */
export function workspaceRemediationMessageRef(notice: unknown): WorkspaceRemediationNoticeRef | undefined {
  return noticeRef("message", notice);
}

/** The remediation chat an outcome notice of an older release names. */
export function workspaceRemediationOutcomeRef(notice: unknown): WorkspaceRemediationNoticeRef | undefined {
  return noticeRef("outcome", notice);
}

/** The remediation chat's address in this app, as notices write it into text
 * (the branch strictly encoded, `urlPathSegment`). */
export function workspaceRemediationChatPath(ref: Pick<WorkspaceRemediationNoticeRef, "remediationSessionId" | "originProjectId" | "originBranchName">): string {
  return ref.originProjectId && ref.originBranchName
    ? `/b/${encodeURIComponent(ref.originProjectId)}/${urlPathSegment(ref.originBranchName)}/chat/${encodeURIComponent(ref.remediationSessionId)}`
    : `/workspace/chat/${encodeURIComponent(ref.remediationSessionId)}`;
}

/** The head a remediation's confirmation published, as a chat shows it: a
 * workspace snapshot in full (`snapshot:11318`), a Git commit of an
 * older record by its first 12 digits. */
export function remediationHeadLabel(head: string): string {
  return head.startsWith("snapshot:") ? head : head.slice(0, 12);
}
