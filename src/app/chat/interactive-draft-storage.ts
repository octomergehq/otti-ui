import type { PendingEnvResponse } from "../../../shared/agent-tool-results";
import type { ChatSession } from "../../../shared/chat-session";
import { clearDraftFiles, parseStoredDraftFiles, type DraftScope } from "./draft-storage";
import type { StoredDraftFileMeta } from "./pending-files";

const QUESTION_DRAFT_KEY_PREFIX = "chat-question-draft:v1:";
const ENV_DRAFT_KEY_PREFIX = "chat-env-draft:v2:";
/** The OPFS folder of question replies' files, beside the composers' drafts. */
const QUESTION_FILES_SCOPE = "question-replies";

export interface PendingQuestionSubmission {
  optimisticResponseId: string;
  responses: QuestionResponses;
  additionalNotes: string;
}

export interface StoredQuestionDraft {
  responses: QuestionResponses;
  additionalNotes: string;
  /** The reply's files on this device, kept in OPFS (`questionDraftFileScope`) until the reply is sent. */
  pendingFiles?: StoredDraftFileMeta[];
  pendingSubmission?: PendingQuestionSubmission;
  /** The step the panel showed last: a question's index, or the number of questions for the review. */
  step?: number;
}

export interface QuestionResponse {
  selectedOptionIds: string[];
  customAnswer: string;
  customAnswerActive: boolean;
}

export type QuestionResponses = Record<string, QuestionResponse>;

export interface PendingEnvSubmission {
  optimisticResponseId: string;
  values: Record<string, string>;
  additionalContext: string;
  response: PendingEnvResponse;
}

export interface StoredEnvDraft {
  values: Record<string, string>;
  additionalContext: string;
  /** Whether each variable should be saved as a secret (masked) or plain environment variable. */
  secrets?: Record<string, boolean>;
  /** The lifetime chosen for each variable, as a write names it. */
  lifetimes?: Record<string, { expiresAt: string | null; deleteAfter: string | null; ttl: string | null }>;
  pendingSubmission?: PendingEnvSubmission;
}

function getQuestionDraftKey(projectId: string, sessionId: string, toolCallId: string): string {
  return `${QUESTION_DRAFT_KEY_PREFIX}${projectId}:${sessionId}:${toolCallId}`;
}

/** The localStorage key of a reply's draft, as `storage` events name it. */
export const questionDraftStorageKey = getQuestionDraftKey;

/**
 * What a reply's draft holds as one comparable string, without the step its panel shows: the part every tab with
 * the questions open shows the same.
 */
export function questionDraftContentKey(draft: StoredQuestionDraft | null | undefined): string {
  if (!draft) return "";
  const responses = Object.keys(draft.responses)
    .sort()
    .map((id) => {
      const response = draft.responses[id]!;
      return [id, response.selectedOptionIds, response.customAnswer, response.customAnswerActive];
    });
  return JSON.stringify([
    responses,
    draft.additionalNotes,
    (draft.pendingFiles ?? []).map((file) => file.draftId),
    draft.pendingSubmission?.optimisticResponseId ?? null,
  ]);
}

/**
 * Where the files of one request's reply wait on this device: a folder
 * of their own per request, so sending or discarding one reply never touches
 * the composer's draft files or another reply's. Session ids are unique, so
 * the folder needs no scope key; the call's id is encoded to one name.
 */
export function questionDraftFileScope(sessionId: string, toolCallId: string): DraftScope {
  return { kind: "chat", projectId: QUESTION_FILES_SCOPE, sessionId: `${sessionId}.${encodeURIComponent(toolCallId)}` };
}

function getEnvDraftKey(projectId: string, sessionId: string, toolCallId: string): string {
  return `${ENV_DRAFT_KEY_PREFIX}${projectId}:${sessionId}:${toolCallId}`;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((item) => typeof item === "string");
}

function isAnswerRecord(value: unknown): value is Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((item) => Array.isArray(item) && item.every((entry) => typeof entry === "string"));
}

