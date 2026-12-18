import type { ModelSelection } from "./model-selection";

/**
 * What a chat's Resume continues the conversation on: the model and
 * the worker its composer shows, sent only when they differ from the
 * conversation's own. An omitted field keeps the conversation's. The resume
 * moves the conversation to the worker first, as a worker selection does,
 * and records the model as the conversation's from there on.
 */
export type ChatResumeTarget = { selection?: ModelSelection; workerLabel?: string };
