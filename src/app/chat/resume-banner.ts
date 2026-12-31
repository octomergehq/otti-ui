import type { AgentStatus, SessionResumeState } from "../../../shared/chat-session";
import type { CascadeResumePlan } from "../../../shared/cascade-resume";
import { AGENT_REFUSAL_STATUS, SAFETY_REFUSAL_STATUS, TEAM_MODEL_GONE_STATUS } from "../../../shared/model-provider-unavailable";

export function getCascadeResumeBannerMessage(plan: CascadeResumePlan, canResumeSingle: boolean, resumeState: SessionResumeState): string | null {
  if (!plan.available || !plan.kind) return null;
  const count = plan.sessions.length;
  const notices = plan.removedStopNoticesCount > 0 ? " without stop notices" : "";
  const singleTail = canResumeSingle ? ", or resume only this chat." : ".";
  switch (plan.kind) {
    case "model_failure":
      // A safety check failed no request, and a message continues the chat whose response it stopped.
      if (resumeState.resumable && resumeState.teamModelGone)
        return `The model of ${count} agents in this job is gone. Send a message to continue, or resume all together on a model of yours${notices}${singleTail}`;
      if (resumeState.resumable && resumeState.safetyRefusal)
        return `A safety check stopped the last response, and ${count} agents in this job are stopped. Send a message to continue, or resume all together${notices}${singleTail}`;
      if (resumeState.resumable && resumeState.agentRefused)
        return `The agent couldn't answer, and ${count} agents in this job are stopped. Send a message to continue, or resume all together${notices}${singleTail}`;
      return `Model request failed across ${count} agents in this job. Resume all together${notices}${singleTail}`;
    case "family_stop":
      return `${count} agents in this job were stopped together. Resume all together${notices}${singleTail}`;
    case "restore_stop":
      return `${count} agents in this job were stopped by a database restore. Resume all together${notices}${singleTail}`;
  }
}

/** `rewound`: the chat was taken back to where it ends now (Continue from here), so nothing went wrong with a message there. */
export function getResumeBannerMessage(resumeState: SessionResumeState, status: AgentStatus, rewound = false): string | null {
  if (!resumeState.resumable) return null;
  if (resumeState.reason === "recovery") return status.status === "paused" && status.message ? status.message : "Automatic recovery has stopped. Check the saved records again, or stop the task.";
  if (resumeState.reason === "model_failure")
    return resumeState.safetyRefusal ? SAFETY_REFUSAL_STATUS
      : resumeState.teamModelGone ? TEAM_MODEL_GONE_STATUS
      : resumeState.agentRefused ? AGENT_REFUSAL_STATUS
      : "Model request failed. No automatic retry is scheduled. Resume explicitly to continue.";
  // A stop that names its cause, such as a run that found no usable worker,
  // says it: selecting a worker continues that chat, which a resume
  // alone cannot. Tool calls waiting for a replay keep their own warning.
  if (status.status === "stopped" && status.message && resumeState.reason !== "pending_tool_calls") return status.message;

  // How the conversation ends, also after a Stop that left tool calls pending.
  switch (resumeState.reason) {
    case "pending_tool_calls":
      return "Agent was interrupted before completing an action";
    case "pending_tool_results":
      return "Agent was interrupted after completing an action";
    case "unprocessed_input":
      return rewound ? "The chat went back to an earlier message. Resume to get a new answer to it." : "Message was not processed";
    case "queued_messages":
      return "Stopped before the agent read what was sent to it";
  }

  if (status.status === "stopped") return status.message ?? "Agent stopped before finishing";
  if (status.status === "error") return "Agent stopped after an error";
  if (status.status === "aborted") return "Agent run was interrupted";

  switch (resumeState.reason) {
    case "stopped":
      return "Agent stopped before finishing";
    case "interrupted":
      return "Agent run was interrupted";
  }
}