function parseQuestionResponses(value: unknown): QuestionResponses | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const responses: QuestionResponses = {};
  for (const [questionId, response] of Object.entries(value)) {
    if (!response || typeof response !== "object" || Array.isArray(response)) return undefined;
    const candidate = response as Partial<QuestionResponse>;
    if (
      !Array.isArray(candidate.selectedOptionIds) ||
      !candidate.selectedOptionIds.every((entry) => typeof entry === "string") ||
      typeof candidate.customAnswer !== "string" ||
      typeof candidate.customAnswerActive !== "boolean"
    ) {
      return undefined;
    }
    responses[questionId] = {
      selectedOptionIds: candidate.selectedOptionIds,
      customAnswer: candidate.customAnswer,
      customAnswerActive: candidate.customAnswerActive,
    };
  }
  return responses;
}

function migrateLegacySelectedAnswers(value: unknown): QuestionResponses | undefined {
  if (!isAnswerRecord(value)) return undefined;
  return Object.fromEntries(
    Object.entries(value).map(([questionId, selectedOptionIds]) => [
      questionId,
      { selectedOptionIds, customAnswer: "", customAnswerActive: false },
    ]),
  );
}

function parsePendingQuestionSubmission(value: unknown): PendingQuestionSubmission | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Partial<PendingQuestionSubmission> & { selectedAnswers?: unknown };
  const responses = parseQuestionResponses(candidate.responses) ?? migrateLegacySelectedAnswers(candidate.selectedAnswers);
  if (typeof candidate.optimisticResponseId !== "string" || !responses || typeof candidate.additionalNotes !== "string") {
    return undefined;
  }
  return {
    optimisticResponseId: candidate.optimisticResponseId,
    responses,
    additionalNotes: candidate.additionalNotes,
  };
}

function parseQuestionDraft(raw: string | null): StoredQuestionDraft | null {
  if (!raw) return null;
  try {
    const candidate = JSON.parse(raw) as Partial<StoredQuestionDraft> & { selectedAnswers?: unknown };
    const responses = parseQuestionResponses(candidate.responses) ?? migrateLegacySelectedAnswers(candidate.selectedAnswers);
    if (!responses || typeof candidate.additionalNotes !== "string") return null;
    const pendingSubmission = parsePendingQuestionSubmission(candidate.pendingSubmission);
    const pendingFiles = parseStoredDraftFiles(candidate.pendingFiles);
    const step = typeof candidate.step === "number" && Number.isInteger(candidate.step) && candidate.step >= 0 ? candidate.step : undefined;
    return {
      responses,
      additionalNotes: candidate.additionalNotes,
      ...(pendingFiles.length ? { pendingFiles } : {}),
      ...(pendingSubmission ? { pendingSubmission } : {}),
      ...(step !== undefined ? { step } : {}),
    };
  } catch {
    return null;
  }
}

function parsePendingEnvSubmission(value: unknown): PendingEnvSubmission | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Partial<PendingEnvSubmission>;
  const response = candidate.response;
  if (
    typeof candidate.optimisticResponseId !== "string" ||
    !isStringRecord(candidate.values) ||
    typeof candidate.additionalContext !== "string" ||
    !response ||
    !Array.isArray(response.values) ||
    !response.values.every((item) => typeof item?.name === "string" && typeof item?.value === "string") ||
    (response.additionalContext !== undefined && typeof response.additionalContext !== "string")
  ) {
    return undefined;
  }
  return {
    optimisticResponseId: candidate.optimisticResponseId,
    values: candidate.values,
    additionalContext: candidate.additionalContext,
    response,
  };
}

function parseEnvDraft(raw: string | null): StoredEnvDraft | null {
  if (!raw) return null;
  try {
    const candidate = JSON.parse(raw) as Partial<StoredEnvDraft>;
    if (!isStringRecord(candidate.values) || typeof candidate.additionalContext !== "string") {
      return null;
    }
    const pendingSubmission = parsePendingEnvSubmission(candidate.pendingSubmission);
    const lifetimes = parseDraftLifetimes(candidate.lifetimes);
    const secrets = parseDraftSecrets(candidate.secrets);
    return {
      values: candidate.values,
      additionalContext: candidate.additionalContext,
      ...(secrets ? { secrets } : {}),
      ...(lifetimes ? { lifetimes } : {}),
      ...(pendingSubmission ? { pendingSubmission } : {}),
    };
  } catch {
    return null;
  }
}

function parseDraftSecrets(value: unknown): StoredEnvDraft["secrets"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const secrets: NonNullable<StoredEnvDraft["secrets"]> = {};
  for (const [name, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === "boolean") secrets[name] = item;
  }
  return Object.keys(secrets).length ? secrets : undefined;
}

/** A draft's lifetimes: the entries whose three keys are strings or null; anything else is dropped. */
function parseDraftLifetimes(value: unknown): StoredEnvDraft["lifetimes"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const lifetimes: NonNullable<StoredEnvDraft["lifetimes"]> = {};
  const key = (item: unknown) => (typeof item === "string" ? item : null);
  for (const [name, item] of Object.entries(value as Record<string, unknown>)) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    lifetimes[name] = { expiresAt: key(record.expiresAt), deleteAfter: key(record.deleteAfter), ttl: key(record.ttl) };
  }
  return lifetimes;
}

export function loadQuestionDraft(projectId: string, sessionId: string, toolCallId: string): StoredQuestionDraft | null {
  try {
    return parseQuestionDraft(window.localStorage.getItem(getQuestionDraftKey(projectId, sessionId, toolCallId)));
  } catch {
    return null;
  }
}

export function saveQuestionDraft(projectId: string, sessionId: string, toolCallId: string, draft: StoredQuestionDraft | null): void {
  try {
    const key = getQuestionDraftKey(projectId, sessionId, toolCallId);
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }
}

export function loadEnvDraft(projectId: string, sessionId: string, toolCallId: string): StoredEnvDraft | null {
  try {
    return parseEnvDraft(window.sessionStorage.getItem(getEnvDraftKey(projectId, sessionId, toolCallId)));
  } catch {
    return null;
  }
}

export function saveEnvDraft(projectId: string, sessionId: string, toolCallId: string, draft: StoredEnvDraft | null): void {
  try {
    const key = getEnvDraftKey(projectId, sessionId, toolCallId);
    if (draft) window.sessionStorage.setItem(key, JSON.stringify(draft));
    else window.sessionStorage.removeItem(key);
  } catch {
    // Environment values are deliberately kept out of persistent localStorage.
  }
}

/** Drops what this tab's form for a request that closed still held. Whether it held anything. */
export function dropEnvDraft(projectId: string, sessionId: string, toolCallId: string): boolean {
  const draft = loadEnvDraft(projectId, sessionId, toolCallId);
  saveEnvDraft(projectId, sessionId, toolCallId, null);
  return !!draft && [...Object.values(draft.values), draft.additionalContext].some((text) => text.trim());
}

export function reconcileAcceptedInteractiveDrafts(
  projectId: string,
  sessionId: string,
  responses: ChatSession["conversation"]["responses"],
  queuedMessages: ChatSession["queuedMessages"],
): void {
  const acceptedIds = new Set([
    ...Object.keys(responses),
    ...queuedMessages.flatMap((item) => [item.key, item.value.optimisticResponseId].filter((id): id is string => !!id)),
  ]);
  const questionScope = `${QUESTION_DRAFT_KEY_PREFIX}${projectId}:${sessionId}:`;
  const envScope = `${ENV_DRAFT_KEY_PREFIX}${projectId}:${sessionId}:`;

  try {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (!key?.startsWith(questionScope)) continue;
      const pendingId = parseQuestionDraft(window.localStorage.getItem(key))?.pendingSubmission?.optimisticResponseId;
      if (!pendingId || !acceptedIds.has(pendingId)) continue;
      window.localStorage.removeItem(key);
      // The accepted reply carries its files now: their copies on this device go too.
      void clearDraftFiles(questionDraftFileScope(sessionId, key.slice(questionScope.length)));
    }
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }

  try {
    for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = window.sessionStorage.key(index);
      if (!key?.startsWith(envScope)) continue;
      const pendingId = parseEnvDraft(window.sessionStorage.getItem(key))?.pendingSubmission?.optimisticResponseId;
      if (pendingId && acceptedIds.has(pendingId)) window.sessionStorage.removeItem(key);
    }
  } catch {
    // Environment values are deliberately kept out of persistent localStorage.
  }
}
