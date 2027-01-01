import { headerChangesSchema } from "./shared/ai-provider-headers";
import { KeptAsideReport, WorkerWorkspaceReport } from "@ricsam/r5d-api/worker-state";
import { isModelEffort, modelEffortSchema } from "@ricsam/r5d-api/model-efforts";
import { isModelSpeed, modelRunOptionFields, modelSpeedSchema } from "@ricsam/r5d-api/model-options";
import { credentialClientSchema, credentialScopeSchema, credentialScopesSchema, pairableClientSchema, remoteAccessSchema, workerEnrollmentAccessSchema } from "@ricsam/r5d-api/credential-scopes";
import { BRANCH_NAME_MAX_BYTES } from "@ricsam/r5d-api/branch-names";
import { messageSenderSchema } from "@ricsam/r5d-api/message-sender";
import { AGENT_MESSAGE_KINDS } from "@ricsam/r5d-api/message-kind";
import { COMPACTION_INSTRUCTIONS_MAX_CHARS } from "@ricsam/r5d-api/context-compaction";
import { IMPORT_PHASES, IMPORT_STEPS } from "@ricsam/r5d-api/import-progress";
import { aiProviderTypeSchema, modelConnectionOf, modelConnectionSchema, modelIdSchema, modelSelectionSchema } from "./shared/model-selection";
import { CONNECTION_ADDRESS_MAX_LENGTH, CONNECTION_NAME_MAX_LENGTH, MAX_CONTEXT_WINDOW, MAX_OUTPUT_TOKENS, MODEL_DESCRIPTION_MAX_LENGTH, MODEL_DISPLAY_NAME_MAX_LENGTH, defaultEffortsSchema, modelCatalogSchema, offeredOptionsSchema } from "./shared/model-catalog";
import { modelMakerSchema } from "./shared/model-maker";
import { modelCostRateSchema } from "./shared/model-pricing";
import {
  modelPricesResponseSchema,
  sessionUsageResponseSchema,
  tokenUsageQuerySchema,
  tokenUsageResponseSchema,
  updateModelPricesBodySchema,
} from "./shared/token-usage";
import {
  publicWrappedResponseSchema,
  publishWrappedBodySchema,
  wrappedQuerySchema,
  wrappedResponseSchema,
  wrappedShareSchema,
  wrappedStatsSchema,
} from "./shared/wrapped";
import { TransferProgress } from "./shared/artifact-transfer-progress";
import { chatDeletionSchema } from "./shared/chat-deletion";
import { messageAttachmentsSchema } from "./shared/message-attachments";
import { ICON_COLORS } from "./shared/project-icon";
import { FOLDER_MOVE_MAX } from "./shared/sidebar-folders";
import { PROMPT_ACCESS_DURATIONS, PROMPT_REQUEST_NOTE_MAX } from "./shared/prompt-access";
import { approvalReferenceSchema, approvalSummarySchema, approvalViewSchema, approvedViewSchema } from "./shared/approvals";
import {
  confirmationAnswerSchema,
  confirmationProofSchema,
  confirmationRequestSchema,
  passkeyAnswerSchema,
  passkeyQuestionSchema,
  passkeyResetSchema,
  passkeySchema,
} from "./shared/confirmation";
import { DRAFT_ARRIVING_STATES, firstMessageOutcomeSchema, firstMessageSchema, messageWorkerLabelSchema, sessionDraftSchema } from "./shared/session-draft";
import { queuedMessageMoveSchema } from "./shared/queued-message-hold";
import { cliBindingSchema } from "./shared/cli-binding";
import { sessionTransferSchema } from "./shared/session-transfer";
import { ShellDescription } from "./shared/shell-description";
// contract.ts
import { MAX_WORK_ITEM_URL_CHARS, MAX_WORK_ITEMS, workItemInputSchema, workItemSchema } from "./shared/work-items";
import { gitProviderDescriptorSchema, gitProviderIdSchema } from "./shared/git-providers";
import { effectiveGitHostKindSchema } from "./shared/git-host-kinds";
import { branchLifecycleSchema, branchReviewSchema, branchStateSchema, integrationReviewSchema } from "./shared/branch-state";
import { remoteBranchFilterSchema, remoteBranchLinkSchema, remoteBranchListSchema } from "./shared/remote-branches";
import {
  TEAM_API_KEY_NAME_MAX_LENGTH,
  TEAM_EVENT_MAX_WAIT_SECONDS,
  TEAM_EVENT_PAGE_LIMIT,
  TEAM_EVENT_TYPES,
  TEAM_SESSION_STATUSES,
  TEAM_WEBHOOK_SECRET_MAX_LENGTH,
  TEAM_WEBHOOK_SECRET_MIN_LENGTH,
} from "./shared/team-integrations";
import { defineContract, Status } from "@richie-rpc/core";
import { z } from "zod";
import { chatRecoveryRequestSchema } from "./shared/chat-recovery";
import { cascadeResumeResultSchema } from "./shared/cascade-resume";
import {
  continueChoicePlanSchema,
  continueChoiceRefusalSchema,
  continueChoicesSchema,
  continueInputSchema,
  groupChoiceSchema,
  parentChoiceSchema,
  stopChoicePlanSchema,
  stopChoiceRefusalSchema,
  subagentChoiceSchema,
  branchChoiceSchema,
} from "./shared/session-choices";
import { CHAT_FILTER_MAX_LENGTH } from "./shared/chat-filter";
import { SECTION_ID_MAX_LENGTH, SECTIONS_MAX_LENGTH } from "./shared/sidebar-sections";
import { DONE_DAYS_MAX, TODO_ENTRY_KINDS } from "./shared/user-todos";
import { MEMBER_SHARES_MAX, TEAM_SIDEBAR_HIDDEN_MAX, TEAM_SIDEBAR_KEY_MAX_LENGTH } from "./shared/teams";
import { SESSION_TABLE_FILTER_MAX_LENGTH, SESSION_TABLE_KINDS, SESSION_TABLE_OPEN_MAX_LENGTH, SESSION_TABLE_SEARCH_MAX_LENGTH, SESSION_TABLE_SORTS } from "./shared/session-table";
import { STARTED_CHATS_MAX, STARTED_CHATS_SHOWN } from "./shared/started-chats";
import { SESSION_WAKE_EVENT_REASONS } from "./shared/session-wait";
import { TRANSCRIPT_LINK_KINDS } from "./shared/transcript-link";
import { CONVERSATION_SEARCH_KINDS, CONVERSATION_SEARCH_MAX_LIMIT, CONVERSATION_SEARCH_MAX_QUERY_LENGTH, SEARCH_FROM, SESSION_SEARCH_MAX_PAGE, SESSION_SEARCH_SORTS } from "./shared/conversation-search";
import { CONVERSATION_FILE_KINDS, CONVERSATION_FILE_SCOPES, CONVERSATION_FILE_SHARING, CONVERSATION_FILE_STATES } from "./shared/conversation-files";
import { STOP_REASON_MAX_CHARS } from "./shared/session-stop";
import { restoreNoticeViewSchema } from "./shared/restore-notice";
import { REMEDIATION_NEEDS } from "./shared/workspace-remediation";
import { USER_REQUEST_KINDS } from "./shared/user-requests";
import { desktopNoticeSchema, pushDeviceSchema, pushDeviceSettingsSchema } from "./shared/push-devices";
import { AGENT_KINDS, type AgentKind } from "./shared/agent-hosts";
import type { Conversation, ResponseError, ResponseNode } from "./shared/conversation";
import { PROJECT_WORKTREE_WORKING_TREE_MODES } from "./shared/project-worktree";
import { accountWorkspaceSettingsSchema, accountEnvironmentUpdateSchema, environmentEnteredFields, envLifetimeStateFields, envLifetimeUpdateFields, oneLifetime, ONE_LIFETIME } from "./shared/account-settings";
import { gitIdentityInputSchema } from "./shared/git-attribution";
import { accountDeletionViewSchema } from "./shared/account-deletion";
import { onboardingSettingsSchema, onboardingUpdateSchema } from "./shared/onboarding";
import {
  billingCheckoutRequestSchema,
  billingCheckoutResultSchema,
  billingCheckoutVerifyRequestSchema,
  billingCheckoutVerifyResultSchema,
  billingRefusalSchema,
  billingSurfaceSchema,
  billingViewSchema,
  teamBillingCheckoutRequestSchema,
  teamBillingIntervalRequestSchema,
  teamBillingViewSchema,
} from "./shared/billing";
import {
  mcpAppRpcErrorSchema,
  mcpAppRpcRequestSchema,
  mcpAppRpcResultSchema,
  mcpAppsConfigSchema,
  mcpAppToolCallIdSchema,
  mcpAppToolCallSchema,
  mcpAppViewSchema,
} from "./shared/mcp-apps";
import { mcpElicitationErrorSchema, mcpElicitationListSchema, mcpElicitationRespondSchema, mcpElicitationViewSchema } from "./shared/mcp-elicitations";
import {
  mcpAuthorizationDecisionResultSchema,
  mcpAuthorizationDecisionSchema,
  mcpAuthorizationViewSchema,
  mcpConnectionsViewSchema,
  mcpConnectionUpdateSchema,
  mcpConnectionViewSchema,
} from "./shared/mcp-connections";
import {
  mcpBearerTokenUpdateSchema,
  mcpOAuthStartResultSchema,
  mcpOAuthStartSchema,
  mcpServerCreateSchema,
  mcpServerErrorSchema,
  mcpServerListSchema,
  mcpServerUpdateSchema,
  mcpServerViewSchema,
} from "./shared/mcp-servers";
import {
  openLlmRouterConnectionSchema,
  openLlmRouterFinishResultSchema,
  openLlmRouterFinishSchema,
  openLlmRouterFlowSchema,
  openLlmRouterRefreshSchema,
  openLlmRouterStateSchema,
} from "./shared/open-llm-router";
import { agentFileScopeSchema, agentFilePathSchema, agentFileSchema, agentFilesSchema, agentFileOperationSchema, agentFileConflictSchema, writeAgentFilesSchema, readAgentFileQuerySchema } from "./shared/agent-files";
import { branchCodeFileConflictSchema, branchCodeFileSaveSchema, writeBranchCodeFileSchema } from "./shared/branch-code-files";
import { contextPartSchema, contextPreviewQuerySchema, contextPreviewSchema, contextTargetQuerySchema, contextViewSchema } from "./shared/context-sections";

/** A refusal with a stable `code` next to its message (agent files, repository
 * pulls and Git operations). */
const codedErrorSchema = z.object({ error: z.string(), code: z.string().optional(), rejectedBeforeAdmission: z.boolean().optional() });
const codedErrorResponses = {
  400: codedErrorSchema,
  403: codedErrorSchema,
  404: codedErrorSchema,
  409: codedErrorSchema,
  502: codedErrorSchema,
  503: codedErrorSchema,
};

/** A session started from a launch link; null for any other. A tracker follows a launched
 * session's branch for its work items. */
const launchViewSchema = z.object({ status: z.literal("started") });
const launchErrorSchema = z.object({ error: z.string(), code: z.string().optional() });
const launchErrorResponses = { 400: launchErrorSchema, 403: launchErrorSchema, 404: launchErrorSchema, 409: launchErrorSchema, 502: launchErrorSchema, 503: launchErrorSchema };
/** An Open LLM Router route's refusal, with its stable `code`. */
const openLlmRouterErrorSchema = z.object({ error: z.string(), code: z.string().optional() });
const accountEnvironmentRemovalSchema = z.object({ success: z.boolean() });

export const repositoryPullTargetSchema = z.object({
  projectId: z.string(), branchId: z.string(), branchName: z.string(),
  repositoryUrl: z.string().nullable(), remoteBranch: z.string(),
  remoteConnectionId: z.string().nullable(), remoteConnectionGeneration: z.string().nullable(),
  // The remote's git provider, which names it in messages (an HTTPS remote on
  // github.com is no GitHub repository); absent from operations recorded
  // before HTTPS remotes, which are named by their URL.
  remoteProvider: gitProviderIdSchema.nullable().optional(),
});
export const repositoryPullOperationSchema = z.object({
  // `requestId`: the request that started it; absent from those of an earlier release. `unfinished`: it was cut short with
  // the remote's files in the checkout and the branch still at this commit; another pull finishes it.
  id: z.string(), requestId: z.string().optional(), status: z.enum(["pending", "running", "succeeded", "failed", "unknown"]),
  message: z.string(), target: repositoryPullTargetSchema,
  createdAt: z.string(), updatedAt: z.string(), head: z.string().nullable(), previousHead: z.string().nullable(), unchanged: z.boolean().nullable(),
  unfinished: z.string().nullable().optional(),
});

const userSchema = z.object({
  id: z.string(),
  name: z.string().nullable(), // Optional, can be set later
  email: z.string(),
  // The account's unique handle (shared/handles.ts).
  handle: z.string(),
  avatarUrl: z.string().nullable(), // URL to avatar (custom or generated)
  createdAt: z.string(),
  updatedAt: z.string(),
});

// Q&A schemas for ask_user_questions tool
const questionOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
});

export const aiQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  options: z.array(questionOptionSchema),
  allowMultiple: z.boolean().optional(),
  recommendedOptionId: z.string().optional(),
});

const userAnswerSchema = z.object({
  questionId: z.string(),
  question: z.string(),
  selectedOptionIds: z.array(z.string()),
  selectedLabels: z.array(z.string()),
  customAnswer: z.string().optional(),
});

// A request to the user: open until the user replies to it. A
// question request lists its questions, one entry each.
const userRequestSummarySchema = z.object({
  toolCallId: z.string(),
  toolName: z.string(),
  kind: z.enum(["question", "credentials", "mcp_elicitation"]),
  summary: z.string(),
  questions: z.array(z.string()).optional(),
});
// How a message names the request it replies to; `dismissed` closes it
// unanswered, and `quiet` with it without telling the agent.
const userRequestReplySchema = z.object({
  toolCallId: z.string().min(1).max(200),
  toolName: z.string().optional(),
  dismissed: z.boolean().optional(),
  quiet: z.boolean().optional(),
});

// Chat mode schema. Plan mode was removed; agent is the one mode a user
// sends, and workspace remediation sessions have their fixed mode. That mode is
// now `workspace_remediation`; servers report it by its retired name
// `large_diff_remediation` for one more release (reportedChatModeOf), so both
// are accepted until then.
const chatModeSchema = z.enum(["agent", "workspace_remediation", "large_diff_remediation"]);
const r5dctlScheduleTimingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("delay"), delay: z.string().trim().min(1) }).strict(),
  z.object({ kind: z.literal("once"), at: z.string().trim().min(1) }).strict(),
  z.object({ kind: z.literal("cron"), expression: z.string().trim().min(1), timezone: z.string().trim().min(1) }).strict(),
]);
// A schedule's model: the model ID, options and provider it was created
// with, resolved once; without a model, each occurrence runs on its branch's
// default model (with the options that were given).
const r5dctlScheduleSchema = z.object({
  id: z.string(), projectId: z.string(), projectPath: z.string(), worker: z.string(), worktree: z.string(),
  model: z.string().optional(), ...modelRunOptionFields, provider: z.string().optional(), prompt: z.string(), parentSessionId: z.string().optional(),
  // `paused` while its branch is archived.
  timing: r5dctlScheduleTimingSchema, timezone: z.string(), status: z.enum(["active", "paused", "completed", "failed", "removed"]),
  nextRunAt: z.string().nullable(), lastRunAt: z.string().nullable(), lastResult: z.string().nullable(),
  lastSessionId: z.string().nullable(), createdAt: z.string(),
  // In a team's own project: the member whose models its chats run on; null once they left the team or removed the model.
  worksFor: z.object({ name: z.string(), handle: z.string() }).nullable().optional(),
});

// Work queues (`otti queue`): an account's named queues of jobs. A job is a turn that wakes a session with an
// optional message (`wake`) or starts a session from a prompt (`start`); one job of a queue is in progress at a time,
// and it ends only when someone marks it done, which hands the queue to the next job.
const workQueueActorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user") }),
  z.object({ kind: z.literal("agent"), sessionId: z.string(), sessionName: z.string().optional() }),
  z.object({ kind: z.literal("platform") }),
]);
// A job's lease: whole seconds, 1 minute to 24 hours (a shorter one counts as a minute).
const workQueueTtlSchema = z.number().int().min(1).max(86_400);
const workQueueNameSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/, "A queue's name is 1 to 40 lowercase letters, digits and hyphens, starting and ending with a letter or digit");
// Where a waiting job goes in line: a job number names another waiting job of the same queue.
const workQueuePlacementSchema = z.discriminatedUnion("at", [
  z.object({ at: z.literal("front") }).strict(),
  z.object({ at: z.literal("back") }).strict(),
  z.object({ at: z.literal("ahead"), job: z.number().int().positive() }).strict(),
  z.object({ at: z.literal("behind"), job: z.number().int().positive() }).strict(),
]);
const workQueueJobSchema = z.object({
  id: z.string(), ref: z.string(), queue: z.string(), number: z.number().int(),
  state: z.enum(["waiting", "in_progress", "done", "removed"]),
  note: z.string(),
  // 1 for the next waiting job; null once it is no longer waiting.
  position: z.number().int().nullable(),
  kind: z.enum(["wake", "start"]),
  // The session a wake job wakes, or the session a start job starts (reserved when it was added).
  sessionId: z.string(), sessionName: z.string().nullable(),
  message: z.string().nullable(), messageKind: z.enum(AGENT_MESSAGE_KINDS).nullable(),
  start: z.object({
    projectId: z.string(), projectPath: z.string(), worker: z.string(), worktree: z.string(),
    model: z.string().optional(), ...modelRunOptionFields, provider: z.string().optional(), parentSessionId: z.string().optional(),
    prompt: z.string(),
  }).nullable(),
  ttlSeconds: z.number().int(),
  addedAt: z.string(), addedBy: workQueueActorSchema,
  startedAt: z.string().nullable(), renewedAt: z.string().nullable(), expiresAt: z.string().nullable(),
  // In progress past its lease: it still holds its queue.
  overdue: z.boolean(),
  turn: z.object({ deliveredAt: z.string().nullable(), result: z.string().nullable() }).nullable(),
  lastError: z.string().nullable(), retryAt: z.string().nullable(),
  // Why a waiting job can't come in progress now: it keeps its place, and the next job that can goes first.
  blocker: z.object({
    reason: z.enum(["session_deleted", "session_archived", "session_stopped", "session_paused", "worker_offline", "worker_removed", "worktree_archived", "worktree_unavailable", "project_unavailable", "retrying"]),
    detail: z.string(),
  }).nullable(),
  doneAt: z.string().nullable(), doneBy: workQueueActorSchema.nullable(), doneNote: z.string().nullable(),
  removedAt: z.string().nullable(), removedBy: workQueueActorSchema.nullable(), removedReason: z.string().nullable(),
  history: z.array(z.object({ at: z.string(), action: z.string(), by: workQueueActorSchema.optional(), note: z.string().optional() })),
});
const workQueueSchema = z.object({
  id: z.string(), name: z.string(), note: z.string().nullable(), ttlSeconds: z.number().int(),
  createdAt: z.string(), createdBy: workQueueActorSchema,
  inProgress: workQueueJobSchema.nullable(),
  waiting: z.array(workQueueJobSchema),
  // The latest jobs marked done or removed, newest first.
  finished: z.array(workQueueJobSchema),
  finishedCount: z.number().int(),
});
const workQueueErrors = {
  [Status.BadRequest]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string() }),
  [Status.NotFound]: z.object({ error: z.string() }), [Status.Conflict]: z.object({ error: z.string() }),
};
const workQueueJobParams = z.object({ queue: z.string(), number: z.string().regex(/^[1-9][0-9]{0,9}$/) });

/** The folders of the user's sidebar, each parent's in their order, and the projects in them: a project of the user's by
 * its ID, a team project by its key in the list (`repo:<repository key>`). A folder is at the top level of the list, in a
 * folder (`parentId`) or in a project (`projectId`, which the folders in such a folder have too). Which folder a chat is
 * in is on the chat, in the list. */
const sidebarFoldersShape = {
  folders: z.array(z.object({
    id: z.string(),
    name: z.string(),
    // What the user chose of its icon: a color by its name, and an emoji in the folder's place. Null: automatic.
    icon: z.object({ color: z.string().optional(), emoji: z.string().optional() }).nullable(),
    parentId: z.string().nullable(),
    projectId: z.string().nullable(),
  })),
  projects: z.array(z.object({ projectId: z.string(), folderId: z.string() })),
};
/** What a request moved: each chat by its main session, with the folder it was in (null: none), without those that were
 * there already. `missing`: the chats it named that are gone, or that the user can't see. */
const sidebarFolderMoved = { moved: z.array(z.object({ id: z.string(), from: z.string().nullable() })), missing: z.array(z.string()) };
const sidebarFolderIconInput = z.object({ color: z.enum(ICON_COLORS).optional(), emoji: z.string().max(100).optional() }).strict();
const sidebarFolderParentInput = z.union([z.object({ folderId: z.string().min(1).max(100) }).strict(), z.object({ projectId: z.string().min(1).max(300) }).strict(), z.null()]);
const sidebarFolderItems = {
  // Chats by any of their sessions: the whole conversation goes.
  chats: z.array(z.string().min(1).max(200)).max(FOLDER_MOVE_MAX).optional(),
  // Projects of the user's by ID or slug, and team projects by their keys in the list.
  projects: z.array(z.string().min(1).max(1000)).max(FOLDER_MOVE_MAX).optional(),
};
/** The sections of the user's own sidebar (shared/sidebar-sections.ts), and what stands after them. */
const namedSectionsSchema = z.object({
  sections: z.array(z.object({ id: z.string(), name: z.string(), rule: z.string() })),
  rest: z.object({ by: z.enum(["project", "time"]), name: z.string() }).nullable(),
});
/** The same as a request brings them: a section without an ID gets one from its name, and what is left is called
 * "Everything else" without a name. The server says what is wrong with a name or a rule, or with too many: these limits
 * are far above its own. */
const namedSectionsInput = z.object({
  sections: z.array(z.object({ id: z.string().max(100).optional(), name: z.string().max(1000), rule: z.string().max(10_000) })).max(1000),
  rest: z.object({ by: z.enum(["project", "time"]), name: z.string().max(1000).optional() }).nullable(),
});
const sidebarSectionsShape = {
  sections: namedSectionsSchema.nullable(),
  before: namedSectionsSchema.nullable(),
  initial: namedSectionsSchema,
  inbox: namedSectionsSchema,
  chats: z.record(z.string(), z.number().int().nonnegative()),
  taken: z.array(z.string()),
  inNames: z.record(z.string(), z.array(z.string())),
};
/** When the user's day began, for `today` in a rule; without it, the day in UTC. */
const sidebarSectionsQuery = z.object({ today: z.string().datetime({ offset: true }).optional() });
const sidebarFolderErrors = {
  [Status.BadRequest]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string() }),
  [Status.NotFound]: z.object({ error: z.string() }), [Status.Conflict]: z.object({ error: z.string() }),
};
/** What the folders hold, as `otti folder list` shows it. A `chatCount` is of the chats in a folder or a project itself, a
 * teammate's among them, not of those in its folders and projects. */
const folderContentsSchema = z.object({
  // Each folder before those in it. `path`: the names of the folders around it and its own, after its project's slug.
  folders: z.array(sidebarFoldersShape.folders.element.extend({
    path: z.string(),
    projectPath: z.string().nullable(),
    chatCount: z.number().int().nonnegative(),
    // With `chats=true`, the latest first; each by its main session, a teammate's with whose it is.
    chats: z.array(z.object({
      id: z.string(), name: z.string().nullable(), projectId: z.string().nullable(), projectPath: z.string().nullable(), branchName: z.string().nullable(),
      lastActivityAt: z.string(), owner: z.object({ handle: z.string() }).optional(),
    })).optional(),
  })),
  // The projects that are in a folder or have folders.
  projects: z.array(z.object({ projectId: z.string(), projectPath: z.string(), folderId: z.string().nullable(), chatCount: z.number().int().nonnegative() })),
  // The user's own chats that are in no folder themselves; absent with `within`.
  chatsInNoFolder: z.number().int().nonnegative().optional(),
});
/** The folder of the reader's sidebar a chat is in, as otti lists it. */
const chatFolderSchema = z.object({ id: z.string(), name: z.string(), path: z.string() });

const sessionTargetSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("project"),
    projectId: z.string(),
    branchName: z.string(),
  }),
  z.object({
    type: z.literal("workspace"),
    ownerUserId: z.string(),
    rootProfile: z.enum(["visible_projects", "canonical_sync"]),
  }),
]);

// Tool result schema for conversation nodes
const toolResultSchema = z.object({
  toolCallId: z.string(),
  toolError: z.string().optional(),
  cancellation: z
    .object({
      code: z.enum(["workspace_paused", "remediation_completed", "historical_incomplete_batch", "user_cancelled"]),
      message: z.string(),
    })
    .optional(),
  notStarted: z.literal(true).optional(),
  result: z.any().optional(),
});

// Response error schema
const responseErrorSchema = z.object({
  type: z.enum(["rate_limit", "api_error", "tool_error"]),
  message: z.string(),
  code: z.string().optional(),
  requestId: z.string().optional(),
});

// ResponseNode schema - a single node in the conversation tree
const responseNodeSchema = z.object({
  id: z.string(),
  parent: z.string().nullable(),
  role: z.enum(["user", "assistant", "tool_result"]),
  content: z.string(),
  timestamp: z.string(),
  toolCalls: z.array(z.any()).optional(),
  toolResults: z.array(toolResultSchema).optional(),
  error: responseErrorSchema.optional(),
  // Extended thinking fields
  thinking: z.string().optional(),
  signature: z.string().optional(),
  // Q&A fields
  pendingQuestions: z.array(aiQuestionSchema).optional(),
  userAnswers: z.array(userAnswerSchema).optional(),
  workspaceStartCommitHash: z.string().optional(),
  // Mode context
  mode: chatModeSchema,
});

// File schema for project state
const projectFileSchema = z.object({
  name: z.string(),
  content: z.string(),
  section: z.enum(["frontend", "shared", "backend"]),
  readonly: z.boolean().optional(),
  hidden: z.boolean().optional(),
  language: z.string().optional(),
});

// The git provider of a project's identifying remote (shared/git-providers.ts):
// `ssh` (an SSH remote on any git host, reached with
// an r5d-generated key) or `github` (a github.com repository, reached with the
// account's GitHub connection).
const repositoryProviderSchema = gitProviderIdSchema;
const repositoryConnectionStatusSchema = z.enum(["connecting", "active", "invalid", "disconnected"]);
const repositoryConnectionSummarySchema = z.object({
  connected: z.boolean(),
  provider: repositoryProviderSchema.nullable(),
  status: repositoryConnectionStatusSchema,
});
// Where a new branch starts: another r5d branch of the project, or a branch of
// the project's identifying remote (`origin/<branchName>`, fetched when the
// branch is created; such a branch always starts `clean`). With
// `pullRequest`, a review's head instead (a fork's pull request, GitHub's
// `refs/pull/<n>/head`; `branchName` names it `pull/<n>/head`), which starts a
// branch of another name in the project's repository.
const worktreeSourceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("worktree"), branchName: z.string().min(1) }),
  z.object({ type: z.literal("remote"), branchName: z.string().min(1), pullRequest: z.number().int().positive().optional() }),
]);
// `carry` copies the source checkout's uncommitted changes into the new
// worktree; `clean` checks out the source branch's current commit only.
const projectWorktreeWorkingTreeModeSchema = z.enum(PROJECT_WORKTREE_WORKING_TREE_MODES);
// Workspace operations run in the request and answer with their outcome
// (workspace sync engine). `wait` says what happens when a
// precondition that clears by itself does not hold (a conversation still
// runs, a worker is offline or stopped for remediation, storage restarts):
// false refuses at once with the reason, true waits for it. Without it the
// credential decides: a person's is refused at once, an agent's token (a
// `product:worker:` scope) waits.
const operationWaitSchema = z.boolean().optional();
const operationWaitQuerySchema = z.object({ wait: z.enum(["true", "false"]).optional() });
const operationConditionSchema = z.object({ kind: z.enum(["sessions_idle", "worker_ready", "storage_reachable", "source_synchronized", "creation_undone", "release_handover"]), message: z.string() });
// An agent's wait outlasted its budget (the HTTP edge's response limit, its
// tool budget): the operation runs as soon as its condition clears, and its
// outcome reaches the agent's session as a wake (wake_reason
// operation_completed). `GET /otti/operations/:operationId` waits for it
// too; repeating the request continues the same operation.
const operationQueuedSchema = z.object({
  status: z.literal("queued"),
  operationId: z.string(),
  condition: operationConditionSchema,
  message: z.string(),
});
const operationWaiterStatusSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("waiting"), operationId: z.string(), condition: z.object({ kind: z.string(), message: z.string() }) }),
  z.object({ status: z.literal("completed"), operationId: z.string(), result: z.unknown() }),
  z.object({ status: z.literal("failed"), operationId: z.string(), error: z.string(), code: z.string().optional() }),
]);
// What an unfinished deletion attempt left of the branch, in the order a
// deletion removes it: its history in the project's store, its checkout folder
// in the synchronized workspace, the branch with its chats.
const projectBranchDeletionRemainsSchema = z.array(z.enum(["history", "checkout", "branch"]));
// Durable deletion state of one branch incarnation; a row disappears once its
// deletion completes, so only pending and failed are ever listed.
const projectBranchDeletionStateSchema = z.object({
  status: z.enum(["pending", "failed"]),
  workerLabel: z.string(),
  requestedAt: z.string(),
  updatedAt: z.string(),
  attempts: z.number(),
  // Who asked for the deletion: an agent session's
  // ID or `user:<id>`; absent on older deletions.
  requester: z.string().optional(),
  retryReason: z.string().optional(),
  error: z.string().optional(),
  failedAt: z.string().optional(),
  remaining: projectBranchDeletionRemainsSchema.optional(),
});
// Status of a deletion keyed by the branch incarnation that was selected.
// `completed` also answers an id that no longer exists, whatever a same-name
// replacement branch is doing; for a completed deletion, `branchName` and
// `requester` come from the tombstones of the conversations it deleted,
// null and absent when it deleted none.
const projectBranchDeletionStatusSchema = z.object({
  branchId: z.string(),
  branchName: z.string().nullable(),
  status: z.enum(["pending", "failed", "completed"]),
  workerLabel: z.string().optional(),
  requestedAt: z.string().optional(),
  updatedAt: z.string().optional(),
  attempts: z.number().optional(),
  requester: z.string().optional(),
  retryReason: z.string().optional(),
  error: z.string().optional(),
  failedAt: z.string().optional(),
  remaining: projectBranchDeletionRemainsSchema.optional(),
});
// Deleting branches: one request names the selected incarnations of a
// project's branches, so a same-name replacement is never deleted for them.
// Deleting one branch is a selection of one.
const projectBranchDeletionsRequestSchema = z.object({
  branches: z
    .array(z.object({ branchName: z.string().min(1), branchId: z.string().min(1) }))
    .min(1)
    .max(100)
    .refine((branches) => new Set(branches.map((branch) => branch.branchId)).size === branches.length, "Each branch may be named once"),
  wait: operationWaitSchema,
});
// The answer for each requested branch, in request order. The deletion runs
// in the request: `deleted` (also when the incarnation was already gone), with
// the conversations it deleted; `refused`: left as it was, with the reason
// and its code (the primary branch, the caller's own conversation's branch, a
// running conversation for a person, a pending worker switch or launch);
// `failed`: a storage step failed, with what remains of the branch, and the
// deletion repeats what remains when it is requested again; `queued`: an
// agent's wait for a conversation of the branch to stop outlasted the
// request, and the deletion runs when it stops (operationQueuedSchema);
// `pending`: another request deletes it and had not finished when this one
// stopped waiting for it.
const projectBranchDeletionResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("deleted"), branchId: z.string(), branchName: z.string(), sessionIds: z.array(z.string()) }),
  z.object({ status: z.literal("refused"), branchId: z.string(), branchName: z.string(), error: z.string(), code: z.string().optional() }),
  z.object({ status: z.literal("failed"), branchId: z.string(), branchName: z.string(), error: z.string(), remaining: projectBranchDeletionRemainsSchema.optional() }),
  z.object({ status: z.literal("queued"), branchId: z.string(), branchName: z.string(), operationId: z.string(), condition: operationConditionSchema, message: z.string() }),
  z.object({ status: z.literal("pending"), branchId: z.string(), branchName: z.string(), error: z.string() }),
]);
const projectBranchDeletionsResponseSchema = z.object({ results: z.array(projectBranchDeletionResultSchema) });
// The acceptance could not be confirmed in time; it may still have landed. The
// branches' deletion states (the branch list) say which deletions are pending.
// `code`: the reason, such as operation_continues (the deletions were recorded
// and continue on a new release). A 503 that changed nothing
// (storage_unavailable, storage_busy, server_handover) is a plain refusal
// without `status`.
const projectBranchDeletionsBusySchema = z.object({ error: z.string(), code: z.string().optional(), status: z.literal("unknown").optional() });
const projectBranchSummarySchema = z.object({
  // The branch incarnation; deletion status and acceptance are keyed by it.
  id: z.string(),
  branchName: z.string(),
  sourceBranchName: z.string().nullable(),
  // When this incarnation was created: the sidebar sorts a branch without
  // chats by it.
  createdAt: z.string(),
  // Latest visible chat activity, independent of checkout/Git metadata updates.
  lastSessionAt: z.string().nullable(),
  // Visible sessions on this branch (matching the project's branch list SQL),
  // and how many of them are sub-agents; the others are chats.
  sessionCount: z.number(),
  subagentCount: z.number(),
  // Where the branch is in its life (deleting, archiving, a deletion that failed, else live).
  lifecycle: branchLifecycleSchema,
  // The branch's stored state: primary flag, merged,
  // own work, remote and review, computed when heads change.
  state: branchStateSchema,
  deletion: projectBranchDeletionStateSchema.nullable(),
});
// An archived branch: no checkout on any worker; its
// synchronized files are an archive record of the account's workspace store,
// its commits stay in the project's history store (its ref at `head`), its
// conversations are read-only. Its name stays reserved until it is
// unarchived or deleted. `files` and `bytes` are its synchronized files when
// archived, by path: the checkout that left every worker. What the limits
// count of it is each file once: the workspace's account and archive
// totals (Settings → Usage) say what the archive quota counts.
const archivedBranchSchema = z.object({
  id: z.string(),
  branchName: z.string(),
  sourceBranchName: z.string().nullable(),
  createdAt: z.string(),
  archivedAt: z.string(),
  // The person (`user:<id>`) or agent session that archived it, and the person's name.
  archivedBy: z.string(),
  archivedByName: z.string().optional(),
  // Archived with its project: unarchiving the project restores it.
  withProject: z.boolean(),
  files: z.number(),
  bytes: z.number(),
  head: z.string().nullable(),
  restoring: z.boolean(),
  deleting: z.boolean(),
  sessionCount: z.number().optional(),
  // How many of its sessions are sub-agents (a project's branch list).
  subagentCount: z.number().optional(),
  lastSessionAt: z.string().nullable().optional(),
});
// Archiving branches: one request names the selected incarnations of a
// project's branches (1–100), as a deletion does; `wait` as for deletion.
const projectBranchArchivesRequestSchema = projectBranchDeletionsRequestSchema;
// The answer for each requested branch, in request order: `archived` (also
// when it already was), with its checkout's files and bytes by path; `refused`, left as
// it was, with the reason and its code (the primary branch, the caller's own
// conversation's branch, a running conversation for a person, the archive
// quota, storage needing an upgrade); `failed`: a step did not finish, and it
// finishes when the project is next used or the request is repeated;
// `queued`: an agent's wait for a conversation to stop outlasted the request.
const projectBranchArchiveResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("archived"), branchId: z.string(), branchName: z.string(), files: z.number(), bytes: z.number() }),
  z.object({ status: z.literal("refused"), branchId: z.string(), branchName: z.string(), error: z.string(), code: z.string().optional() }),
  z.object({ status: z.literal("failed"), branchId: z.string(), branchName: z.string(), error: z.string() }),
  z.object({ status: z.literal("queued"), branchId: z.string(), branchName: z.string(), operationId: z.string(), condition: operationConditionSchema, message: z.string() }),
]);
const projectBranchArchivesResponseSchema = z.object({ results: z.array(projectBranchArchiveResultSchema) });
// A process still running in a branch's checkout. Archiving deletes the
// checkout on every worker, and that stops every process started there, as a
// branch deletion does. `stale`: the last state a worker that is not
// connected reported; it stops the process when it reconnects.
const archivePreviewProcessSchema = z.object({
  runId: z.string(),
  sessionId: z.string(),
  sessionName: z.string().optional(),
  workerLabel: z.string(),
  command: z.string(),
  description: ShellDescription.optional(),
  stale: z.boolean(),
});
// What archiving each branch would do, changing nothing: whether it is
// refused (and why), what it would wait for, its files and bytes as storage
// holds them now, its conversations, the schedules that would pause and the
// processes it would stop; and the workers that are not connected, which lose
// what they never synchronized when they reconnect (an archive waits for no
// worker: it takes the files as the server holds them).
const projectBranchArchivePreviewSchema = z.object({
  branches: z.array(z.object({
    branchId: z.string(),
    branchName: z.string(),
    refusal: z.object({ error: z.string(), code: z.string() }).nullable(),
    waitsFor: z.string().nullable(),
    files: z.number().nullable(),
    bytes: z.number().nullable(),
    // What only this branch's checkout holds, each file once: what archiving it alone takes out of the
    // workspace's limits and adds to the archive quota; null until storage has measured the account.
    own: z.object({ files: z.number(), bytes: z.number() }).nullable().optional(),
    // Its visible sessions, and how many of them are sub-agents; the others are chats.
    sessions: z.number(),
    subagents: z.number(),
    schedules: z.number(),
    processes: z.array(archivePreviewProcessSchema),
    // The user's teams that read sessions on the branch, with how many they read (`subagents` of them sub-agents) and
    // whether the branch is archived for the team already: the dialog's "Also archive it for <team>" (an owner's
    // own branch archive is theirs alone, and the team gets it only when they tick the team).
    teams: z.array(z.object({ team: z.object({ slug: z.string(), name: z.string() }), sessions: z.number().int().nonnegative(), subagents: z.number().int().nonnegative(), archived: z.boolean() })),
  })),
  // What only the requested branches' checkouts hold, all of them together, each file once: what archiving
  // them takes out of the workspace's limits and adds to the archive quota (as the workspace is now); null until
  // storage has measured the account. A file two of them share is in neither's `own`, but in this.
  own: z.object({ files: z.number(), bytes: z.number() }).nullable().optional(),
  offlineWorkers: z.array(z.string()),
  // `usedBytes`: what counts toward the quota (`counted`: the files only archived branches keep, each once, once
  // storage has measured the account; else the archived branches' files by path).
  quota: z.object({ usedBytes: z.number().nullable(), maxBytes: z.number(), counted: z.enum(["distinct", "path"]).optional() }),
  // The project's key in team paths (its identifying remote, or ~<owner>/<project>): what "Also archive it for
  // <team>" names the branch by (archiveTeamBranch).
  repositoryKey: z.string(),
});
// Unarchiving branches: their archived incarnations (ids from the archived list).
const projectBranchRestoresRequestSchema = z.object({
  branches: projectBranchDeletionsRequestSchema.shape.branches,
});
// `restored` names the new incarnation (a new id: workers see a new branch)
// and the memory folders left out because something was at their place;
// `refused`: the workspace limits, something at the checkout's directory, a
// live branch of that name; `failed`: repeat the request.
const projectBranchRestoreResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("restored"), branchId: z.string(), branchName: z.string(), restoredBranchId: z.string(), skipped: z.array(z.string()) }),
  z.object({ status: z.literal("refused"), branchId: z.string(), branchName: z.string(), error: z.string(), code: z.string().optional() }),
  z.object({ status: z.literal("failed"), branchId: z.string(), branchName: z.string(), error: z.string() }),
]);
const projectBranchRestoresResponseSchema = z.object({ results: z.array(projectBranchRestoreResultSchema) });
// Archiving a whole project (every branch, the primary one included).
const projectArchiveResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("archived"), branches: z.array(projectBranchArchiveResultSchema) }),
  z.object({ status: z.literal("refused"), error: z.string(), code: z.string(), branches: z.array(projectBranchArchiveResultSchema).optional() }),
  z.object({ status: z.literal("queued"), operationId: z.string(), condition: operationConditionSchema, message: z.string() }),
]);
// Unarchiving a project: its primary branch and the branches archived with
// it (`onlyPrimary`: the primary branch alone), plus any other archived
// branches named.
const projectUnarchiveRequestSchema = z.object({
  onlyPrimary: z.boolean().optional(),
  branches: z.array(z.object({ branchName: z.string().min(1), branchId: z.string().min(1) })).max(100).optional(),
});
const projectUnarchiveResponseSchema = z.object({
  status: z.enum(["restored", "refused"]),
  error: z.string().optional(),
  code: z.string().optional(),
  branches: z.array(projectBranchRestoreResultSchema),
});
// A directory of a branch's files as the server holds them (live: the
// current snapshot; archived: its archive record), one page.
const branchFilesListSchema = z.object({
  path: z.string(),
  archived: z.boolean(),
  entries: z.array(z.object({ name: z.string(), type: z.enum(["file", "directory", "symlink"]), size: z.number().nullable() })),
  next: z.string().nullable(),
});
const branchFileContentSchema = z.object({
  path: z.string(),
  archived: z.boolean(),
  size: z.number(),
  // UTF-8 text, or base64 for a file that is not text.
  encoding: z.enum(["utf8", "base64"]),
  content: z.string(),
  truncated: z.boolean(),
});
// A branch creation. It runs in the request and answers with the
// ready branch; `provisioning` only lists a creation another request is still
// running (the branch list's `creations`). Every worker receives the new
// branch's files and installs its checkout by itself.
const projectBranchCreationResponseSchema = z.object({
  id: z.string(),
  branchName: z.string(),
  source: worktreeSourceSchema,
  workingTree: projectWorktreeWorkingTreeModeSchema,
  status: z.enum(["provisioning", "ready"]),
  baselineCommitHash: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  readyAt: z.string().optional(),
  sessionPath: z.string(),
  // Tracked files over the file limit (128 MiB) the new checkout left to Git:
  // never synchronized; each worker restores its own copy from the checkout.
  leftToGit: z.object({ count: z.number().int().positive(), files: z.array(z.object({ path: z.string(), size: z.number().int().positive() })).max(1000) }).optional(),
  // A creation still running: the step it runs and since when. A remote branch's import fetches it (`fetch`)
  // and stores its history (`store`, with the history's bytes); a creation on a worker has the worker prepare it
  // (`prepare`); then its checkout is made (`checkout`), or waits for storage, which was busy (`wait`).
  progress: z.object({ step: z.enum(["fetch", "store", "prepare", "checkout", "wait"]), since: z.string(), bytes: z.number().int().nonnegative().optional() }).optional(),
});

const repositoryCandidateSchema = z.object({
  id: z.string(),
  owner: z.string(),
  name: z.string(),
  fullName: z.string(),
  defaultBranch: z.string().nullable(),
  cloneUrl: z.string(),
  webUrl: z.string().nullable(),
  permissions: z.enum(["read", "write", "admin", "unknown"]),
});

// The project's identifying remote: its URL as entered, its normalized
// identity (unique per user) and the provider's own repository ID.
// A repository as a check of a provider-backed remote found it: the
// provider's ID of it, its `owner/name` and its clone URL, as the provider has
// them now.
const matchedRepositorySchema = z.object({ id: z.string(), fullName: z.string(), url: z.string() });
// Whether a provider-backed remote's URL and its repository ID still lead to
// one repository, when they don't: `renamed`, the repository has another name now and the
// URL still leads to it (Sync takes the new name); `split`, the URL leads to
// another repository (`atUrl`) or to none the account can see (`atUrl` null),
// or the repository with the ID is gone (`byId` null). While split, nothing is
// read by the ID: syncProjectRepository's `use` chooses one of the two.
const repositoryMatchSchema = z.object({
  state: z.enum(["renamed", "split"]),
  since: z.string(),
  byId: matchedRepositorySchema.nullable(),
  atUrl: matchedRepositorySchema.nullable(),
});
const projectRepositoryConnectionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  provider: repositoryProviderSchema,
  status: z.enum(["connecting", "active", "invalid"]),
  transitionId: z.string().nullable(),
  url: z.string(),
  identity: z.string(),
  // The provider's id of the repository, which survives renames (GitHub's numeric repository ID); null for SSH
  // remotes, which match on identity alone.
  providerRepoId: z.string().nullable(),
  defaultBranch: z.string(),
  invalidReason: z.string().nullable(),
  // SSH remotes: whether the project's own deploy key or the account key for
  // the host is used (null for another provider's remote, or before a key is chosen).
  sshKey: z.enum(["deploy", "account"]).nullable(),
  // Provider-backed remotes (GitHub): how the URL and the repository ID part, or
  // null while they lead to one repository (and before the first check). Absent
  // from a connection a connect request answers.
  repositoryMatch: repositoryMatchSchema.nullable().optional(),
});

// SSH remotes and account SSH keys. A key as the API shows it: never
// the private key, which no API returns.
const gitSshKeySchema = z.object({
  id: z.string(),
  publicKey: z.string(),
  fingerprint: z.string(),
  createdAt: z.string(),
  // The latest successful use r5d observed (Check access, import, Pull, Push).
  lastUsedAt: z.string().nullable(),
});
// The host key r5d pins for a host. `published`: github.com, gitlab.com and
// bitbucket.org, pinned without asking; `confirmed`: confirmed by the user.
// `observed` is a key the host presented that is not pinned (the first one,
// or a changed one) for the user to confirm.
const gitSshHostKeySchema = z.object({
  host: z.string(),
  port: z.number().int(),
  source: z.enum(["published", "confirmed"]).nullable(),
  fingerprints: z.array(z.string()),
  confirmedAt: z.string().nullable(),
  observed: z.object({ fingerprint: z.string(), observedAt: z.string() }).nullable(),
});
const remoteAccessResultSchema = z.object({ ok: z.boolean(), message: z.string().nullable() });
// Where ssh connects for a host with an alias: a host name or an IP address,
// and its port (ssh's HostName and Port).
const sshConnectSchema = z.object({ host: z.string(), port: z.number().int() });
// An SSH host alias: remote URLs name
// `host` and `port`, and r5d connects to `hostName` at `hostPort` instead.
const gitHostAliasSchema = z.object({ host: z.string(), port: z.number().int(), hostName: z.string(), hostPort: z.number().int(), updatedAt: z.string() });
// Check access: read with `git ls-remote`, write with a dry-run push (null when
// read access failed, so write was not tested).
const remoteAccessCheckSchema = z.object({
  checkedAt: z.string(),
  keyFingerprint: z.string().nullable(),
  read: remoteAccessResultSchema,
  write: remoteAccessResultSchema.nullable(),
});
const projectSshRemoteSchema = z.object({
  host: z.string(),
  port: z.number().int(),
  path: z.string(),
  // The key the remote uses now; null before one is chosen.
  keyKind: z.enum(["deploy", "account"]).nullable(),
  // The project's own deploy key and a replacement waiting for Check access.
  deployKey: gitSshKeySchema.nullable(),
  pendingDeployKey: gitSshKeySchema.nullable(),
  // The account key for the remote's host (Settings → Git hosts), if any.
  accountKey: gitSshKeySchema.nullable(),
  hostKey: gitSshHostKeySchema,
  // Where r5d connects for the host when it has an alias (Settings → Git,
  // SSH host aliases), else null.
  connect: sshConnectSchema.nullable(),
  accessCheck: remoteAccessCheckSchema.nullable(),
});
// An HTTPS credential as the API shows it: its username and when it was saved
// and last used, never the token.
const httpsCredentialViewSchema = z.object({ username: z.string(), createdAt: z.string(), lastUsedAt: z.string().nullable() });
// An HTTPS remote: where it is, the
// credential it uses and the last Check access.
const projectHttpsRemoteSchema = z.object({
  host: z.string(),
  port: z.number().int(),
  path: z.string(),
  // The credential the remote uses: its project's own (`project`), else the
  // account's for its host (`account`, Settings → Git, HTTPS hosts); null for
  // none (a public repository).
  credential: httpsCredentialViewSchema.extend({ source: z.enum(["project", "account"]) }).nullable(),
  // The account's credential for the remote's host, if any.
  accountCredential: httpsCredentialViewSchema.nullable(),
  accessCheck: remoteAccessCheckSchema.nullable(),
});
// An account HTTPS credential for one git host (Settings → Git, HTTPS hosts),
// with the projects whose HTTPS remote there has no credential of its own.
const gitHttpsHostSchema = httpsCredentialViewSchema.extend({
  host: z.string(),
  port: z.number().int(),
  projects: z.array(z.object({ id: z.string(), slug: z.string(), url: z.string() })),
});
// Where a running import of a project's remote is (packages/r5d-api/src/import-progress.ts): its step (fetch,
// prepare, upload, store, checkout), since when, what git says the step does (`phase`), how much of it is done
// (`percent`) and, fetching, the bytes received so far, or uploading and storing, the history's size (`bytes`).
const importProgressSchema = z.object({
  step: z.enum(IMPORT_STEPS),
  since: z.string(),
  phase: z.enum(IMPORT_PHASES).optional(),
  percent: z.number().min(0).max(100).optional(),
  bytes: z.number().nonnegative().optional(),
});
// A project's identifying remote with what its settings show.
const projectRepositoryViewSchema = z.object({
  connected: z.boolean(),
  // The project has its first branch: imported from its remote, or for a
  // project without one, its initial commit.
  initialized: z.boolean(),
  // An import of the remote runs now (its lease is held). A connection still
  // `connecting` whose import has started (`transitionId`) and that none runs
  // was interrupted: by a failure a retry may fix (`invalidReason`: the host
  // or the network didn't answer), or by a server that stopped meanwhile.
  // retryProjectRepositoryImport starts it again.
  importRunning: z.boolean(),
  // Where the running import is; null while none runs (and for a moment after one starts, before its first step).
  importProgress: importProgressSchema.nullable(),
  connection: projectRepositoryConnectionSchema.nullable(),
  ssh: projectSshRemoteSchema.nullable(),
  https: projectHttpsRemoteSchema.nullable(),
});
// How a project gets its identifying remote: none, an SSH
// remote on any git host with an r5d-generated key (`deploy`: the project's
// own; `account`: the user's key for the host from Settings → Git hosts), an
// HTTPS remote on any git host with the username and access token entered
// here (neither for a public repository), or a repository of a provider's
// list (`repository`: GitHub's, by its id).
const projectRemoteInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("none") }),
  z.object({ type: z.literal("ssh"), url: z.string().trim().min(1).max(2048), key: z.enum(["deploy", "account"]) }),
  z.object({ type: z.literal("https"), url: z.string().trim().min(1).max(2048), username: z.string().max(256).optional(), token: z.string().max(4096).optional() }),
  z.object({ type: z.literal("repository"), provider: gitProviderIdSchema, repositoryId: z.string().trim().min(1).max(200) }),
]);
// An account SSH key for one git host (Settings → Git hosts).
const gitHostSchema = z.object({
  host: z.string(),
  port: z.number().int(),
  key: gitSshKeySchema,
  // A replacement waiting for Check access.
  pendingKey: gitSshKeySchema.nullable(),
  hostKey: gitSshHostKeySchema,
  // Where r5d connects for the host when it has an alias, else null.
  connect: sshConnectSchema.nullable(),
  // Projects whose SSH remote uses this key.
  projects: z.array(z.object({ id: z.string(), slug: z.string(), url: z.string() })),
});
const gitHostCheckSchema = z.object({
  checkedAt: z.string(),
  keyFingerprint: z.string(),
  // Authentication to the host, without a repository.
  login: remoteAccessResultSchema,
  // With a repository path: read and write access to it.
  repository: z.string().nullable(),
  read: remoteAccessResultSchema.nullable(),
  write: remoteAccessResultSchema.nullable(),
});
// A host key the user confirmed (Settings → Git, SSH host keys), with what
// connects to its host: the projects whose SSH remote URL names the host and
// port, whatever key they use, whether the account has a key for the host
// (Settings → Git hosts), and where r5d connects for it when it has an alias.
const gitSshHostKeyEntrySchema = gitSshHostKeySchema.extend({
  accountKey: z.boolean(),
  connect: sshConnectSchema.nullable(),
  projects: z.array(z.object({ id: z.string(), slug: z.string(), url: z.string() })),
});

const repositoryGitObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
const projectBranchRepositoryRemoteStateSchema = z.object({
  connectionId: z.string().nullable(),
  connectionGeneration: z.string().nullable(),
  mappedBranch: z.string(),
  exists: z.boolean().nullable(),
  head: repositoryGitObjectIdSchema.nullable(),
  ahead: z.number().int().nonnegative().nullable(),
  behind: z.number().int().nonnegative().nullable(),
  checkedAt: z.string(),
  error: z.string().nullable(),
});
const projectBranchRepositoryFileChangeSchema = z.object({
  path: z.string(),
  status: z.enum(["added", "modified", "deleted", "type_changed", "unmerged", "unknown"]),
  additions: z.number().int().nonnegative().nullable(),
  deletions: z.number().int().nonnegative().nullable(),
  binary: z.boolean(),
  // A Git repository of its own inside the checkout: no commit of this branch holds it, and no pull touches it.
  nested: z.literal(true).optional(),
});
const projectBranchRepositoryStateSchema = z.object({
  source: z.literal("server_synced"),
  branchId: z.string().min(1),
  mirrorHead: repositoryGitObjectIdSchema,
  workspaceHead: repositoryGitObjectIdSchema,
  stale: z.boolean(),
  treeHash: repositoryGitObjectIdSchema,
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  filesChanged: z.number().int().nonnegative(),
  filesTruncated: z.boolean(),
  files: z.array(projectBranchRepositoryFileChangeSchema),
  remote: projectBranchRepositoryRemoteStateSchema,
});
// A commit of a project's history. `branches`: the project's branches
// whose head it is.
const repositoryCommitSummarySchema = z.object({
  hash: repositoryGitObjectIdSchema,
  parents: z.array(repositoryGitObjectIdSchema),
  subject: z.string(),
  authorName: z.string(),
  authorEmail: z.string(),
  authoredAt: z.string(),
  committedAt: z.string(),
  branches: z.array(z.string()),
});
const projectBranchRepositoryCommitSchema = repositoryCommitSummarySchema.extend({
  status: z.enum(["pushed", "unpushed", "remote_only", "unknown"]),
});
// The branch's newest commits in topological order (children before their
// parents), as the Git page's graph draws them.
const projectBranchRepositoryHistorySchema = z.object({
  source: z.literal("server_synced"),
  branchId: z.string().min(1),
  mirrorHead: repositoryGitObjectIdSchema,
  remote: projectBranchRepositoryRemoteStateSchema,
  commits: z.array(projectBranchRepositoryCommitSchema),
  truncated: z.boolean(),
  maxCommits: z.number().int().positive(),
});
// A file one commit changes (against its first parent), or a comparison.
const repositoryRevisionFileChangeSchema = z.object({
  path: z.string(),
  // A renamed file's path before the change.
  previousPath: z.string().nullable(),
  status: z.enum(["added", "modified", "deleted", "renamed", "type_changed", "unknown"]),
  additions: z.number().int().nonnegative().nullable(),
  deletions: z.number().int().nonnegative().nullable(),
  binary: z.boolean(),
});
// `files` lists the first changed files in Git's order; the counts cover all
// of them. Lines are not counted (null) past a few thousand files.
const repositoryRevisionChangesShape = {
  files: z.array(repositoryRevisionFileChangeSchema),
  filesChanged: z.number().int().nonnegative(),
  additions: z.number().int().nonnegative().nullable(),
  deletions: z.number().int().nonnegative().nullable(),
  filesTruncated: z.boolean(),
};
const projectBranchRepositoryCommitDetailSchema = z.object({
  source: z.literal("server_synced"),
  branchId: z.string().min(1),
  commit: repositoryCommitSummarySchema.extend({
    message: z.string(),
    messageTruncated: z.boolean(),
    committerName: z.string(),
    committerEmail: z.string(),
  }),
  // What the files are compared with: the first parent; null for a root commit.
  comparedWith: repositoryGitObjectIdSchema.nullable(),
  ...repositoryRevisionChangesShape,
});
// The branch compared with another (`base`): the commits it has that base
// lacks, and its changes since the two diverged (their merge base).
const projectBranchRepositoryCompareSchema = z.object({
  source: z.literal("server_synced"),
  branchId: z.string().min(1),
  head: repositoryGitObjectIdSchema,
  base: z.object({ branch: z.string(), head: repositoryGitObjectIdSchema }),
  // Null when the branches share no history: the files then compare the two heads.
  mergeBase: repositoryGitObjectIdSchema.nullable(),
  ahead: z.number().int().nonnegative(),
  behind: z.number().int().nonnegative(),
  commits: z.array(repositoryCommitSummarySchema),
  commitsTruncated: z.boolean(),
  maxCommits: z.number().int().positive(),
  ...repositoryRevisionChangesShape,
});
const projectBranchRepositoryDiffSchema = z.object({
  source: z.literal("server_synced"),
  branchId: z.string().min(1),
  mirrorHead: repositoryGitObjectIdSchema,
  workspaceHead: repositoryGitObjectIdSchema,
  treeHash: repositoryGitObjectIdSchema,
  patch: z.string(),
  truncated: z.boolean(),
  maxBytes: z.number().int().positive(),
});
const projectBranchRepositoryFileDiffSideSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("missing"), objectType: z.null(), mode: z.null(), byteSize: z.null(), content: z.null() }),
  z.object({
    kind: z.literal("text"),
    objectType: z.literal("blob"),
    mode: z.string().regex(/^[0-7]{6}$/),
    byteSize: z.number().int().nonnegative(),
    content: z.string(),
  }),
  z.object({
    kind: z.literal("binary"),
    objectType: z.literal("blob"),
    mode: z.string().regex(/^[0-7]{6}$/),
    byteSize: z.number().int().nonnegative(),
    content: z.null(),
  }),
  z.object({
    kind: z.literal("oversized"),
    objectType: z.literal("blob"),
    mode: z.string().regex(/^[0-7]{6}$/),
    byteSize: z.number().int().nonnegative(),
    content: z.null(),
  }),
  z.object({
    kind: z.literal("unsupported"),
    objectType: z.enum(["tree", "commit"]),
    mode: z.string().regex(/^[0-7]{6}$/),
    byteSize: z.null(),
    content: z.null(),
  }),
]);
const projectBranchRepositoryFileDiffSchema = z.object({
  source: z.literal("server_synced"),
  branchId: z.string().min(1),
  mirrorHead: repositoryGitObjectIdSchema,
  workspaceHead: repositoryGitObjectIdSchema,
  treeHash: repositoryGitObjectIdSchema,
  path: z.string().min(1),
  status: z.enum(["added", "modified", "deleted", "type_changed", "unmerged", "unknown"]),
  original: projectBranchRepositoryFileDiffSideSchema,
  modified: projectBranchRepositoryFileDiffSideSchema,
  maxBytesPerSide: z.number().int().positive(),
});
// One file between two commits: `original` at `from` (`previousPath`
// for a renamed file; missing without `from`), `modified` at `to`.
const projectBranchRepositoryRevisionFileDiffSchema = z.object({
  source: z.literal("server_synced"),
  from: repositoryGitObjectIdSchema.nullable(),
  to: repositoryGitObjectIdSchema,
  path: z.string().min(1),
  previousPath: z.string().nullable(),
  original: projectBranchRepositoryFileDiffSideSchema,
  modified: projectBranchRepositoryFileDiffSideSchema,
  maxBytesPerSide: z.number().int().positive(),
});
// Commit and push of the Git page, carried out by the server. One operation
// per accepted intent; a commit that also pushes reports each phase's outcome
// separately.
export const repositoryGitOperationPhaseOutcomeSchema = z.object({
  status: z.enum(["pending", "running", "succeeded", "failed", "unknown", "skipped"]),
  head: repositoryGitObjectIdSchema.nullable(),
  unchanged: z.boolean().nullable(),
  message: z.string().nullable(),
  settledAt: z.string().nullable(),
});
export const repositoryGitOperationSchema = z.object({
  id: z.string(),
  requestId: z.string(),
  // Who asked for it; absent on older operations.
  requester: z.string().optional(),
  kind: z.enum(["commit", "push"]),
  status: z.enum(["pending", "running", "succeeded", "failed", "unknown"]),
  phase: z.enum(["queued", "committing", "pushing"]),
  // `remote`: confirming an interrupted push on the remote (GitHub, or an SSH remote's host).
  waitingFor: z.literal("remote").nullable(),
  blocking: z.boolean(),
  stalled: z.boolean(),
  stalledReason: z.string().nullable(),
  revision: z.number().int().nonnegative(),
  message: z.string(),
  target: repositoryPullTargetSchema,
  input: z.object({
    commitMessage: z.string().nullable(),
    push: z.boolean(),
    expectedMirrorHead: repositoryGitObjectIdSchema,
    expectedWorkspaceHead: repositoryGitObjectIdSchema,
    expectedTreeHash: repositoryGitObjectIdSchema.nullable(),
    expectedRemoteHead: repositoryGitObjectIdSchema.nullable(),
  }),
  commit: repositoryGitOperationPhaseOutcomeSchema.nullable(),
  push: repositoryGitOperationPhaseOutcomeSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  heartbeatAt: z.string(),
  completedAt: z.string().nullable(),
});
const repositoryGitOperationTargetBody = {
  requestId: z.string().min(1).max(128),
  expectedBranchId: z.string().min(1),
  expectedRemoteConnectionId: z.string().nullable(),
  expectedRemoteConnectionGeneration: z.string().nullable(),
  expectedRepositoryUrl: z.string().nullable(),
  expectedRemoteBranch: z.string().min(1),
  expectedMirrorHead: repositoryGitObjectIdSchema,
  expectedWorkspaceHead: repositoryGitObjectIdSchema,
  expectedRemoteHead: repositoryGitObjectIdSchema.nullable(),
};
export const startRepositoryGitOperationBodySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("commit"),
    message: z.string().trim().min(1).max(1000),
    push: z.boolean(),
    expectedTreeHash: repositoryGitObjectIdSchema,
    ...repositoryGitOperationTargetBody,
  }),
  z.object({ kind: z.literal("push"), ...repositoryGitOperationTargetBody }),
]);
export const repositoryGitOperationsSchema = z.object({
  target: repositoryPullTargetSchema,
  unavailableReason: z.string().nullable(),
  pushUnavailableReason: z.string().nullable(),
  operations: z.array(repositoryGitOperationSchema),
  latest: repositoryGitOperationSchema.nullable(),
  checkedAt: z.string(),
});


const workerActivitySchema = z.object({
  phase: z.enum(["starting", "recovering", "configuring", "syncing", "ready", "failed"]),
  operationId: z.string(),
  detail: z.string().optional(),
  completedBytes: z.number().int().nonnegative().optional(),
  totalBytes: z.number().int().nonnegative().optional(),
  completedItems: z.number().int().nonnegative().optional(),
  totalItems: z.number().int().nonnegative().optional(),
  updatedAt: z.string(),
});

export const automaticClientUpdateSchema = z.object({
  enabled: z.boolean(),
  state: z.enum(["disabled", "current", "downloading", "waiting", "failed"]),
  version: z.string().optional(),
}).nullable();

/** What a personal worker or browser runs. `reported`: the client's own
 * typed identity; `legacy`: read from the metadata an older client reports,
 * which never names its keeper or how its update policy was chosen. */
export const clientIdentityViewSchema = z.object({
  source: z.enum(["reported", "legacy"]),
  packageName: z.string().nullable(),
  packageVersion: z.string().nullable(),
  baseVersion: z.string().nullable(),
  sourceRevision: z.string().nullable(),
  keeper: z.object({
    version: z.string(),
    protocol: z.object({ min: z.number().int(), max: z.number().int() }),
    storeFormat: z.number().int().nullable(),
    adopted: z.boolean(),
    startedAt: z.string(),
    // False for an adopted keeper of another (older) release than the worker.
    matchesWorker: z.boolean(),
    // Earlier keepers beside it, newest first: each keeps the processes it runs until they end, while this one runs
    // every new command. `liveRuns` is null when unknown; `renewing` is false for one that doesn't answer the worker.
    predecessors: z.array(z.object({ version: z.string(), startedAt: z.string(), liveRuns: z.number().int().nullable(), renewing: z.boolean() })).optional(),
  }).nullable(),
  chromiumVersion: z.string().nullable(),
  updatePolicy: z.object({
    enabled: z.boolean(),
    state: z.enum(["disabled", "current", "downloading", "waiting", "failed"]),
    selectedVersion: z.string().nullable(),
    source: z.enum(["explicit", "saved", "default"]).nullable(),
    // The build a cutover asked the client to stage without
    // activating it; absent when none (expand-only).
    staged: z.object({
      cutoverId: z.string(),
      version: z.string(),
      state: z.enum(["downloading", "verified", "failed"]),
      verifiedAt: z.string().nullable(),
    }).nullable().optional(),
  }).nullable(),
  platform: z.string().nullable(),
  arch: z.string().nullable(),
  hostname: z.string().nullable(),
  // A worker's default shell for terminals and agent commands, and the shells
  // a request may name: bash, zsh, sh, and on a native Windows remote
  // pwsh, powershell and cmd. Null for browsers and workers that predate it
  // (their agent commands run in /bin/sh); expand-only, older servers omit it.
  shell: z.object({
    name: z.enum(["bash", "zsh", "sh", "pwsh", "powershell", "cmd"]),
    path: z.string(),
    source: z.enum(["option", "login", "default"]),
    fallback: z.object({ requested: z.string(), reason: z.enum(["unsupported", "missing", "sh"]) }).nullable(),
    available: z.object({
      bash: z.string().optional(),
      zsh: z.string().optional(),
      sh: z.string().optional(),
      pwsh: z.string().optional(),
      powershell: z.string().optional(),
      cmd: z.string().optional(),
    }),
  }).nullable().optional(),
  // How the client was started: `npx` from npx's cache, with the
  // registry npx installed it from (null: npm's default), or `package` for an
  // installed copy. Settings shows installs; clients npx started still
  // report it, and take no Update CLIs. `installer`: who installed the
  // command the client's PATH runs, Bun's global install or npm's, which its
  // manual update follows; absent when unknown. `command`: the front door that
  // started it (`otti-worker`, `otti-browser`), absent
  // for a client started by its own command. Null for clients that predate
  // reporting it; expand-only.
  launch: z.object({ method: z.enum(["npx", "package"]), registry: z.string().nullable(), installer: z.enum(["bun", "npm"]).optional(), command: z.string().optional() }).nullable().optional(),
  // The tools agents' commands find on a worker: the version of the git,
  // node and bun they run (null: none there, or it didn't answer), and what
  // `docker version` answered as the worker's user: `usable` with the
  // engine's version, `unusable` with why (`permission` on the socket, daemon
  // `not_running`, `not_responding` within 5 s, or another `error`, docker's
  // line in `detail`), or `missing` (no docker there). `searchPath`: agents
  // look where a terminal of the person's `shell` does, which the worker asked
  // when it started; `read` is false when that shell gave no answer. Absent on
  // Windows, where the remote's own Path serves, and from older workers, which
  // look in /usr/local/bin, /usr/bin and /bin. Null tools, meaning unknown
  // and never missing, for browsers, for workers that predate reporting them
  // and until a starting worker's first check finishes; expand-only, older
  // servers omit it.
  tools: z.object({
    git: z.string().nullable(),
    node: z.string().nullable(),
    bun: z.string().nullable(),
    docker: z.object({
      state: z.enum(["usable", "unusable", "missing"]),
      version: z.string().nullable(),
      reason: z.enum(["permission", "not_running", "not_responding", "error"]).nullable(),
      detail: z.string().nullable(),
    }),
    searchPath: z.object({ shell: z.string(), read: z.boolean() }).optional(),
    checkedAt: z.string(),
  }).nullable().optional(),
  // The Bun a worker process runs on: its version (`bun`) and its executable
  // (`path`), which need not be the Bun its agents' commands find
  // (`tools.bun`). Null for browsers and for workers that predate reporting
  // it; expand-only, older servers omit it.
  runtime: z.object({ bun: z.string(), path: z.string() }).nullable().optional(),
  // The life vest a worker runs under (every `r5d-worker start` is one):
  // its release, when it started (its clock), whether it can resume itself
  // when every process of its user is stopped (Linux), and its latest
  // revivals, oldest first: `stopped` (it resumed the worker and `processes`
  // processes in all), `exited` (the worker exited, with `exitCode` or
  // `signal`, and it started it again), `hung` (it stopped the hung worker,
  // `killed` when it had to, and started it again), `count` alike in a row.
  // Absent for browsers, for workers that predate reporting it and until a
  // starting worker has read its report; expand-only.
  lifeVest: z.object({
    version: z.string(),
    startedAt: z.string(),
    selfResume: z.boolean(),
    revivals: z.array(z.object({
      at: z.string(),
      reason: z.enum(["stopped", "exited", "hung"]),
      count: z.number().int(),
      processes: z.number().int().nullable(),
      exitCode: z.number().int().nullable(),
      signal: z.string().nullable(),
      killed: z.boolean().nullable(),
    })),
  }).optional(),
  // Which of the earlier names (r5d's) the client still uses, so that its
  // owner sees what is left to move with `otti-worker move`: where its state
  // is (`stateDirectory`), the paths it uses that carry them, each with what it
  // is (`kind`: root, installation, signIn, browserBase; a later client may
  // name others), and its launcher: the launcher's release (null when its
  // launch record names none) and the names its launch variables came under
  // (`earlier`: only the earlier ones, a launcher from an earlier release).
  // Null for clients that predate reporting it; expand-only.
  names: z.object({
    stateDirectory: z.string(),
    earlier: z.array(z.object({ kind: z.string(), path: z.string() })),
    launcher: z.object({ version: z.string().nullable(), variables: z.enum(["otti", "earlier", "none"]) }),
  }).nullable().optional(),
  capabilities: z.array(z.string()),
});
export type WorkerShellView = NonNullable<z.infer<typeof clientIdentityViewSchema>["shell"]>;
export type WorkerToolsView = NonNullable<z.infer<typeof clientIdentityViewSchema>["tools"]>;
export type WorkerRuntimeView = NonNullable<z.infer<typeof clientIdentityViewSchema>["runtime"]>;
export type LifeVestView = NonNullable<z.infer<typeof clientIdentityViewSchema>["lifeVest"]>;
export type ClientNamesView = NonNullable<z.infer<typeof clientIdentityViewSchema>["names"]>;

/** The outcome of a personal client's most recent update: `updated`
 * when a new process registered with another version (`automatic` when its
 * updater had selected that version), `failed` when its updater reported a
 * failed install (`attempts` counts retries of the same version). */
export const clientLastUpdateSchema = z.object({
  outcome: z.enum(["updated", "failed"]),
  at: z.string(),
  fromVersion: z.string().nullable(),
  toVersion: z.string().nullable(),
  automatic: z.boolean().nullable(),
  attempts: z.number().int().positive(),
});
/** A personal client against the server's declared client contract:
 * `current` runs the environment's client target, `behind` is accepted with an
 * update available, `update_required` is below the minimum and is refused new
 * work. `reasons` and `resolution` explain `update_required` (empty and null
 * otherwise): an automatic update in progress, Update CLIs, a manual install,
 * or a restart once the keeper's shells have ended. */
export const clientCompatibilitySchema = z.object({
  state: z.enum(["current", "behind", "update_required"]),
  reasons: z.array(z.object({ code: z.string(), message: z.string() })),
  resolution: z.enum(["automatic_update", "update_clis", "manual_update", "restart_when_idle"]).nullable(),
});
export type ClientCompatibilityView = z.infer<typeof clientCompatibilitySchema>;

/** What one account sees of a maintenance pause: the reason,
 * since when, its announced end, and what it holds for this account:
 * `everything`, `agents` (agent sessions only; terminals keep working) or the
 * listed `workers` of the account. Other accounts are never named. */
export const maintenanceViewSchema = z.object({
  pauseId: z.string(),
  reason: z.string(),
  since: z.string(),
  until: z.string().nullable(),
  affects: z.enum(["everything", "agents", "workers"]),
  workers: z.array(z.string()),
});
export type MaintenanceView = z.infer<typeof maintenanceViewSchema>;

/** Slots of one kind on a worker: how many run now, of how many. */
const workerSlotUsageSchema = z.object({ used: z.number().int().nonnegative(), total: z.number().int().nonnegative() });
/** What a worker runs at once. `commands` and `terminals` are its
 * keeper's lanes as the worker last reported them (`reportedAt`); null for a
 * worker that predates the report or has not reported yet. Agent commands of
 * every conversation on the worker share `commands`; terminals have their own. */
export const workerCapacitySchema = z.object({
  commands: workerSlotUsageSchema.nullable(),
  terminals: workerSlotUsageSchema.nullable(),
  // The owner's choice of command slots (Settings → Workers, r5dctl); null: the default.
  configuredCommandSlots: z.number().int().positive().nullable(),
  defaultCommandSlots: z.number().int().positive(),
  // Whether the worker applies the owner's choice; false for a release that
  // predates it, which runs its fixed slots until it updates.
  configurable: z.boolean(),
  // Command slots the worker asks of a keeper that cannot change them yet (an
  // adopted keeper of an earlier release keeps its slots until a later start
  // replaces it); null once they apply.
  pendingCommandSlots: z.number().int().positive().nullable(),
  reportedAt: z.string().nullable(),
});
export type WorkerCapacityView = z.infer<typeof workerCapacitySchema>;
/** The load of a worker's host as it last reported it: load averages
 * and the CPUs it may use (null where the platform has no load average),
 * memory (a container's limit when one applies) and the file system of the
 * worker's root. */
export const workerLoadSchema = z.object({
  sampledAt: z.string(),
  cpu: z.object({ cores: z.number().int().positive(), load1: z.number().nonnegative(), load5: z.number().nonnegative(), load15: z.number().nonnegative() }).nullable(),
  memory: z.object({ totalBytes: z.number().nonnegative(), availableBytes: z.number().nonnegative() }).nullable(),
  disk: z.object({ totalBytes: z.number().nonnegative(), availableBytes: z.number().nonnegative() }).nullable(),
});
export type WorkerLoadView = z.infer<typeof workerLoadSchema>;
/** Agent runs on this r5d server: at most `limit` run at once, for
 * every account together; more wait (`queued`) and start by themselves when a
 * run ends. `mine` counts the signed-in account's, and `mine.limit` is the
 * most of them that run at once: null when only the
 * server's limit applies, 0 when none start. */
export const agentCapacitySchema = z.object({
  limit: z.number().int().positive(),
  running: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative(),
  mine: z.object({ running: z.number().int().nonnegative(), queued: z.number().int().nonnegative(), limit: z.number().int().nonnegative().nullable() }),
  /** For an account on Free: the agents of all accounts on Free together, and how many of them run at once. Null for
   * any other account, and where billing is off. */
  free: z.object({ running: z.number().int().nonnegative(), limit: z.number().int().nonnegative() }).nullable(),
  /** The signed-in account's running agents per worker, by the label of
   * the worker each conversation runs on; workers running none are omitted. */
  mineByWorker: z.array(z.object({ workerLabel: z.string(), running: z.number().int().positive() })),
  serverTime: z.string(),
});
export type AgentCapacityView = z.infer<typeof agentCapacitySchema>;

/** Where one of an account's limits comes from: its
 * plan's row of `account_limits`, an administrator's row, or the
 * installation's default. */
const accountLimitSourceSchema = z.enum(["plan", "admin", "default"]);
const usageCount = z.number().int().nonnegative();
/**
 * One storage limit: what
 * the account's storage holds against its limit, the workspace's bytes limit.
 * `shared`: its workspace and its conversations share it (a limit its plan or
 * an administrator sets): agents take no new work once they hold it
 * (`storage_full`) and the workspace grows only into what the conversations
 * leave it. Else it holds the workspace alone, and the conversations count
 * toward nothing (an administrator without a limit of their own, an
 * installation without billing). `usedBytes`: what counts
 * toward it; `conversationBytes` counts the measured conversations.
 */
export const storageViewSchema = z.object({
  shared: z.boolean(),
  limitBytes: usageCount,
  source: accountLimitSourceSchema,
  workspaceBytes: usageCount,
  conversationBytes: usageCount,
  usedBytes: usageCount,
});
export type StorageView = z.infer<typeof storageViewSchema>;
/**
 * Settings → Usage: what the signed-in account holds and runs, against
 * its limits.
 *
 * - `workspace`: the synchronized workspace's current snapshot: what its
 *   limits count of its files (regular files and symbolic links) and their
 *   bytes, and its checkouts (one per live branch), against the limits
 *   storage applies (`limits`; the checkouts' is every account's). Once
 *   storage has measured the account (`measured`), each file counts
 *   once, however many branches' checkouts hold it; before that, every path.
 *   `byPath`: the snapshot's files and bytes by path. `updatedAt` is when the
 *   snapshot was made, null before the account's first write.
 * - `archive`: what counts toward the archive quota (`quotaBytes`) and toward
 *   no workspace limit: once measured, the files only archived branches keep,
 *   each once; before that, the archived branches' files by path (`byPath`).
 * - `agents`: the account's agents running and waiting to start, against the
 *   most that run at once: `limit` null when only this r5d server's limit
 *   (`serverLimit`, for every account together) applies, as for an
 *   administrator without a limit of their own (`source` `administrator`).
 * - `conversations`: what the account's
 *   live conversations hold, uncompressed, wherever their history is: their
 *   transcripts (`transcriptBytes`: messages, tool calls and their results)
 *   and the images and files stored for their models (`mediaBytes`), and
 *   their agents' command output the server keeps once a command ended
 *   (`outputBytes`).
 *   `pending`: conversations not measured yet (a backfill in progress).
 * - `storage`: what counts
 *   toward the account's storage, which its workspace and its conversations
 *   share where its plan or an administrator sets its limit (`shared`).
 * - `plan`: the plan that gives the account its limits where billing is on,
 *   else null.
 */
export const usageViewSchema = z.object({
  plan: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** The account's projects, and how many its plan lets it make; `limit` null: as many as it likes. */
  projects: z.object({ count: usageCount, limit: usageCount.nullable() }),
  workspace: z.object({
    files: usageCount,
    bytes: usageCount,
    measured: z.boolean().optional(),
    byPath: z.object({ files: usageCount, bytes: usageCount }).optional(),
    checkouts: usageCount,
    updatedAt: z.string().nullable(),
    limits: z.object({
      files: usageCount,
      bytes: usageCount,
      checkouts: usageCount,
      source: z.object({ files: accountLimitSourceSchema, bytes: accountLimitSourceSchema }),
    }),
  }),
  archive: z.object({ branches: usageCount, files: usageCount, bytes: usageCount, byPath: z.object({ files: usageCount, bytes: usageCount }).optional(), quotaBytes: usageCount, source: accountLimitSourceSchema }),
  agents: z.object({
    running: usageCount,
    queued: usageCount,
    limit: usageCount.nullable(),
    source: z.enum(["plan", "admin", "default", "administrator"]),
    serverLimit: z.number().int().positive(),
  }),
  conversations: z.object({ conversations: usageCount, bytes: usageCount, transcriptBytes: usageCount, mediaBytes: usageCount, outputBytes: usageCount.optional(), pending: usageCount }),
  storage: storageViewSchema,
});
export type UsageView = z.infer<typeof usageViewSchema>;
/** What the workspace's files and bytes are null for: a storage release that
 * does not report a directory's totals yet. */
const usageTotals = { files: usageCount.nullable(), bytes: usageCount.nullable() };
/**
 * What the synchronized workspace holds, by part, in snapshot
 * `sequence` (0: the account has none yet): each project's directory
 * (`projects/<slug>`, all its branches' checkouts; `projectId` null for a
 * directory no project of the account names) with its live branches, and the
 * account's own files outside `projects/` (`account`: AGENTS.md, skills,
 * plans, memory), each top-level one in `account.parts`. `counted`: each
 * part's files once each (`distinct`: a file every branch of a project
 * holds counts once for it), or by path from a storage that does not measure
 * them.
 */
export const usageByProjectSchema = z.object({
  sequence: usageCount,
  counted: z.enum(["distinct", "path"]).optional(),
  projects: z.array(z.object({ projectId: z.string().nullable(), slug: z.string(), branches: usageCount, ...usageTotals })),
  account: z.object({ ...usageTotals, parts: z.array(z.object({ name: z.string(), directory: z.boolean(), ...usageTotals })) }),
});
export type UsageByProjectView = z.infer<typeof usageByProjectSchema>;
/** What each live branch's checkout of one project holds, in snapshot
 * `sequence`, by path; null totals for a branch without a checkout in it yet.
 * `own`: what only that checkout holds, each file once (what removing
 * it frees, and what it adds to the workspace's limits); null until storage
 * has measured the account, or from a storage that does not. */
export const projectUsageSchema = z.object({
  projectId: z.string(),
  slug: z.string(),
  sequence: usageCount,
  branches: z.array(z.object({ branchId: z.string(), branchName: z.string(), ...usageTotals, own: z.object({ files: usageCount, bytes: usageCount }).nullable().optional() })),
});
export type ProjectUsageView = z.infer<typeof projectUsageSchema>;
/**
 * The account's largest live conversations, largest first: each one's
 * size as `UsageView.conversations` counts it, where it is (its chat's
 * target, and its project's slug), the sub-agent's parent, whether its owner
 * archived it, and when its session last changed.
 */
export const usageConversationsSchema = z.object({
  conversations: z.array(z.object({
    sessionId: z.string(),
    name: z.string().nullable(),
    target: sessionTargetSchema,
    projectSlug: z.string().nullable(),
    parent: z.object({ sessionId: z.string(), name: z.string().nullable() }).nullable(),
    archived: z.boolean(),
    bytes: usageCount,
    transcriptBytes: usageCount,
    mediaBytes: usageCount,
    outputBytes: usageCount.optional(),
    lastActiveAt: z.string(),
  })),
});
export type UsageConversationsView = z.infer<typeof usageConversationsSchema>;

/** An account credential's scopes and who uses it, as Settings → CLI
 * & API lists device sign-ins and API keys: `usedBy` is the browsers, workers
 * and remotes registered with it, which narrowing or revoking it disconnects. */
const credentialAccessShape = {
  scopes: credentialScopesSchema,
  usedBy: z.array(z.object({ kind: z.enum(["browser", "worker", "remote"]), label: z.string(), live: z.boolean() })),
};
/** The machine's credential a sign-in upgrades in place. */
const credentialSummarySchema = z.object({
  credentialId: z.string(),
  type: z.enum(["device", "api_key"]),
  name: z.string(),
  scopes: credentialScopesSchema,
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
/** A one-time enrollment token as the pages list it: never its value.
 * `access`: what its machine becomes, a worker with a workspace (`full`), a
 * restricted remote (`remote`) or a remote with secrets (`remote:secrets`). */
const workerEnrollmentSchema = z.object({
  id: z.string(),
  workerLabel: z.string(),
  access: workerEnrollmentAccessSchema,
  state: z.enum(["open", "used", "revoked", "expired"]),
  createdAt: z.string(),
  expiresAt: z.string(),
  usedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  /** The machine that used it, as its CLI named itself. */
  deviceName: z.string().nullable(),
});

/**
 * A worker's or remote's removal or shutdown (`action`). A removal: its
 * sign-in changed as asked, off every list, and on a connected worker that
 * takes it, its changes published and its files deleted when asked. A
 * shutdown: a connected one publishes what it can and stops for good, its
 * sign-in changed as asked, and it stays listed. `status` is pending or
 * running while it goes on, succeeded once it is removed (`phase` `removed`)
 * or shut down (`shut-down`), failed when it ended without that: `phase`
 * `paused` (`error.code` `unpublished_changes`) when the worker could not
 * publish everything and nothing changed, so that Remove anyway (`force`) can
 * follow. `connected`: whether it was connected
 * when the removal began. `unpublished`: what it could not publish (each
 * `directory` a checkout's, `projects/<slug>/<branch>`, or null for the
 * workspace as a whole), at most 100 of them, `unpublishedMore` the rest.
 * `files`: what became of its data directory (`directory`), `partial` with
 * where the rest is (`leftover`), `unknown` when the worker never said, null
 * until then. `signInChange`: what its sign-in lost (`lost`) and kept
 * (`keeps`), which other clients of it were signed out (`signedOut`) or stay
 * signed in (`staySignedIn`), which remotes on it became restricted or keep
 * your secrets without Full access, and otti on the machine; null until then.
 */
export const workerRemovalSchema = z.object({
  id: z.string(),
  workerLabel: z.string(),
  kind: z.enum(["worker", "remote"]),
  action: z.enum(["remove", "shutdown"]),
  status: z.enum(["pending", "running", "succeeded", "failed"]),
  phase: z.enum(["queued", "publishing", "stopping", "deleting", "signing-out", "removed", "shut-down", "paused", "failed"]),
  message: z.string(),
  connected: z.boolean(),
  // How it is removed: `worker` asks the worker (it publishes, stops for good
  // and deletes its files when asked), `sign-in` takes a connected one's
  // access away first (its release doesn't take the removal), `offline`
  // forgets an offline one (expand-only).
  path: z.enum(["worker", "sign-in", "offline"]).optional(),
  // The worker went offline before it answered, and the removal went on
  // without it: its files stay on it (expand-only).
  wentOffline: z.boolean().optional(),
  deleteFiles: z.boolean(),
  force: z.boolean(),
  signIn: z.enum(["only", "whole", "keep"]),
  unpublished: z.array(z.object({ directory: z.string().nullable(), code: z.string(), message: z.string() })),
  unpublishedMore: z.number().int().nonnegative(),
  files: z
    .object({ state: z.enum(["deleted", "partial", "kept", "unknown"]), directory: z.string().nullable(), leftover: z.string().nullable() })
    .nullable(),
  signInChange: z
    .object({
      change: z.enum(["narrowed", "revoked", "kept", "not_found"]),
      name: z.string().nullable(),
      lost: z.array(z.string()),
      signedOut: z.array(z.object({ kind: z.string(), label: z.string() })),
      id: z.string().nullable().optional(),
      keeps: z.array(z.string()).optional(),
      staySignedIn: z.array(z.object({ kind: z.string(), label: z.string() })).optional(),
      restricted: z.array(z.object({ kind: z.string(), label: z.string() })).optional(),
      keepSecrets: z.array(z.object({ kind: z.string(), label: z.string() })).optional(),
      otti: z.enum(["stays", "signed_out"]).nullable().optional(),
    })
    .nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
});
export type WorkerRemoval = z.infer<typeof workerRemovalSchema>;

/** What a worker keeps failing to publish: the commits of a branch, or, without one, its workspace as a whole.
 * `message` says why and what helps, as `workspace status` does; `since`: when the unbroken run of failures began. */
export const workerRefusalSchema = z.object({
  projectId: z.string().nullable(),
  projectPath: z.string().nullable(),
  branchName: z.string().nullable(),
  code: z.string(),
  message: z.string(),
  since: z.string(),
});

/** A worker that is connected but takes no work (its keeper, the process that runs its commands, doesn't renew its
 * authority), as the workers list, `workspace status` and `account status` show it. */
const workerNotTakingWorkSchema = z.object({
  since: z.string(),
  reason: z.string(),
  attempts: z.number().int().nonnegative(),
  keeperPid: z.number().int().nullable(),
  // The reason in words, such as "its keeper doesn't answer".
  reasonText: z.string(),
  message: z.string(),
});
export type WorkerNotTakingWorkView = z.infer<typeof workerNotTakingWorkSchema>;

/** A connected worker that doesn't synchronize everything yet after its start: it compares all its files with what it
 * knew before, and a branch it isn't through with neither sends nor takes in changes. `since`: when its process started,
 * null when unknown. `firstCopy`: it makes its first copy of the workspace instead, and commands on it wait for that.
 * `branches`: how far it is, null for a worker that doesn't say; without it, no branch synchronizes yet. */
export const workerNotSyncingYetSchema = z.object({
  since: z.string().nullable(),
  firstCopy: z.boolean(),
  branches: z.object({ checked: z.number().int().nonnegative(), total: z.number().int().nonnegative() }).nullable(),
});
export type WorkerNotSyncingYet = z.infer<typeof workerNotSyncingYetSchema>;

/** Whether a client's computer is kept awake while agents work on it: `on`, the
 * computer's own setting, which all its programs follow (so a worker and a
 * browser on one computer show the same), as its switch last asked for it;
 * `awakeSince`, since when one of those programs keeps it from going to sleep
 * now, null while none does. */
const keepAwakeSchema = z.object({ on: z.boolean(), awakeSince: z.string().nullable() });
export type KeepAwakeView = z.infer<typeof keepAwakeSchema>;

const userWorkerSchema = z.object({
  startup: z.object({ state: z.enum(["initializing", "ready", "failed"]), code: z.string().optional() }).nullable().optional(),
  startupMessage: z.string().nullable().optional(),
  id: z.string(),
  label: z.string(),
  // The owner's one-line description of what the machine is for;
  // null when none (expand-only, older servers omit it).
  description: z.string().nullable().optional(),
  // A remote: runs commands and file tools but holds no workspace;
  // `cwd` is where they start. `access`, by the sign-in it registered
  // with: `full` (Full access) when its commands get the conversation's
  // credentials as on a worker, `secrets` (Remote with secrets) when they get
  // them without the agent credential, `restricted` when they get none. Null
  // for a worker with a workspace (expand-only, older servers omit it).
  remote: z.object({ cwd: z.string().nullable(), access: remoteAccessSchema.optional() }).nullable().optional(),
  // For an agent's credential only: whether this is the worker its
  // conversation runs on (expand-only; agents look it up here instead of in
  // their system prompt).
  current: z.boolean().optional(),
  // A workspace remediation that holds the worker: switch_worker to it
  // is refused until it finishes (expand-only, older servers omit it).
  // `needsUser`: what it needs the user for (workspaceIncidentSchema).
  remediation: z
    .object({ incidentId: z.string(), kind: z.string(), since: z.string(), resuming: z.boolean(), needsUser: z.enum(REMEDIATION_NEEDS).nullable().optional() })
    .nullable()
    .optional(),
  // What this connected worker keeps failing to publish and its owner has to
  // do something about (expand-only, older servers omit it): empty for one that
  // publishes everything.
  refusals: z.array(workerRefusalSchema).optional(),
  // Connected, and not synchronizing everything yet after its start; null once
  // it does, and for a remote (expand-only, older servers omit it).
  notSyncingYet: workerNotSyncingYetSchema.nullable().optional(),
  // Older bundles: `status` and `live` stay binary; a stale worker is still "connected" and live.
  status: z.enum(["connected", "disconnected"]),
  live: z.boolean(),
  // Evaluated at read time from the relay heartbeat and lease (expand-only; older servers omit these).
  liveness: z.enum(["connected", "stale", "disconnected"]).optional(),
  // Connected but taking no work: its keeper (the process that runs its
  // commands) has not renewed the worker's authority since `since` (ISO, the
  // worker's clock), so its requests are refused and its conversations wait
  // until it takes work again. `reason`: the worker's short code; `attempts`:
  // the renewals that failed; `keeperPid`: the keeper's process when known;
  // `reasonText`: the reason in words; `message`: the state in words. Null
  // while it takes work and for a worker that doesn't report it (expand-only,
  // older servers omit it).
  notTakingWork: workerNotTakingWorkSchema.nullable().optional(),
  heartbeatAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  socketConnected: z.boolean(),
  activity: workerActivitySchema.nullable(),
  connectedAt: z.string().nullable(),
  disconnectedAt: z.string().nullable(),
  lastSeenAt: z.string().nullable(),
  hostInfo: z.record(z.string(), z.unknown()).nullable(),
  // The running worker's identity (expand-only, older servers omit it).
  identity: clientIdentityViewSchema.optional(),
  // Last update outcome within 30 days (expand-only, older servers omit it).
  lastUpdate: clientLastUpdateSchema.nullable().optional(),
  // Against the declared client contract (expand-only, older servers omit it).
  compatibility: clientCompatibilitySchema.optional(),
  runningWorkerVersion: z.string().nullable(),
  targetWorkerVersion: z.string(),
  workerUpdateAvailable: z.boolean(),
  installedR5dctlVersion: z.string().nullable(),
  targetR5dctlVersion: z.string(),
  r5dctlUpdateAvailable: z.boolean(),
  cliUpdateAvailable: z.boolean(),
  cliUpdateSupported: z.boolean(),
  autoUpdate: automaticClientUpdateSchema,
  // A switch to a new release in progress: new shells and agent steps
  // wait for it, running processes keep running (expand-only).
  drain: z
    .object({ kind: z.string(), startedAt: z.string(), pauseDeadline: z.string(), switching: z.boolean(), targetVersion: z.string().optional() })
    .nullable()
    .optional(),
  // A maintenance pause holding new work for this worker: its agents
  // park and new shells wait; running processes keep running (expand-only).
  maintenance: z.object({ pauseId: z.string(), reason: z.string(), since: z.string(), until: z.string().nullable() }).nullable().optional(),
  // Its command and terminal slots in use and the owner's choice of command
  // slots (expand-only, older servers omit it).
  capacity: workerCapacitySchema.optional(),
  // The load of its host as it last reported it; null without a report (expand-only).
  load: workerLoadSchema.nullable().optional(),
  // The update by hand: the pinned install of the target release from the
  // installation's registry, then a restart. It follows who installed
  // the r5d-worker the worker's PATH runs (`identity.launch.installer`):
  // Bun's global install (`bun install --global --backend=copyfile`) for Bun
  // and for a worker npx started, which moves to it; `npm install -g`
  // for npm and for a worker that doesn't report it.
  manualCliUpdateCommand: z.string(),
  // The commands this worker's install knows:
  // Octomerge's (`otti`, `otti-worker`) for one a front door started
  // (`identity.launch.command`), today's (`r5dctl`, `r5d-worker`) for one
  // installed before them (expand-only, older servers omit it).
  commandNames: z.object({ cli: z.string(), worker: z.string() }).optional(),
  // For a worker installed before the front doors while the release has them:
  // one line naming otti-worker and how to switch; null otherwise (expand-only).
  renameHint: z.string().nullable().optional(),
  // Where it keeps its data, as it last reported it: what its removal deletes,
  // and what the dialog names for it once it is offline; null for a release
  // that doesn't report it (expand-only).
  dataDirectory: z.string().nullable().optional(),
  // Whether its release takes the removal: it publishes, stops for good and
  // deletes its files when asked, so it can also be shut down, or removed,
  // keeping its sign-in (expand-only).
  filesDeletable: z.boolean().optional(),
  // Its removal or shutdown in progress, or one that ended without doing it
  // in the last 10 minutes (paused or failed); null otherwise (expand-only).
  removal: workerRemovalSchema.nullable().optional(),
  // Whether its computer is kept awake while agents work there. Null for a
  // computer that doesn't go to sleep by itself (a server, a container), for a
  // worker that isn't connected and for a release from before it (expand-only).
  keepAwake: keepAwakeSchema.nullable().optional(),
  // The screens it reaches now, which agents see and use with their computer
  // tool: that of the macOS VM it runs in. "name" is what the tool calls it,
  // the worker's label for a VM (expand-only, older servers omit it).
  computers: z.array(z.object({ name: z.string(), kind: z.string(), screen: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }) })).optional(),
  aheadOfOriginBranches: z.array(
    z.object({
      projectId: z.string(),
      branchName: z.string(),
      ahead: z.number().int().positive(),
    }),
  ),
});

const browserPortForwardSchema = z.object({
  forwardId: z.string(),
  // The browser it listens in: its resource id and label.
  browserId: z.string(),
  browserLabel: z.string(),
  browserInstanceId: z.string(),
  workerLabel: z.string(),
  workerHost: z.literal("localhost"),
  workerPort: z.number().int().min(1).max(65535),
  browserHost: z.literal("localhost"),
  browserPort: z.number().int().min(1).max(65535),
  availability: z.enum(["starting", "ready", "browser_disconnected", "worker_disconnected", "endpoints_disconnected"]),
  activeConnections: z.number().int().nonnegative(),
  // How many of them the browser carries over the live channel, the rest over HTTP operations
  // (expand-only, older servers omit it).
  liveConnections: z.number().int().nonnegative().optional(),
  lastError: z.object({ error: z.string(), at: z.string() }).nullable(),
  createdByProjectId: z.string().nullable(),
  createdBySessionId: z.string().nullable(),
  createdAt: z.string(),
});

/** One of the account's browsers. `default`: the
 * account's default browser, which chats use until they choose another.
 * `current`: for an agent's credential, whether its conversation uses it. */
const userBrowserSummarySchema = z.object({
  id: z.string(), label: z.string(), default: z.boolean(), current: z.boolean().optional(), instanceId: z.string(),
  live: z.boolean(), liveness: z.enum(["connected", "stale", "disconnected"]),
  heartbeatAt: z.string(), expiresAt: z.string(),
  hostInfo: z.record(z.string(), z.unknown()).nullable(),
  // The running browser client's identity (expand-only, older servers omit it).
  identity: clientIdentityViewSchema.optional(),
  lastUpdate: clientLastUpdateSchema.nullable().optional(),
  // Against the declared client contract (expand-only, older servers omit it).
  compatibility: clientCompatibilitySchema.optional(),
  // Whether its release stops when its settings shut it down (expand-only).
  shutdownSupported: z.boolean().optional(),
  // A shutdown asked of the connected browser that it hasn't taken yet; null
  // otherwise (expand-only).
  shutdown: z.object({ id: z.string(), requestedAt: z.string() }).nullable().optional(),
  // Whether its computer is kept awake while agents work there; null as for a
  // worker (expand-only).
  keepAwake: keepAwakeSchema.nullable().optional(),
});

/** A browser as the composer's browser menu and Settings show it: the
 * account's default (`GET /user/browser`), or a chat's (`GET
 * /sessions/:sessionId/browser`), `selection` saying whether the chat chose it
 * or follows the default. Without a browser, `id` is
 * null and the commands that connect one remain. */
const userBrowserSchema = z.object({
  label: z.string().nullable(),
  // The account's default browser.
  default: z.boolean(),
  selection: z.enum(["chat", "default"]),
  actionProgress: z.object({ oldestInFlight: z.object({ id: z.string(), action: z.string(), startedAt: z.string(), ageMs: z.number().nonnegative() }).nullable(), lastCompletedAt: z.string().nullable() }).nullable().optional(),
  id: z.string().nullable(),
  instanceId: z.string().nullable(),
  status: z.enum(["connected", "disconnected"]),
  live: z.boolean(),
  liveness: z.enum(["connected", "stale", "disconnected"]).optional(),
  heartbeatAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  serverTime: z.string().optional(),
  connectedAt: z.string().nullable(),
  disconnectedAt: z.string().nullable(),
  lastSeenAt: z.string().nullable(),
  hostInfo: z.record(z.string(), z.unknown()).nullable(),
  // Null without a browser (expand-only, older servers omit it).
  identity: clientIdentityViewSchema.nullable().optional(),
  lastUpdate: clientLastUpdateSchema.nullable().optional(),
  // Null without a browser (expand-only, older servers omit it).
  compatibility: clientCompatibilitySchema.nullable().optional(),
  runningVersion: z.string().nullable(),
  autoUpdate: automaticClientUpdateSchema,
  targetVersion: z.string(),
  updateAvailable: z.boolean(),
  // This browser's pinned Bun install (`bun install --global
  // --backend=copyfile`) from the installation's registry, the
  // way it updates: the front doors whenever the
  // release has them, also for a browser installed before them, which the
  // install moves to otti-browser (`switchesToFrontDoor`); the running version
  // while it is current, else the target. Without a browser, a first
  // install's, as `connect`. `npmInstallCommand` is the same with `npm install
  // -g`, the update of a browser that reports npm installed it
  // (`launch.installer`). `startCommand` starts it with the command that
  // install gives it.
  installCommand: z.string(),
  npmInstallCommand: z.string(),
  startCommand: z.string(),
  // Whether the install commands name the front doors (@octomerge/otti-browser):
  // the registry serves them at the version they pin
  // (expand-only, older servers omit it).
  frontDoors: z.boolean().optional(),
  // The command the browser's instructions name: Octomerge's (`otti-browser`)
  // whenever the install commands name the front doors, today's for a release
  // from before them (expand-only).
  commandNames: z.object({ browser: z.string() }).optional(),
  // For a browser installed before the front doors while the release has them:
  // one line on moving it to otti-browser; null otherwise (expand-only).
  renameHint: z.string().nullable().optional(),
  // The browser runs the command of an install from before the front doors
  // while the release has them, so every instruction to start, sign in or
  // update it installs otti-browser on its computer first (`installCommand`),
  // then uses otti-browser (expand-only, older servers omit it).
  switchesToFrontDoor: z.boolean().optional(),
  // The commands that connect another browser (Settings → Browser, the
  // composer's Connect a browser, the onboarding): the pinned first install
  // of the environment's target, which names the front doors
  // (`@octomerge/otti-browser`) whenever the release has them, whatever the
  // browser above runs; then `auth` and `startCommand` (expand-only, older
  // servers omit it).
  connect: z.object({ installCommand: z.string(), startCommand: z.string(), frontDoors: z.boolean() }).optional(),
  portForwards: z.array(browserPortForwardSchema),
  // How many tabs `getUserBrowserTabs` would list, for its collapsed header.
  tabCount: z.number().int().nonnegative(),
  // Its sessions whose Chrome runs, of all it has (the default session included).
  sessionCounts: z.object({ running: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
});

/** A chat of the account, as Settings links to it. */
const userChatReferenceSchema = z.object({
  sessionId: z.string(),
  name: z.string().nullable(),
  // Null for a workspace chat.
  projectId: z.string().nullable(),
  branchName: z.string().nullable(),
});

/** A browser's open tabs, read only when Settings expands them. */
const userBrowserTabsSchema = z.object({
  tabs: z.array(
    z.object({
      tabId: z.string(),
      windowId: z.string(),
      title: z.string(),
      url: z.string(),
      // The page stopped answering, for example a script stuck in a loop.
      unresponsive: z.literal(true).optional(),
      // The browser session whose Chrome has the tab; null from a client without sessions.
      browserSession: z.object({ id: z.string(), name: z.string() }).nullable(),
      // The chat that used the tab last; null when no agent used it, or the chat was deleted.
      chat: userChatReferenceSchema.nullable(),
      usedAt: z.string().nullable(),
      // That chat is running now and holds the tab.
      locked: z.boolean(),
    }),
  ),
});

/** A tab a chat's tab link names. Tab IDs are random UUIDs. */
const browserTabIdSchema = z.string().regex(/^[A-Za-z0-9-]{1,100}$/, "Not a browser tab ID");

/** A browser's sessions, as its client last reported them:
 * the default session (the browser's own profile) and the isolated sessions
 * agents created, each running its own Chrome. `supported` is false for a
 * client too old for sessions. A session is running while its Chrome is;
 * `color` tells its Chrome's windows apart (null for the default). */
const userBrowserSessionsSchema = z.object({
  supported: z.boolean(),
  sessions: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      default: z.boolean(),
      color: z.string().nullable(),
      running: z.boolean(),
      tabCount: z.number().int().nonnegative(),
      // Null for the default session.
      createdAt: z.string().nullable(),
      lastUsedAt: z.string().nullable(),
      // The chats that created and last used it; null when unknown or deleted.
      createdBy: userChatReferenceSchema.nullable(),
      lastUsedBy: userChatReferenceSchema.nullable(),
    }),
  ),
});
const browserSessionIdSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, "Not a browser session ID");

/** Where the tab a tab link names is, as the account's browsers last
 * reported their tabs. `open`: a connected browser
 * lists it. `disconnected`: the browser that lists it is not connected, or no
 * browser is to say. `closed`: no browser lists it: the tab was closed, or
 * Chrome restarted and gave its tabs new IDs. `no_browser`: no browser is
 * connected to the account. Title and address
 * are the last ones reported, null when unknown. `takeover`: whether the
 * browser that has the tab streams it for a remote takeover;
 * false from a client too old for it. */
const userBrowserTabLinkSchema = z.object({
  tabId: z.string(),
  status: z.enum(["open", "closed", "disconnected", "no_browser"]),
  title: z.string().nullable(),
  url: z.string().nullable(),
  unresponsive: z.literal(true).optional(),
  // `platform`: the system the browser runs on (`darwin`, `linux`, `win32`),
  // null when unknown. `front`: whether the link offers Bring to front, which a
  // Mac's and a Windows PC's browser do, not Linux's.
  browser: z.object({ id: z.string(), label: z.string(), platform: z.string().nullable(), front: z.boolean() }).nullable(),
  takeover: z.boolean(),
});

const workspaceSyncTriggerSchema = z.object({
  type: z.enum([
    "connect",
    "inbound_head",
    "write",
    "edit",
    "shell_inline",
    "process_terminal",
    "process_cancel",
    "periodic",
    "manual",
    "remediation",
    "remediation_confirm",
    "remediation_reset",
  ]),
  sessionId: z.string().optional(),
  processRunId: z.string().optional(),
  toolCallId: z.string().optional(),
  projectId: z.string().optional(),
  branchName: z.string().optional(),
  detail: z.string().optional(),
});

const workspaceSyncTelemetrySchema = z.object({
  totalMs: z.number().nonnegative(),
  queueMs: z.number().nonnegative(),
  prepareMs: z.number().nonnegative(),
  synchronizeMs: z.number().nonnegative(),
});

const gitObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);

const workspaceHydrationRecoverySchema = z.object({
  transactionId: z.string().uuid(),
  transactionPath: z.string().min(1),
  mountIds: z.array(z.string().min(1)),
  previousHeads: z.record(z.string(), gitObjectIdSchema),
  retainedPaths: z.array(z.string().min(1)).optional(),
});

/** What a user's workspace reset deleted on the worker, each path
 * `<project>/<branch>/<path>` (a directory ends in `/`). What the server had
 * came back as it was, whatever its name; `discardedPaths` lists these
 * paths, and `localChangesDiscarded` says whether there are any.
 * `unpublished`: changes no cycle had published yet (`added`: deleted for
 * good; `modified`, `deleted`: the server's version is back).
 * `unsynchronized`: what the worker never synchronizes (what the project's
 * ignore rules exclude, submodules), deleted for good. `unreported`: the
 * worktrees whose worker did not say what its reset deleted (one before
 * this report, or a reset that stopped part way and was finished later),
 * with the paths their checkout had changed or untracked against its HEAD
 * before it, which the reset may have deleted. */
const workspaceResetLossesSchema = z.object({
  unpublished: z.array(z.object({ path: z.string(), change: z.enum(["added", "modified", "deleted"]), bytes: z.number().optional() })),
  unsynchronized: z.array(
    z.object({ path: z.string(), directory: z.boolean(), files: z.number(), bytes: z.number(), reason: z.enum(["ignored", "submodule", "gitfile", "other"]) }),
  ),
  omitted: z.number().optional(),
  unreported: z.array(z.object({ worktree: z.string(), changedPaths: z.array(z.string()) })),
});

const workspaceSyncResultSchema = z.object({
  hydrationRecovery: workspaceHydrationRecoverySchema.optional(),
  failureReason: z.enum(["unsafe_hydration", "hydration_recovery_required"]).optional(),
  recoveryAttempt: z.number().int().nonnegative().optional(),
  mountSkipReasons: z
    .record(
      z.string(),
      z.object({
        reason: z.enum(["hydration_merge_conflict", "hydration_target_changed", "stale_rewrite_detected", "projection_conflict_deferred"]),
        paths: z.array(z.string()),
        retainedPaths: z.array(z.string().min(1)).optional(),
      }),
    )
    .optional(),
  type: z.literal("workspace_sync"),
  attemptId: z.string(),
  workerLabel: z.string(),
  trigger: workspaceSyncTriggerSchema,
  outcome: z.enum(["no_change", "published", "updated", "conflict_reset", "large_diff_blocked", "conflict_blocked", "reset", "failed"]),
  startingHead: z.string().nullable(),
  localHead: z.string().optional(),
  publishedHead: z.string().optional(),
  rebaseCount: z.number(),
  diffSizeBytes: z.number(),
  gitStatus: z.string(),
  affectedProjects: z.array(z.string()),
  affectedSessionIds: z.array(z.string()).optional(),
  affectedPaths: z.array(z.string()),
  conflictKind: z.enum(["integration_rebase", "projection_merge"]).optional(),
  conflictPaths: z.array(z.string()).optional(),
  conflictSnapshotRefs: z.object({ local: z.string(), remote: z.string() }).optional(),
  verifiedAncestorHeads: z
    .array(gitObjectIdSchema)
    .min(1)
    .refine((heads) => new Set(heads).size === heads.length)
    .optional(),
  discardedPaths: z.array(z.string()),
  localChangesDiscarded: z.boolean(),
  resetLosses: workspaceResetLossesSchema.optional(),
  dirtyGeneration: z.number().int().nonnegative().optional(),
  telemetry: workspaceSyncTelemetrySchema.optional(),
  error: z.string().optional(),
});

// An active workspace remediation: a worker has at most one, and it holds that
// worker alone.
const workspaceIncidentSchema = z.object({
  id: z.string(),
  kind: z.enum(["large_diff", "unsafe_content", "sync_conflict"]),
  originWorkerLabel: z.string(),
  originProjectId: z.string().nullable(),
  originBranchName: z.string().nullable(),
  remediationSessionId: z.string(),
  status: z.enum(["remediating", "waiting_for_worker"]),
  // Whether that worker is connected. While it is away its remediation waits
  // for it: it goes on once the worker is back, and ends once it is removed.
  workerConnected: z.boolean(),
  // What it needs the user for while no agent works on it: its agent asks
  // something (`question`), it still waits for the answer to a question that
  // was dismissed without telling it (`unanswered`), it stopped (`stopped`), or
  // it ended its turn and left the remediation open (`ended`). Null while an
  // agent works on it or it goes on by itself, and while its worker is away.
  needsUser: z.enum(REMEDIATION_NEEDS).nullable().optional(),
  // What the publisher refused: its code and a one-line account of
  // the paths and rules; older incidents may carry neither.
  error: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
});

// Durable per-worker operations: workspace sync, reset and hydration
// recovery, and CLI updates. `status` is the lifecycle, `phase` the current step
// (derived at read time for a finished CLI update), `stalled` a read-time
// explanation for active work that is not progressing, `revision` orders snapshots.
export const workerOperationKindSchema = z.enum(["workspace-sync", "workspace-reset", "workspace-recover-hydration", "cli-update"]);
export const workerOperationStatusSchema = z.enum(["pending", "running", "succeeded", "failed", "unknown"]);
export const workerOperationPhaseSchema = z.enum([
  "queued",
  "inspecting",
  "publishing",
  "resetting",
  "waiting-for-worker",
  "completed",
  "failed",
  "installing",
  "reconnecting",
  "restart-required",
  "active",
]);
export const workerOperationWorktreeSchema = z.object({
  key: z.string(),
  projectId: z.string(),
  projectPath: z.string(),
  branchName: z.string(),
  status: z.enum(["pending", "running", "succeeded", "failed", "unknown", "skipped"]),
  receiptId: z.string().nullable(),
  head: z.string().nullable(),
  changedPaths: z.number().int().nonnegative().nullable(),
  message: z.string().nullable(),
});
export const workerOperationSchema = z.object({
  id: z.string(),
  kind: workerOperationKindSchema,
  workerLabel: z.string(),
  requestId: z.string(),
  // Who asked for it: an agent session's ID,
  // `user:<id>` or `r5d`; null for older operations.
  requester: z.string().nullable(),
  status: workerOperationStatusSchema,
  phase: workerOperationPhaseSchema,
  message: z.string(),
  revision: z.number().int().nonnegative(),
  progress: z
    .object({ total: z.number().int().nonnegative(), completed: z.number().int().nonnegative(), failed: z.number().int().nonnegative() })
    .nullable(),
  worktrees: z.array(workerOperationWorktreeSchema),
  cliUpdate: z
    .object({
      targetVersion: z.string(),
      personalActionId: z.string(),
      actionState: z.enum(["pending", "completed", "unknown", "rejected"]).nullable(),
      installedWorkerVersion: z.string().nullable(),
      installedR5dctlVersion: z.string().nullable(),
      runningWorkerVersion: z.string().nullable(),
      runningR5dctlVersion: z.string().nullable(),
      activation: z.enum(["installing", "reconnecting", "restart-required", "active"]),
    })
    .nullable(),
  // The terminal workspace summary, in the shape the synchronous routes returned.
  result: workspaceSyncResultSchema.nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  stalled: z
    .object({
      reason: z.enum(["worker_disconnected", "not_started", "no_progress", "install_slow"]),
      message: z.string(),
      since: z.string(),
    })
    .nullable(),
  workerLive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  heartbeatAt: z.string().nullable(),
  completedAt: z.string().nullable(),
});
const workerOperationAcceptedSchema = z.object({ operation: workerOperationSchema, deduplicated: z.boolean() });
const workerOperationRefusalSchema = z.object({ error: z.string() });
export type WorkerOperation = z.infer<typeof workerOperationSchema>;

// A finished workspace sync as `workspace status` reports it: when it
// ran, how its worktrees ended and each one it could not publish.
const workspaceSyncSummarySchema = z.object({
  operationId: z.string(),
  // Who asked for it; null for older syncs.
  requester: z.string().nullable(),
  status: z.enum(["succeeded", "failed"]),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  worktrees: z.object({
    total: z.number().int().nonnegative(),
    succeeded: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    unknown: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
  }),
  // The snapshot it reached; null where it reached none.
  snapshot: z.number().int().positive().nullable(),
  failures: z.array(
    z.object({
      projectId: z.string(),
      projectPath: z.string(),
      branchName: z.string(),
      status: z.enum(["failed", "unknown"]),
      code: z.string(),
      message: z.string(),
    }),
  ),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
});
// What a worker's workspace cycles and checkout history steps keep refusing,
// and since when. `actionNeeded` is false for what is expected to end by itself or
// to stay that way harmlessly, such as a copy left behind on a worker that
// waits for a process started from it to end. `commands` names what settles
// it, when a command does: publishing or discarding a copy left behind that
// holds something its branch lacks.
const workspacePublicationProblemSchema = z.object({ code: z.string(), message: z.string(), since: z.string(), actionNeeded: z.boolean(), commands: z.array(z.string()).optional() });
const workerPublicationStatusSchema = z.object({
  // reported: its latest completed cycle; awaiting: none completed yet in the
  // worker's current process; unsupported: a worker release that predates it.
  // Cycles run when something changed, so a quiet worker's last one may be old.
  state: z.enum(["reported", "awaiting", "unsupported"]),
  checkedAt: z.string().nullable(),
  workspace: workspacePublicationProblemSchema.nullable(),
  checkouts: z.array(
    workspacePublicationProblemSchema.extend({
      workbenchId: z.string(),
      projectId: z.string().nullable(),
      projectPath: z.string().nullable(),
      branchName: z.string().nullable(),
      path: z.string().nullable(),
    }),
  ),
  omitted: z.number().int().nonnegative(),
});

// `unresolved`: its worker cannot confirm what became of it (a stop
// that could not be confirmed, a keeper restart); `error` says why.
const processRunStatusSchema = z.enum(["starting", "running", "unresolved", "exited", "cancelled", "failed"]);
const activeProcessRunSchema = z.object({
  // `stale`: its worker isn't reporting now (disconnected, restarting, not responding), so the run is as that worker
  // last reported it, at `observedAt`: one that ran then may have ended since. How an ended run ended stays true.
  observedAt: z.string().nullable().optional(), stale: z.boolean().optional(), revision: z.number().optional(), commandTruncated: z.boolean().optional(),
  runId: z.string(),
  target: sessionTargetSchema,
  sessionId: z.string(),
  // The conversation that started it, for lists that span its subagents.
  sessionName: z.string().optional(),
  workerLabel: z.string(),
  // The platform of the worker that reports the process, such as linux and
  // x64; absent when the worker reports none.
  platform: z.string().optional(),
  arch: z.string().optional(),
  mode: z.enum(["foreground", "detached"]),
  pid: z.number().optional(),
  argv: z.array(z.string()),
  command: z.string(),
  // What it is called: the description an agent gave its command, or "Shell" for a shell (`shell`). A command given to
  // `otti shell` and a call whose description is unavailable have none.
  description: ShellDescription.optional(),
  // A shell its owner opened (the Shell view, `otti shell`), not a command. `terminalId` names it to the Shell view,
  // which can show it; absent once its chat has moved to another worker or branch, whose Shell view doesn't reach it.
  shell: z.object({ terminalId: z.string().optional() }).optional(),
  cwd: z.string().optional(),
  // The working directory as the terminal's prompt shows it: `<slug>/<branch>` and the path below it inside one of
  // its worker's checkouts, `$OTTI_ROOT/…` elsewhere in that worker's workspace; absent when neither applies.
  cwdLabel: z.string().optional(),
  status: processRunStatusSchema,
  startedAt: z.string(),
  // When its worker recorded its latest state. `completedAt`: when it ended, which the worker may have recorded later:
  // a command goes on while its worker is away.
  updatedAt: z.string(),
  completedAt: z.string().optional(),
  // How an ended run ended: 128 + the signal for a run a signal
  // ended, and never 0 for one its worker ended; absent when unknown.
  exitCode: z.number().optional(),
  // The signal that ended it, such as SIGHUP.
  signal: z.string().optional(),
  // Its worker ended it because its machine's memory was running out: its output ends with how much was left.
  outOfMemory: z.literal(true).optional(),
  logPath: z.string(),
  stdoutBytes: z.number(),
  stderrBytes: z.number(),
  cancelRequested: z.boolean(),
  error: z.string().optional(),
});

// A worker that isn't reporting its processes now: `disconnected`; `inspection_pending`, connected again without a
// report since; `service_unavailable`, connected but not heard from. `observedAt`: its last report, null without one.
const processInventoryUnavailableWorkerSchema = z.object({
  workerLabel: z.string().nullable(),
  sessionIds: z.array(z.string()),
  reason: z.enum(["disconnected", "inspection_pending", "service_unavailable"]),
  observedAt: z.string().nullable().optional(),
});

const processRunOutputSchema = z.object({
  runId: z.string(),
  status: processRunStatusSchema,
  // When it ended, as the lists say it: this read may see its end before they do. Absent while it runs, and when its
  // worker doesn't say.
  completedAt: z.string().optional(),
  exitCode: z.number().optional(),
  signal: z.string().optional(),
  stdoutChunk: z.string(),
  stderrChunk: z.string(),
  // The same text as both chunks, in the order the process wrote it: runs of one stream each. Absent when the
  // worker's keeper did not record the order (an older keeper, a run it started before it did): read the chunks.
  chunks: z.array(z.object({ stream: z.enum(["stdout", "stderr"]), text: z.string() })).optional(),
  // Someone else's command whose output may hold a secret that can't be recognized any more: only its owner reads it,
  // and the text is empty. Any other output reads with "[redacted]" in place of its owner's secrets.
  withheld: z.literal(true).optional(),
  nextCursor: z.string(),
  truncated: z.object({
    stdoutBytesAvailable: z.number(),
    stderrBytesAvailable: z.number(),
    stdoutBytesReturned: z.number(),
    stderrBytesReturned: z.number(),
    stdoutBytesSkipped: z.number().optional(),
    stderrBytesSkipped: z.number().optional(),
    stdoutHasMore: z.boolean(),
    stderrHasMore: z.boolean(),
  }),
  error: z.string().optional(),
});

const r5dctlProcessRunSchema = activeProcessRunSchema.extend({
  projectPath: z.string(),
});
const r5dctlProcessInspectionSchema = r5dctlProcessRunSchema.extend({
  stdoutTail: z.string(),
  stderrTail: z.string(),
  outputTailMaxBytes: z.number(),
  stdoutTailTruncated: z.boolean(),
  stderrTailTruncated: z.boolean(),
  // Why its worker could not be asked about it now, with `includeUnavailable`: the run is as the worker last reported
  // it, and the tails are empty.
  outputError: z.string().optional(),
});
const r5dctlProcessLogStreamSchema = z.object({
  text: z.string(),
  totalBytes: z.number(),
  returnedBytes: z.number(),
  truncated: z.boolean(),
});
const r5dctlProcessLogSchema = z.object({
  runId: z.string(),
  target: sessionTargetSchema,
  sessionId: z.string(),
  workerLabel: z.string(),
  command: z.string(),
  status: processRunStatusSchema,
  exitCode: z.number().optional(),
  tailLines: z.number().optional(),
  grep: z.string().optional(),
  maxBytesPerStream: z.number(),
  stdout: r5dctlProcessLogStreamSchema,
  stderr: r5dctlProcessLogStreamSchema,
});
const managedHistoryPointSchema = z.object({
  bucketStart: z.string(),
  cpuMinNanoCores: z.number(),
  cpuMaxNanoCores: z.number(),
  cpuLatestNanoCores: z.number(),
  memoryMinBytes: z.number(),
  memoryMaxBytes: z.number(),
  memoryLatestBytes: z.number(),
  sampleCount: z.number().int().positive(),
  firstSampleAt: z.string(),
  lastSampleAt: z.string(),
});
const workspaceMutationConflictSchema = z.union([
  z
    .object({
      error: z.string(),
      reason: z.literal("workspace_remediation"),
      incidentId: z.string(),
      remediationSessionId: z.string(),
    })
    .strict(),
  // `code` is the refusal's stable reason (ProductApiError), for example
  // repository_already_added or project_slug_taken.
  z.object({ error: z.string(), code: z.string().optional(), message: z.string().optional(), rejectedBeforeAdmission: z.literal(true).optional() }).strict(),
]);
// Project schema - files are stored on disk, not in database
// Unified agent execution: sessionExecutionStatus() plus the facts that
// distinguish its presentations (see shared/session-execution.ts). Strings, not
// enums, so a bundle never rejects a status added by a newer server; older
// servers omit the field and clients fall back to agentRunning/agentWaiting.
// `requests` counts the requests to the user open in the session, whatever its
// status: the sidebar shows the question icon for them. `aside`: the user put
// all of them aside in Needs you, until then or for good (null): the rest says
// what a session that asks nothing does. Only their own lists set it. `draft` marks a
// session that holds one of its owner's drafts (saved by the owner or by an
// agent), whatever its status: the sidebar shows the draft icon. Only the
// owner's catalog lists (chats, projects) set it, never team views.
// `needsUser`: paused for a workspace remediation that waits for the user.
const sessionExecutionSchema = z.object({
  status: z.string(),
  waitKind: z.string().optional(),
  pauseReason: z.string().optional(),
  needsUser: z.boolean().optional(),
  busy: z.boolean().optional(),
  requests: z.number().int().nonnegative().optional(),
  aside: z.object({ until: z.string().nullable().optional() }).optional(),
  draft: z.boolean().optional(),
  // How far the chat's first message is that New Chat brings (shared/session-draft.ts, `DraftArriving`).
  arriving: z.string().optional(),
});
// A project's archive.
const projectArchiveStateSchema = z.object({
  status: z.enum(["pending", "archived"]),
  requestedAt: z.string(),
  archivedAt: z.string().nullable(),
});
/** A Git author and committer as reads give it (shared/git-attribution.ts). */
const gitIdentitySchema = z.object({ name: z.string(), email: z.string() });
const projectSchema = z.object({
  id: z.string(),
  // The project's name within the account: unique per owner, one
  // checkout path segment. References and checkout paths use it.
  slug: z.string(),
  // The repository's name when the project was added.
  name: z.string(),
  folderPath: z.string().nullable(),
  agentRunning: z.boolean(), // Whether any session in this project currently has an agent worker running
  execution: sessionExecutionSchema.optional(), // The project's most significant session execution
  // The sessions whose status marks the project, which `execution` summarizes.
  activeSessions: z.array(z.object({ id: z.string(), execution: sessionExecutionSchema })).optional(),
  // The project holds one of the user's main chats they haven't seen, as the sidebar list's groups count it:
  // the Projects tab's last place shows it after a question and work. Set by getProjects and getProject.
  unseen: z.boolean().optional(),
  // A chat of the user's in the project has a to-do for them that is due, as the sidebar list's groups say it. Set as `unseen` is.
  todo: z.boolean().optional(),
  repositoryConnectionSummary: repositoryConnectionSummarySchema,
  // The model (with its effort) and worker the launch dialog preselects for
  // this project when a launch link names none; null leaves the
  // user's last choice.
  launchModel: modelSelectionSchema.nullable().optional(),
  launchWorkerLabel: z.string().nullable().optional(),
  // What its owner chose of its icon (shared/project-icon.ts): a color by its
  // name, letters or an emoji. Null while all of it is automatic.
  icon: z.object({ color: z.string().optional(), text: z.string().optional() }).nullable().optional(),
  // The author and committer of this project's commits (null: the account's,
  // Settings → Git) and whether they credit the installation's Git co-author
  // (null: as the account chose), as its settings choose them.
  gitIdentity: gitIdentitySchema.nullable().optional(),
  gitCoAuthorEnabled: z.boolean().nullable().optional(),
  // Archived: `pending` while its branches are archived,
  // `archived` once every one is. Null for a live project.
  archive: projectArchiveStateSchema.nullable().optional(),
  createdAt: z.string(),
  // getProjects and getProject: the project's latest session activity (created, a message, a run started or ended),
  // else when the project itself last changed. The sidebar orders projects by it.
  updatedAt: z.string(),
});

// Export types for use in other files
export type ProjectFile = z.infer<typeof projectFileSchema>;

// Session pins carry their projectId so the sidebar can load the session without expanding the project.
const sidebarPinnedItemSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("project"), id: z.string() }),
  z.object({ type: z.literal("session"), id: z.string(), projectId: z.string() }),
]);

const sidebarManualPositionsSchema = z.record(z.string(), z.array(z.object({ id: z.string(), index: z.number().int().nonnegative() })));

/**
 * The delivery the composer offers for a message to a busy agent, as the account last chose it (Queue or Steer):
 * the same in every browser, on every device and in every tab. Stop and send is never remembered: it applies to the one
 * message it is chosen for.
 */
export const rememberedMessageDeliverySchema = z.enum(["queue", "steer"]);
export type RememberedMessageDelivery = z.infer<typeof rememberedMessageDeliverySchema>;

/** The account's color mode preference: light, dark, or following the device's system setting. */
export const themePreferenceSchema = z.enum(["light", "dark", "system"]);
export type ThemePreference = z.infer<typeof themePreferenceSchema>;

const settingsSchema = z.object({
  claudeApiKey: z.string().nullable(),
  r5dCoAuthorEnabled: z.boolean(),
  // The author and committer of commits outside any project and in the projects
  // that choose none (Settings → Git): the identity the account chose
  // (`custom`, null: none), else the sign-in's name and verified email
  // (`signIn`, null without a verified email).
  gitIdentity: z.object({ custom: gitIdentitySchema.nullable(), signIn: gitIdentitySchema.nullable() }).optional(),
  // The switch over all emails from chats, on by default. Off, the ones below keep what they say and nothing is sent.
  chatEmails: z.boolean().default(true),
  // Agents may email the signed-in user through send_notification. On by default.
  agentEmailNotifications: z.boolean().default(true),
  // r5d emails the user when a task finished and they haven't looked at its chat. Off by default.
  finishedChatEmails: z.boolean().default(false),
  // r5d emails the owner when a chat stops without being asked to. On by default.
  stoppedChatEmails: z.boolean().default(true),
  // r5d emails the owner when an agent asks them something. On by default.
  questionEmails: z.boolean().default(true),
  // r5d emails the user when a teammate shares a chat with them, not with the whole team. On by default.
  sharedChatEmails: z.boolean().default(true),
  defaultWorkerLabel: z.string().nullable().optional(),
  theme: themePreferenceSchema.default("system"),
  editorFontSize: z.number().optional(),
  // Queue until the account chooses Steer in a composer.
  messageDelivery: rememberedMessageDeliverySchema.default("queue"),
  // Only explicitly moved rows have a saved slot, scoped to their sidebar list.
  sidebarManualPositions: sidebarManualPositionsSchema.optional(),
  sidebarPinnedItems: z.array(sidebarPinnedItemSchema).optional(),
  // The sections of the user's own sidebar; null until they make some. `sidebarSectionsBefore`: what they were before the
  // last change, absent until there was one.
  sidebarSections: namedSectionsSchema.nullable().optional(),
  sidebarSectionsBefore: namedSectionsSchema.nullable().optional(),
  // After how many quiet days a chat goes to Done by itself; null for never, as it is until the account chooses.
  doneAfterDays: z.number().int().positive().nullable().optional(),
  // The setup checklist: whether this installation offers it, where the
  // account left it, the steps it skipped and whether it closed it.
  onboarding: onboardingSettingsSchema,
  // Usage analytics: whether this installation records the funnel, and whether this account lets
  // it record its own steps and use (Settings → Privacy → Help improve r5d).
  usageAnalytics: z.object({ offered: z.boolean(), share: z.boolean() }),
  // The offered git providers this account connected to (GitHub's repository grant).
  // A provider's host (github.com) is then its connection's: no SSH remote or
  // account key there. Without it the host is an SSH host like any other.
  connectedGitProviders: z.array(repositoryProviderSchema),
  // The account's host rules: every git host with a kind, from where it comes
  // (built in, the installation's, the account's own). Links on those hosts are labelled
  // by their kind (`!12`); the web app labels launch links' items with them.
  gitHostKinds: z.array(effectiveGitHostKindSchema),
  // What the installation's edition provides: whether it
  // sends email at all, whether it allows any internal hosts (for MCP servers and
  // team webhooks), the Git co-author its co-author preference credits (none: not offered),
  // and the git providers it offers, in the edition's order: the web app
  // renders the new-project sources, Settings → Git and a project's remote from them.
  installation: z.object({
    email: z.boolean(),
    // Whether chats email people now: an administrator can turn that off for everybody.
    chatEmails: z.boolean().default(true),
    // Whether it notifies the phones people signed in on.
    push: z.boolean().default(false),
    internalHosts: z.boolean(),
    gitCoAuthor: z.object({ name: z.string(), email: z.string() }).nullable(),
    gitProviders: z.array(gitProviderDescriptorSchema),
    // Whether the edition has billing: the Plan step, /plans and Settings → Billing.
    billing: z.boolean(),
    // Whether people delete their own account in Settings → Delete account.
    selfDeletion: z.boolean(),
    // The access a sign-in, API key or enrollment token can get here: every scope, except the contract
    // scopes, Remote with secrets (`remote:secrets`) and Agent host
    // (`agents`), until the database takes each. The approval pages, Change
    // access and the enrollment form offer only these.
    grantableScopes: z.array(credentialScopeSchema),
  }),
});

const conversationSchema = z.any().transform((data) => data as Conversation);
const conversationNodeSchema = z.any().transform((data) => data as ResponseNode);
/** A conversation its owner archived: its main session, when, and who archived it: the
 * person (`user:<id>`) or the agent's session (`session:<id>`). Every session of the conversation carries it. */
const sessionArchiveViewSchema = z.object({
  sessionId: z.string(), archivedAt: z.string(), archivedBy: z.string(),
  // The person's name, where a person archived it: in a team's own chat, any of its members.
  archivedByName: z.string().optional(),
});
export type SessionArchiveView = z.infer<typeof sessionArchiveViewSchema>;
const chatSessionSummarySchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  target: sessionTargetSchema,
  fixedMode: chatModeSchema.nullish(),
  // The session that launched this one as a subagent (start_subagent); null for
  // a main session. Navigation groups subagents under a parent it can show.
  // Optional: older servers omit it and every row is then top-level.
  parentSessionId: z.string().nullish(),
  agentRunning: z.boolean(),
  agentWaiting: z.boolean(),
  execution: sessionExecutionSchema.optional(),
  // What the session asks the user (the owner's lists): its oldest open request in words, at most 300 characters,
  // which a row shows as "Asks: ...".
  asks: z.object({ kind: z.enum(USER_REQUEST_KINDS), text: z.string() }).optional(),
  // The tracker items the session works on, shown as links to the tracker.
  workItems: z.array(workItemSchema).optional(),
  // The session was started from a launch link; null for any other.
  launch: launchViewSchema.nullable().optional(),
  // Its conversation's archive: an archived conversation is listed only where it is
  // asked for (the open chat's row, the Archived filter), read-only.
  archive: sessionArchiveViewSchema.nullish(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
/** A session's work items, as the work item routes answer them. */
const sessionWorkItemsSchema = z.object({ sessionId: z.string(), workItems: z.array(workItemSchema) });
const sessionWorkItemsErrorResponses = {
  [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
  [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
  [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
  [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
};
/**
 * What detaching a subagent from the session that started it did:
 * `detachedFrom` is the former parent
 * (its name, null once it is deleted), `changed` false for a retry of an
 * accepted detach, `parentNotified` whether the former parent was busy and was
 * told, and `sharedWith` the teams that read the conversation through a
 * session above it and now read it through a share of its own, as do the
 * members it was shared with through one (`sharedWithMembers`).
 */
const sessionDetachSchema = z.object({
  sessionId: z.string(),
  detachedFrom: z.object({ sessionId: z.string(), name: z.string().nullable(), at: z.string() }),
  changed: z.boolean(),
  parentNotified: z.boolean(),
  sharedWith: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
  sharedWithMembers: z.array(z.object({ id: z.string(), name: z.string(), handle: z.string(), avatarUrl: z.string().nullable() })),
});
/** An agent notification (`send_notification`)
 * read when the user opens a session from a notification email, a phone's push or the desktop app's notification. */
export const sessionAgentNotificationSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  subject: z.string(),
  message: z.string(),
  requestedAt: z.string(),
  // Null for one that neither an email nor a phone took: the desktop app told it.
  delivery: z.enum(["email", "phone", "email_and_phone"]).nullable(),
  toolCallId: z.string().nullable(),
});
// Agent status schema for chat sessions
const agentStatusSchema = z.union([
  z.object({ status: z.literal("waiting"), waitId: z.string(), wakeAt: z.string(), message: z.string() }),
  z.object({ status: z.literal("idle") }),
  z.object({
    status: z.literal("synchronizing"),
    // `worker_offline`: held for the session's worker, offline or connected but taking no work, or for the computer its
    // agent of Your agents runs on; `message` says which. (A page from before a phase was added refuses the answer.)
    phase: z.enum(["workspace_sync", "worker_switch", "maintenance", "worker_offline", "workspace_remediation"]),
    message: z.string(),
    acceptedAt: z.string(),
    phaseStartedAt: z.string(),
    // `workspace_remediation`, while the remediation needs the session's owner: what for, and its chat. Only the owner
    // reads it.
    remediation: z
      .object({
        needsUser: z.enum(REMEDIATION_NEEDS),
        remediationSessionId: z.string(),
        originProjectId: z.string().nullable().optional(),
        originBranchName: z.string().nullable().optional(),
      })
      .optional(),
    // `worker_offline`, while it waits for its agent's computer alone: that agent. A message with another model goes on at once.
    waitsForAgent: z.enum(AGENT_KINDS).optional(),
  }),
  z.object({
    status: z.literal("starting"),
    phase: z.enum(["worker_start", "runner_queue"]),
    message: z.string(),
    acceptedAt: z.string(),
    phaseStartedAt: z.string(),
  }),
  z.object({ status: z.literal("thinking") }),
  z.object({ status: z.literal("compacting"), message: z.string(), startedAt: z.string() }),
  z.object({ status: z.literal("processing") }),
  z.object({ status: z.literal("running"), message: z.string() }),
  z.object({ status: z.literal("aborted") }),
  z.object({ status: z.literal("error"), message: z.string() }),
  z.object({ status: z.literal("stopping") }),
  // A stop that names its cause (a model failure, a run without a usable worker); the web client parses
  // responses with this schema, so a field it leaves out never reaches the chat. `cause`: the message says how
  // something outside the conversation stands now, its worker or the remediation it worked on.
  z.object({ status: z.literal("stopped"), message: z.string().optional(), cause: z.enum(["no_worker", "remediation_over"]).optional() }),
  // `recovering`: an interrupted run that goes on by itself; `message` says what it waits for.
  z.object({ status: z.literal("paused"), message: z.string(), recovering: z.literal(true).optional() }),
]);

// Streaming state schema
const streamingStateSchema = z
  .object({
    text: z.string().optional(),
    thinking: z.string().optional(),
    tool: z.record(z.string(), z.string()).optional(),
    toolMeta: z.record(z.string(), z.object({ name: z.string() })).optional(),
  })
  .nullable();

// The speed and Daybreak a session runs with, named only when they aren't the default (Standard, off).
const chosenOptionFields = { speed: modelSpeedSchema.optional(), daybreak: z.boolean().optional() };

// Message context schema: the mode, provider, model and its options (effort,
// speed, Daybreak) a message is sent with. A model is named with its connection; a message
// that names no model runs on its project and branch's default model at its
// default effort.
const messageContextSchema = z
  .object({
    mode: chatModeSchema,
    workspaceStartCommitHash: z.string().optional(),
    connection: modelConnectionSchema.optional(),
    model: modelIdSchema.optional(),
    ...modelRunOptionFields,
  })
  .refine((context) => !context.model || !!context.connection, { message: "A model is named with its connection", path: ["connection"] });
// The context of a recorded message is display data: one queued before Plan
// mode was removed still names it, and an older one names a
// tier instead of a model, so any recorded mode is accepted and a field that
// is not well formed reads as absent. A connection its reader isn't told stays null.
const recordedMessageContextSchema = z.object({
  mode: z.string().transform((mode) => mode as z.infer<typeof chatModeSchema>),
  workspaceStartCommitHash: z.string().optional(),
  connection: z.unknown().optional().transform((connection) => (connection === null ? null : modelConnectionOf(connection))),
  model: z.unknown().optional().transform((model) => (typeof model === "string" && model.trim() ? model : undefined)),
  effort: z.unknown().optional().transform((effort) => (isModelEffort(effort) ? effort : undefined)),
  speed: z.unknown().optional().transform((speed) => (isModelSpeed(speed) ? speed : undefined)),
  daybreak: z.unknown().optional().transform((daybreak) => (typeof daybreak === "boolean" ? daybreak : undefined)),
});

const envVarInputSchema = z
  .object({
    name: z.string(),
    value: z.string(),
    secret: z.boolean().optional(),
    // The lifetime the user chose for this value; naming none takes the request's suggestion.
    ...envLifetimeUpdateFields,
  })
  .refine(oneLifetime, ONE_LIFETIME);

const pendingEnvResponseSchema = z
  .object({
    values: z.array(envVarInputSchema),
    additionalContext: z.string().optional(),
  })
  .refine((response) => response.values.some(({ value }) => value.trim().length > 0) || Boolean(response.additionalContext?.trim()), {
    message: "Provide at least one non-empty environment value or additional context",
  });

/**
 * How a message reaches a busy agent: `queue` waits for the current turn to end
 * (the default when absent), `steer` lands after the agent's next tool results,
 * `force` replaces the agent's current tool round.
 */
export const messageDeliverySchema = z.enum(["queue", "steer", "force"]);

/**
 * Server-derived provenance of a user-role message (see shared/message-origin.ts).
 * Only ever emitted by the server; request payloads never accept it.
 */
export const messageOriginSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unattributed") }),
  // `sentBy`: the teammate who wrote it with the owner's prompt access.
  z.object({ kind: z.literal("user"), sentBy: z.object({ userId: z.string().min(1), name: z.string(), handle: z.string() }).optional() }),
  z.object({ kind: z.literal("agent"), sessionId: z.string().min(1), sessionName: z.string().optional(), workerLabel: z.string().min(1) }),
  z.object({ kind: z.literal("worker"), workerLabel: z.string().min(1) }),
  z.object({ kind: z.literal("platform"), sessionId: z.string().min(1).optional(), sessionName: z.string().optional() }),
]);

const chatMessagePayloadSchema = z.object({
  message: z.string(),
  attachments: messageAttachmentsSchema.optional(),
  sender: messageSenderSchema().optional(),
  context: messageContextSchema,
  answers: z.array(userAnswerSchema).optional(),
  envResponse: pendingEnvResponseSchema.optional(),
  /** The request to the user this message replies to. */
  reply: userRequestReplySchema.optional(),
  optimisticResponseId: z.string().optional(),
  /** Branch this message directly from a recorded node; null starts a new root branch. */
  parentNodeId: z.string().min(1).nullable().optional(),
  /** What continuing the chat decides where that is a choice: whether the
   * sessions stopped together with it continue too, and, for an edit from `parentNodeId`, what becomes of the subagents
   * started after it and whether the conversation switches back to the branch it was on there. A choice left open
   * is refused: 409 `continue_choice_required`. */
  choices: continueChoicesSchema.optional(),
  delivery: messageDeliverySchema.optional(),
  workerLabel: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/).optional(),
});

// Queued message payload schema
const queuedMessageSchema = z.object({
  key: z.string(),
  queuedAt: z.string().datetime(),
  // While an editor holds it (shared/queued-message-hold.ts): when the server lets it go unless the hold is renewed.
  heldUntil: z.string().datetime().optional(),
  // A message sent with otti keeps the worker it was accepted on, which this names: an edit changes its text, files and
  // model, never its worker.
  fixedWorker: z.string().optional(),
  value: z.object({
    message: z.string(),
    attachments: messageAttachmentsSchema.optional(),
    context: recordedMessageContextSchema,
    answers: z.array(userAnswerSchema).optional(),
    envResponse: pendingEnvResponseSchema.optional(),
    reply: userRequestReplySchema.optional(),
    optimisticResponseId: z.string().optional(),
    sender: z.string().trim().min(1).optional(),
    origin: messageOriginSchema.optional(),
    parentNodeId: z.string().min(1).nullable().optional(),
    delivery: messageDeliverySchema.optional(),
    workerLabel: z.string().optional(),
  }),
});

const queueVersionSchema = z.object({
  epoch: z.string(),
  revision: z.number(),
});

// AI provider schema
const aiProviderSchema = aiProviderTypeSchema;
const aiProviderSourceSchema = z.enum(["account", "project", "branch"]);
const aiProviderActiveConnectionIdsSchema = z.object({
  anthropic_api_key: z.string().optional(),
  openai_api_key: z.string().optional(),
  bedrock: z.string().optional(),
  openai_compatible: z.string().optional(),
});
const aiProviderOverrideSchema = z.object({
  id: z.string(),
  source: z.enum(["project", "branch"]),
  userId: z.string(),
  projectId: z.string(),
  branchName: z.string().optional(),
  provider: aiProviderSchema,
  activeConnectionIds: aiProviderActiveConnectionIdsSchema,
  // The override's default model, one of its connection's models;
  // null or no longer offered: that connection's first model.
  defaultModelId: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

// A connection's models: each with the efforts it accepts and its
// default effort (shared/model-catalog.ts), the provider's. A write sends the
// whole catalog, which the server validates for the connection's kind.
const connectionModelCatalogSchema = modelCatalogSchema;
// The default effort chosen for each of a connection's models in Settings →
// Models, by model ID: it overrides
// the catalog's `defaultEffort`. A write that sends it replaces the
// connection's choices (each one an effort its model takes); one that doesn't
// keeps them.
const connectionDefaultEffortsSchema = defaultEffortsSchema;
// A stored catalog as reads return it: a catalog that can't be read (one
// stored in an older format, until it is migrated) is left out and
// `modelCatalogUnreadable` is set. `defaultEfforts` holds the default efforts
// chosen for its models, absent when none is; one a model no longer takes
// stays listed, and that model runs at the provider's default.
const storedConnectionCatalogFields = {
  modelCatalog: modelCatalogSchema.optional(),
  modelCatalogUnreadable: z.boolean().optional(),
  defaultEfforts: z.record(z.string(), modelEffortSchema).optional(),
  // Model IDs turned off in Settings → Models, absent when none is.
  disabledModelIds: z.array(z.string()).optional(),
};
// A model as the composer, the launch dialog and settings offer it: its
// `defaultEffort` is the one it runs at when a message names none, the
// default effort chosen for it in Settings → Models, else the provider's, and
// `speeds` and `daybreak` are what it offers beside Standard speed.
const offeredModelSchema = z.object({
  modelId: z.string(),
  displayName: z.string().optional(),
  description: z.string().max(MODEL_DESCRIPTION_MAX_LENGTH).optional(),
  efforts: z.array(modelEffortSchema),
  defaultEffort: modelEffortSchema.optional(),
  ...offeredOptionsSchema.shape,
  contextWindow: z.number(),
});
// Chat session schema (full session state)

/**
 * Windowed conversation request. `conversation.responses` holds the last
 * `window` items of the displayed path (40 by default), or those around an
 * item, and `conversation.window` describes them and the rest of the path.
 * With `sections`, that description has gaps for the parts of a long path it
 * doesn't show (`shared/chat-window.ts`).
 */
const chatWindowQuerySchema = z.object({
  window: z.coerce.number().int().min(1).max(200).optional(),
  sections: z.coerce.number().int().min(0).max(1).optional(),
  through: z.string().optional(),
  around: z.string().optional(),
});

const chatSessionSchema = z.object({
  pendingWorker: sessionTransferSchema.nullable().optional(),
  target: sessionTargetSchema,
  conversation: conversationSchema,
  agentRunning: z.boolean(),
  status: agentStatusSchema,
  statusVersion: z.number().int().nonnegative(),
  streaming: streamingStateSchema,
  muted: z.boolean().default(false),
  muteRevision: z.number().int().nonnegative().default(0),
  queuedMessages: z.array(queuedMessageSchema),
  queueVersion: queueVersionSchema,
  hasPendingTools: z.boolean(),
  resumeState: z.discriminatedUnion("resumable", [
    z.object({ resumable: z.literal(false) }),
    z.object({
      resumable: z.literal(true),
      reason: z.enum(["recovery", "model_failure", "stopped", "interrupted", "unprocessed_input", "pending_tool_results", "pending_tool_calls", "queued_messages"]),
      requiresConfirmation: z.boolean(),
      pendingToolNames: z.array(z.string()).optional(),
      recovery: z.object({ runId: z.string(), revision: z.number().int().nonnegative(), epoch: z.number().int().positive() }).optional(),
      // A model failure that a message ends by itself, without a Resume.
      safetyRefusal: z.literal(true).optional(),
      teamModelGone: z.literal(true).optional(),
      agentRefused: z.literal(true).optional(),
    }),
  ]),
  // Requests to the user open on the selected path.
  pendingRequests: z.array(userRequestSummarySchema).optional(),
  provider: aiProviderSchema.nullable(),
  providerSource: aiProviderSourceSchema.optional(),
  fixedMode: chatModeSchema.nullable().optional(),
  workerLabel: z.string().nullable(),
  branchName: z.string().nullable(),
  hasBranchHistory: z.boolean().optional(),
  // The plan file the agent shows the user; the chat renders its synchronized copy.
  shownPlan: z.string().nullable().optional(),
  // The model step the context panel describes.
  contextStepId: z.string().nullable().optional(),
  // The context reset whose fresh context's first request the panel shows while no request of it exists.
  contextResetId: z.string().nullable().optional(),
  // Which agent of Your agents may run the next turn (shared/cli-binding.ts); a team member learns only that one runs it
  // in a session of its own, which can't go back, and never on which computer.
  cliBinding: cliBindingSchema.optional(),
  // It goes on with an agent of Your agents, whose own session has its context, so nobody else can compact it.
  agentKeepsContext: z.boolean().optional(),
  // The teammate with prompt access who took it back to the point it continues from, until its next message.
  headMovedBy: z.object({ userId: z.string(), name: z.string(), handle: z.string() }).nullable().optional(),
  // The drafts saved in it instead of sent, newest first: by its owner, a teammate with prompt access or an agent with
  // otti. For its owner and the members it is shared with, never for a published conversation's readers.
  drafts: z.array(sessionDraftSchema).optional(),
  // The messages pinned in it, for everyone who reads it (shared/chat-pins.ts).
  pins: z.array(z.object({ itemId: z.string(), detached: z.literal(true).optional() })).optional(),
  // Its conversation's archive: read-only, out of its owner's lists, quiet.
  archive: sessionArchiveViewSchema.nullish(),
});

const projectIconInputSchema = z.object({ color: z.enum(ICON_COLORS).optional(), text: z.string().max(100).optional() });
const r5dctlProjectSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  archive: projectArchiveStateSchema.nullable().optional(),
  // The project's own Git identity (null: the account's) and co-author credit (null: as the account chose).
  gitIdentity: gitIdentitySchema.nullable().optional(),
  gitCoAuthorEnabled: z.boolean().nullable().optional(),
  // What its owner chose of its icon (shared/project-icon.ts); null: all of it is automatic.
  icon: z.object({ color: z.string().optional(), text: z.string().optional() }).nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const r5dctlProjectDescriptionSchema = r5dctlProjectSchema;

const r5dctlBranchSchema = z.object({
  branchName: z.string(),
  // Null for a name that only has chats and no managed branch.
  branchId: z.string().nullable(),
  sessionCount: z.number(),
  lastSessionAt: z.string().nullable(),
  deletion: projectBranchDeletionStateSchema.nullable(),
  // Set for an archived branch (listed with `archived=include|only`); its
  // `branchId` is the archived incarnation's.
  archived: archivedBranchSchema.omit({ id: true, branchName: true, sessionCount: true, lastSessionAt: true }).nullable().optional(),
  // The branch's stored state; an archived branch
  // keeps its last one. Null for a name with chats only.
  state: branchStateSchema.nullable(),
});

// A branch creation seen through r5dctl, minus its commit hashes: a hash goes
// stale as soon as the branch commits, so callers read branch state with git
// in the checkout. The creation runs in the request and answers with the
// ready branch; every worker receives its files and installs its checkout.
const r5dctlBranchOperationSchema = z.object({
  id: z.string(),
  branchName: z.string(),
  source: worktreeSourceSchema,
  workingTree: projectWorktreeWorkingTreeModeSchema,
  status: z.literal("ready"),
  createdAt: z.string(),
  updatedAt: z.string(),
  readyAt: z.string().optional(),
  sessionPath: z.string(),
});

/** Durable execution state shared with session status, including waits and recovery barriers. `recovering`: a run
 * interrupted by a platform failure is checked and continued automatically (`paused` once that recovery stopped). */
const r5dctlSessionRunStateSchema = z.enum(["running", "recovering", "stopping", "paused", "stopped", "provisioning", "queued", "idle", "waiting", "failed", "completed"]);

const sessionClaimTopicSchema = z.string().trim().min(1).max(120);
/** Lifetime of a claim in seconds, 30 minutes when omitted; the server clamps to one minute and one day. */
const sessionClaimTtlSchema = z.number().int().min(1).max(86_400).optional();
/**
 * The project branch a claim command acts on instead of the acting session's
 * own branch. `projectId` accepts a project id or slug; the scope
 * must belong to the acting user, and a scope it may not use is a 404 that
 * never reveals whether the project exists.
 */
const sessionClaimScopeSchema = z.object({ projectId: z.string().trim().min(1), branchName: z.string().trim().min(1) });
const sessionClaimSchema = z.object({
  topic: z.string(),
  projectId: z.string(),
  /** The slug of the scope project; older servers omit it. */
  projectPath: z.string().optional(),
  branchName: z.string(),
  holderSessionId: z.string(),
  holderSessionName: z.string().nullable(),
  /** The holder session's own project branch; a holder native to another branch is foreign to this scope. Older servers omit both. */
  holderProjectId: z.string().nullable().optional(),
  holderBranchName: z.string().nullable().optional(),
  holderUserId: z.string(),
  generation: z.number().int().positive(),
  note: z.string().nullable(),
  acquiredAt: z.string(),
  renewedAt: z.string(),
  /** Null only for an implicit `checkout` holder: a session native to the branch holds it until it is idle. */
  expiresAt: z.string().nullable(),
  expired: z.boolean(),
  /** A synthetic record for a busy native session (running, queued or waiting); nothing is stored for it. */
  implicit: z.boolean().optional(),
  /** What an implicit holder is doing: `running`, `queued`, `waiting`, `recovering` (an interrupted run recovering automatically) or `paused` (its recovery stopped). Only implicit records carry it. */
  holderRunState: r5dctlSessionRunStateSchema.optional(),
  /** Whether the acting session of the request holds it. */
  heldByActor: z.boolean(),
});
/**
 * Sent only with an acquired or renewed cross-scope `checkout` claim: whether
 * commands the acting session starts while holding it fence the claimed
 * checkout on its bound worker. No worker does, so `fenceExtended` is always
 * false, and `fenceDetail` says what that means; the claim coordinates between
 * sessions either way.
 */
const sessionClaimFenceSchema = {
  fenceExtended: z.literal(false).optional(),
  fenceDetail: z.string().optional(),
  /**
   * With an acquired or renewed cross-scope `checkout` claim: the busy
   * sessions native to the claimed branch. Each holds that checkout
   * implicitly and may write in it; omitted when there are none.
   */
  nativeHolders: z.array(sessionClaimSchema).optional(),
};
const sessionClaimErrorResponses = {
  [Status.BadRequest]: z.object({ error: z.string() }),
  [Status.Forbidden]: z.object({ error: z.string() }),
  [Status.NotFound]: z.object({ error: z.string() }),
};

const r5dctlSessionSummarySchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  branchName: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  // Live state at the time of the call and the time of the last conversation write; older servers omit both.
  runState: r5dctlSessionRunStateSchema.optional(),
  lastActivityAt: z.string().optional(),
});

const r5dctlSessionListEntrySchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  projectId: z.string().nullable(),
  projectPath: z.string().nullable(),
  branchName: z.string().nullable(),
  parentSessionId: z.string().nullable(),
  childCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  runState: r5dctlSessionRunStateSchema,
  lastActivityAt: z.string().optional(),
  // A teammate's session the caller reads through a team: whose it
  // is, and the team it is read through with its page there. Its owner's
  // project ID stays out (projectId null), as on team pages; projectPath is
  // the owner's project slug.
  owner: z.object({ id: z.string(), name: z.string(), handle: z.string(), avatarUrl: z.string().nullable() }).optional(),
  shared: z.object({ team: z.object({ slug: z.string(), name: z.string() }), path: z.string() }).optional(),
  // A conversation published to the web that the caller reads as anyone does: its page.
  // Where it works stays out (projectId, projectPath and branchName null).
  published: z.object({ path: z.string() }).optional(),
  // `get sessions <project>`: the folder of the caller's sidebar the chat is in, null for none.
  folder: chatFolderSchema.nullable().optional(),
});

/** A conversation another person shares with one of the caller's teams: where its team page reads it. */
const conversationSearchSharedSchema = z.object({ teamSlug: z.string(), ownerHandle: z.string(), path: z.string() }).nullable();

/** A link into the session's transcript (shared/transcript-link.ts): an item
 * of it (`?item=`) or a tool call (`?call=`). */
const transcriptLinkSchema = z.object({ kind: z.enum(TRANSCRIPT_LINK_KINDS), id: z.string() });

/** One match of a conversation search. */
const conversationSearchHitSchema = z.object({
  sessionId: z.string(),
  sessionName: z.string().nullable(),
  projectId: z.string().nullable(),
  projectSlug: z.string().nullable(),
  branchName: z.string().nullable(),
  nodeId: z.string(),
  part: z.string(),
  kind: z.enum(CONVERSATION_SEARCH_KINDS),
  author: z.string().nullable(),
  authorSessionId: z.string().nullable(),
  // Who wrote a person's message where that isn't surely the conversation's owner: a teammate with prompt access, or a
  // member in a chat of their team's own. `you`: the caller.
  writer: z.object({ name: z.string(), you: z.boolean() }).nullable(),
  toolName: z.string().nullable(),
  createdAt: z.string(),
  snippet: z.string(),
  matchStart: z.number().int().nonnegative(),
  matchEnd: z.number().int().nonnegative(),
  // Every match in the snippet, [start, end) in UTF-16 offsets, in order: the words the search page bolds.
  highlights: z.array(z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])),
  // Where it is in its transcript (`?item=`/`?call=`, or `?match=` by its node when its history was in cold storage).
  link: transcriptLinkSchema.nullable(),
  shared: conversationSearchSharedSchema,
  // Its conversation is archived: search still finds it, marked so.
  archived: z.boolean().optional(),
  // The session its conversation is a sub-agent of, when the caller reads that one too.
  parentSessionId: z.string().nullable(),
});

/** One page of `r5dctl search`. */
const conversationSearchPageSchema = z.object({
  results: z.array(conversationSearchHitSchema),
  // First page only: the session whose ID the query is, and the sessions found by their name as the search page finds
  // them (none with `kind` or `from`; within `since` and `until`, those that changed in that time).
  sessions: z.array(z.object({
    id: z.string(),
    name: z.string().nullable(),
    projectId: z.string().nullable(),
    projectSlug: z.string().nullable(),
    branchName: z.string().nullable(),
    updatedAt: z.string(),
    shared: conversationSearchSharedSchema,
    archived: z.boolean().optional(),
    // The session it is a sub-agent of, when the caller reads that one too.
    parentSessionId: z.string().nullable(),
  })),
  nextCursor: z.string().nullable(),
  pendingSessions: z.number().int().nonnegative(),
  // The filters it applied: `me` only the caller's own messages (else null); false when it left sub-agents out.
  from: z.enum(SEARCH_FROM).nullable(),
  subagents: z.boolean(),
});

/** One page of the search page's sessions: a result per session, with
 * its best matches, and the counts of the whole search. */
const sessionSearchPageSchema = z.object({
  results: z.array(z.object({
    id: z.string(),
    name: z.string().nullable(),
    // The caller's own project; null in the account workspace and for a teammate's session (its owner's project).
    projectId: z.string().nullable(),
    projectSlug: z.string().nullable(),
    branchName: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    lastMatchAt: z.string().nullable(),
    matches: z.number().int().nonnegative(),
    // Its name holds every word of the search (as words' beginnings); the search is its ID.
    nameMatch: z.boolean(),
    idMatch: z.boolean(),
    // The sub-agent's parent, when the caller reads it too, with where it is (a teammate's on its team's page).
    parent: z.object({
      id: z.string(),
      name: z.string().nullable(),
      projectId: z.string().nullable(),
      branchName: z.string().nullable(),
      shared: z.object({ teamSlug: z.string(), path: z.string() }).nullable(),
    }).nullable(),
    shared: z.object({
      teamSlug: z.string(),
      teamName: z.string(),
      owner: z.object({ id: z.string(), name: z.string(), handle: z.string(), avatarUrl: z.string().nullable() }),
      // One of the team's own chats, on its workers: nobody shares it, and its owner is the team.
      teamChat: z.boolean(),
      path: z.string(),
    }).nullable(),
    archived: z.boolean(),
    hits: z.array(conversationSearchHitSchema),
  })),
  total: z.number().int().nonnegative(),
  totalMatches: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  sort: z.enum(SESSION_SEARCH_SORTS),
  pendingSessions: z.number().int().nonnegative(),
  tookMs: z.number().int().nonnegative(),
});
export type SessionSearchPageView = z.infer<typeof sessionSearchPageSchema>;
export type SessionSearchResultView = SessionSearchPageView["results"][number];
export type ConversationSearchHitView = z.infer<typeof conversationSearchHitSchema>;

const r5dctlSessionDescriptionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  projectPath: z.string(),
  projectName: z.string(),
  branchName: z.string(),
  name: z.string().nullable(),
  fixedMode: chatModeSchema.nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  // `describe session` only, for agents that look these up instead of reading
  // them in their system prompt: who gave the name,
  // the plan shown to the user, the conversation's worker (expand-only), and
  // the model, effort and provider its current input runs on, or its scope's
  // default when no input chose one (null when none is set up).
  nameState: z.enum(["unnamed", "message", "r5d", "agent", "user", "unrecorded"]).optional(),
  shownPlan: z.string().nullable().optional(),
  workerLabel: z.string().nullable().optional(),
  runState: r5dctlSessionRunStateSchema.optional(),
  lastActivityAt: z.string().optional(),
  // `describe session` and `sessions recent`: the session that started this one (null: a chat's main session), and the
  // folder of the caller's sidebar its chat is in, null for none.
  parentSessionId: z.string().nullable().optional(),
  folder: chatFolderSchema.nullable().optional(),
  model: z.string().nullable().optional(),
  effort: modelEffortSchema.nullable().optional(),
  ...chosenOptionFields,
  provider: z.string().nullable().optional(),
});

const r5dctlEnvVarSchema = z.object({
  name: z.string(),
  description: z.string().min(1),
  secret: z.boolean().optional(),
  // The lifetime the agent suggests: a reply that names none gets it.
  expiresAt: z.string().optional(),
  deleteAfter: z.string().optional(),
  ttl: z.string().optional(),
});

const projectEnvValueSchema = z.object({
  description: z.string().min(1),
  secret: z.boolean(),
  value: z.string().nullable(),
  // A secret with a saved value that this answer leaves out (`value` null): a browser session gets no secret's value in
  // the list, and shows one with `revealProjectEnvValue`.
  hidden: z.boolean().optional(),
  ...envLifetimeStateFields,
  ...environmentEnteredFields,
});

// Naming none of expiresAt, deleteAfter and ttl keeps the variable's lifetime; naming any sets it.
const projectEnvUpdateSchema = z
  .object({
    description: z.string().min(1),
    secret: z.boolean().optional(),
    value: z.string().nullable().optional(),
    ...envLifetimeUpdateFields,
  })
  .refine(oneLifetime, ONE_LIFETIME);

const r5dctlConversationQuerySchema = z.object({
  format: z.enum(["human", "raw"]).optional(),
  tools: z.enum(["include", "exclude"]).optional(),
  system: z.enum(["include", "exclude"]).optional(),
  // The items the answer holds beside the text: all of them, those of a long conversation's end, or none.
  items: z.enum(["all", "end", "none"]).optional(),
});

const r5dctlConversationResponseSchema = z.object({
  session: r5dctlSessionDescriptionSchema,
  conversation: conversationSchema,
  // The active branch's nodes, from the first to the head.
  thread: z.array(z.any()),
  // The active branch as the agent's model sees it, rendered as the query asks.
  agentText: z.string(),
  pendingQuestions: z.array(aiQuestionSchema),
  requestedEnvs: z.array(r5dctlEnvVarSchema),
});

const r5dctlConversationWorkDetailSchema = z.enum(["compact", "summary", "full"]);

const r5dctlConversationOverviewViewSchema = z.enum(["standard", "skeleton"]);

const r5dctlConversationWorkCallsSchema = z.string().regex(/^[0-9]+(?:-[0-9]+)?$/);

const r5dctlConversationWorkPollsSchema = z.enum(["fold", "include"]);

const r5dctlConversationWorkMetadataSchema = z.object({
  id: z.string(),
  callCount: z.number().int().nonnegative(),
  thinkingCount: z.number().int().nonnegative(),
});

const r5dctlConversationTurnInProgressSchema = z.object({
  state: z.enum(["pending_user_message", "pending_tools", "pending_tool_results"]),
  pendingCallCount: z.number().int().nonnegative(),
  lastNodeTimestamp: z.string(),
  lastNodeId: z.string(),
});

const r5dctlConversationOverviewResponseSchema = z.object({
  session: r5dctlSessionDescriptionSchema,
  overviewText: z.string(),
  view: r5dctlConversationOverviewViewSchema.optional(),
  // Which active-thread turns the text covers; a turn is one user-role message plus the agent work after it.
  range: z.object({
    totalTurns: z.number().int().nonnegative(),
    firstTurn: z.number().int().nonnegative(),
    lastTurn: z.number().int().nonnegative(),
    earlierTurnsOmitted: z.number().int().nonnegative(),
    omittedTurns: z.object({ firstStartNodeId: z.string(), lastStartNodeId: z.string() }).optional(),
    textTruncated: z.boolean(),
  }),
  turnInProgress: r5dctlConversationTurnInProgressSchema.nullable().optional(),
  works: z.array(r5dctlConversationWorkMetadataSchema),
  pendingQuestions: z.array(aiQuestionSchema),
  requestedEnvs: z.array(r5dctlEnvVarSchema),
});

const r5dctlConversationNodeResponseSchema = z.object({
  session: r5dctlSessionDescriptionSchema,
  nodeId: z.string(),
  node: conversationNodeSchema,
  previousNodeId: z.string().nullable(),
  nextNodeIds: z.array(z.string()),
  activeNextNodeId: z.string().nullable(),
  onActiveBranch: z.boolean(),
  workId: z.string().nullable(),
});

const r5dctlConversationWorkResponseSchema = z.object({
  session: r5dctlSessionDescriptionSchema,
  work: r5dctlConversationWorkMetadataSchema,
  detail: r5dctlConversationWorkDetailSchema,
  calls: z
    .object({
      first: z.number().int().positive(),
      last: z.number().int().positive(),
    })
    .optional(),
  workText: z.string(),
});

const r5dctlConversationHeadResponseSchema = z.object({
  session: r5dctlSessionDescriptionSchema,
  head: z.string(),
  revision: z.number().int().nonnegative(),
});

const r5dctlConversationForkResponseSchema = z.object({
  session: r5dctlSessionDescriptionSchema,
  sourceSessionId: z.string(),
  forkedFromNodeId: z.string(),
  copiedNodeCount: z.number().int().nonnegative(),
});

const r5dctlSessionRunStatusSchema = z.enum(["stopping", "idle", "provisioning", "queued", "running", "recovering", "waiting", "paused", "completed", "failed", "stopped"]);

const r5dctlConversationLastMessageResponseSchema = z.object({
  session: r5dctlSessionDescriptionSchema,
  // The session's execution status, as `session status` reports it.
  status: r5dctlSessionRunStatusSchema,
  // The agent's newest message with text on the active thread; null before it has written any.
  message: z
    .object({
      nodeId: z.string(),
      timestamp: z.string(),
      content: z.string(),
      // The agent's turn ended with this message: it calls no tools and nothing follows it on the thread.
      final: z.boolean(),
    })
    .nullable(),
});

const sessionProgressSchema = z.object({ nodeId: z.string(), type: z.string(), at: z.string(), toolName: z.string().optional() });
// What a queued input changes the conversation's model to once it is delivered; a teammate's or a published
// session's reader gets no provider: a connection's name stays its owner's.
const queuedInputModelSchema = z.object({ id: z.string(), effort: modelEffortSchema.nullable(), ...chosenOptionFields, provider: z.string().nullable().optional() });
// The model, effort and provider a conversation's head runs on (R5dctlSessionModel in r5d-api): `resolved`
// (a null effort: the model takes none), `unavailable` (what the head selects can't run, `reason`; nulls are not
// known) or `unknown` (its history can't be read, `reason`). `source`: an input on the head's path chose the
// model, or the default model runs.
const sessionModelSchema = z.object({
  state: z.enum(["resolved", "unavailable", "unknown"]),
  id: z.string().nullable(),
  effort: modelEffortSchema.nullable(),
  ...chosenOptionFields,
  provider: z.string().nullable().optional(),
  source: z.enum(["input", "default"]).nullable(),
  reason: z.string().optional(),
});
const sessionObservationFields = {
  pendingBrowserAction: z.object({ id: z.string(), action: z.string(), hostname: z.string(), resourceId: z.string(), instanceId: z.string(), state: z.enum(["pending", "unknown"]), startedAt: z.string(), ageMs: z.number().nonnegative(), message: z.string() }).nullable().optional(),
  pendingWorker: sessionTransferSchema.nullable().optional(),
  execution: z
    .object({
      phase: z.string(),
      runId: z.string().nullable(),
      generationState: z.enum(["running", "completed", "cancelled", "waiting", "unknown"]).nullable(),
    })
    .optional(),
  taskOutcome: z.literal("unknown").optional(),
  progress: z
    .object({
      transcript: sessionProgressSchema.nullable(),
      model: sessionProgressSchema.nullable(),
      tool: sessionProgressSchema.nullable(),
    })
    .optional(),
  wait: z
    .object({
      kind: z.enum(["durable", "provider", "interactive"]),
      reason: z.string().nullable(),
      until: z.string().nullable(),
      wakeConditions: z.array(z.string()),
    })
    .nullable()
    .optional(),
  blockers: z
    .array(
      z.object({
        kind: z.enum([
          "manual_stop",
          "model_failure",
          "interrupted",
          "stop_pending",
          "workspace_remediation",
          // The session's worker is switching releases; it continues automatically.
          "worker_update",
          // A maintenance pause covers the session; it continues automatically.
          "maintenance",
          // The session's worker is offline; it continues once the worker reconnects.
          "worker_offline",
          // The session's worker is connected but takes no work (its keeper doesn't renew its authority); it
          // continues once the worker takes work again.
          "worker_not_taking_work",
          // The session stopped without a usable worker; selecting one continues it.
          "worker_required",
          // The computer that the session's agent of Your agents runs on isn't connected; it continues once that is back.
          "agent_host_away",
          // As many agents run as its account, or the server, runs at once; it starts by itself when one finishes.
          "agents_at_once",
          "receipt_reconciliation",
          "interactive_input",
          "passive",
        ]),
        action: z.string(),
        incidentId: z.string().optional(),
        remediationSessionId: z.string().optional(),
        incidentKind: z.string().optional(),
        pauseId: z.string().optional(),
        /** `maintenance`: since when; `worker_not_taking_work`: since when the worker has taken no work (its clock). */
        since: z.string().optional(),
        until: z.string().nullable().optional(),
        /** `worker_offline`, `worker_not_taking_work` and `worker_required`: the worker the session is bound to, null when none is selected. */
        workerLabel: z.string().nullable().optional(),
      }),
    )
    .optional(),
  queuedInputs: z
    .object({
      total: z.number().int().nonnegative(),
      items: z.array(z.object({
        id: z.string(), kind: z.string(), sequence: z.number(), acceptedAt: z.string(),
        // A message's sender (prompt, steer or force) as its attribution header names it.
        from: z.string().optional(),
        model: queuedInputModelSchema.optional(),
      })),
      truncated: z.boolean(),
    })
    .optional(),
};

const r5dctlSessionRunResponseSchema = z.object({
  ...sessionObservationFields,
  sessionId: z.string(),
  branchName: z.string(),
  // Launch-time worktree origin for new-worktree runs; null for a run on an existing worktree.
  sourceBranch: z.string().nullable(),
  workingTree: projectWorktreeWorkingTreeModeSchema.nullable(),
  baselineCommit: z.string().nullable(),
  workspaceHead: z.string().nullable(),
  worker: z.string(),
  status: r5dctlSessionRunStatusSchema,
  runStatus: r5dctlSessionRunStatusSchema,
  generation: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  queuedAt: z.string().optional(),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  failedAt: z.string().optional(),
  stoppedAt: z.string().optional(),
  error: z.string().optional(),
  // Worker queue state of a new worktree's creation: only while provisioning, and only from a worker that receipts it.
  provisioningQueuePosition: z.number().int().nonnegative().optional(),
  provisioningQueuedAt: z.string().optional(),
  // Legacy, no longer sent: a reported hash goes stale, so branch state is read with git in the worker checkout.
  headCommit: z.string().nullable().optional(),
  headCommitError: z.string().optional(),
  summary: z.string(),
  diffSummary: z.string(),
  sessionPath: z.string(),
  sessionUrl: z.string().optional(),
  parentSessionId: z.string().optional(),
  // A subagent detached from the session that started it: that session and when.
  detachedFrom: z.object({ sessionId: z.string(), at: z.string() }).optional(),
  // Child activity with bounded detail and full totals.
  childSessions: z.object({ total: z.number().int().nonnegative(), active: z.number().int().nonnegative(), items: z.array(z.object({ sessionId: z.string(), name: z.string().nullable(), status: z.string(), updatedAt: z.string() })).optional(), truncated: z.boolean().optional() }).optional(),
  // Advisory notices about the run's branch at the time of the call (for example a foreign `checkout` claim); omitted when there are none.
  warnings: z.array(z.string()).optional(),
  model: sessionModelSchema.optional(),
  // What a Stop and a continuation of the session need, on `session status` only:
  // the choices each leaves open name the flags its refusal asks for. `pausedQuietly`: the user stopped it without
  // telling the agent that started it.
  choices: z.object({ stop: stopChoicePlanSchema, continue: continueChoicePlanSchema.optional(), pausedQuietly: z.boolean().optional() }).optional(),
});

const sessionMessageBlockerSchema = z.discriminatedUnion("reason", [
  z.object({ reason: z.literal("pending_tool_replay"), pendingToolNames: z.array(z.string()) }),
  z.object({ reason: z.literal("manual_stop") }),
  z.object({ reason: z.literal("model_failure") }),
  z.object({ reason: z.literal("worker_recovery") }),
  z.object({ reason: z.literal("interactive_input"), questionIds: z.array(z.string()), environmentRequest: z.boolean() }),
  z.object({ reason: z.literal("explicit_continuation_required") }),
  z.object({ reason: z.literal("workspace_remediation"), needsUser: z.enum(REMEDIATION_NEEDS).nullable().optional() }),
  z.object({ reason: z.literal("superseded_message") }),
]);

const r5dctlMessageDeliverySchema = z
  .object({
    messageId: z.string(),
    queueId: z.string().nullable(),
    status: z.enum(["queued", "starting", "started", "steered", "forced", "blocked", "recorded", "quiet"]),
    blocker: sessionMessageBlockerSchema.nullable(),
    // The worker the input was accepted on: the recipient reads it there.
    worker: z.string(),
    // The move to another worker the input made before it was accepted
    // (`moveTo`); null when it moved nothing, which is always without `moveTo`.
    move: z.object({ from: z.string().nullable(), to: z.string() }).nullable(),
  })
  .refine((delivery) => (delivery.status === "blocked") === (delivery.blocker !== null), "Only blocked delivery has a blocker");

/**
 * Where an r5dctl input to an existing session (a prompt, an answer) is
 * delivered. With neither field, on the worker the session runs on
 * now: an input never moves its recipient by surprise. `worker` names where
 * the sender expects it to run: on another worker the input is refused (409
 * `recipient_on_another_worker`), nothing delivered or moved. `moveTo` moves
 * an idle or stopped session to that worker first; the receipt (`move`) and
 * the header the recipient reads both say so. At most one of the two.
 */
const r5dctlInputWorkerFields = {
  worker: z.string().min(1).optional(),
  moveTo: z.string().min(1).optional(),
};

/**
 * Sent in place of the run status when a request was accepted but its session
 * status could not be read afterwards. The request's own receipt beside
 * it (message delivery, resume, or the started session) is authoritative.
 */
const r5dctlSessionStatusUnavailableSchema = z.object({
  sessionId: z.string(),
  sessionPath: z.string().optional(),
  sessionUrl: z.string().optional(),
  statusUnavailable: z.object({ error: z.string() }),
});

/** A run status, or its unavailability, after an accepted request. */
function r5dctlAcceptedResponseSchema<T extends z.ZodRawShape>(receipt: T) {
  return z.union([r5dctlSessionRunResponseSchema.extend(receipt), r5dctlSessionStatusUnavailableSchema.extend(receipt)]);
}

const r5dctlSessionPromptResponseSchema = r5dctlAcceptedResponseSchema({ messageDelivery: r5dctlMessageDeliverySchema });
/** A dismissal's receipt also names the request it dismissed, and
 * whether it was quiet: closed without telling the asking agent. */
const r5dctlSessionDismissResponseSchema = r5dctlAcceptedResponseSchema({
  messageDelivery: r5dctlMessageDeliverySchema,
  dismissed: z.object({ toolCallId: z.string(), toolName: z.string(), summary: z.string().optional(), quiet: z.boolean().optional() }),
});
/** What became of one of a session's requests to the user (`r5dctl session
 * requests`). */
const r5dctlUserRequestStatusSchema = z.object({
  toolCallId: z.string(),
  toolName: z.enum(["ask_user_questions", "request_env_variables"]),
  kind: z.enum(["question", "credentials"]),
  summary: z.string(),
  askedAt: z.string(),
  state: z.enum(["open", "reply_queued", "answered", "dismissed", "closed"]),
  quiet: z.literal(true).optional(),
  by: z.enum(["user", "agent", "asking_agent"]).optional(),
  agent: z.object({ sessionId: z.string(), sessionName: z.string().optional(), workerLabel: z.string() }).optional(),
  reason: z.string().optional(),
  closedAt: z.string().optional(),
});

/**
 * `otti session draft`: save one of a conversation's drafts. `id` is the draft's identity, which becomes its
 * message's input ID once the owner sends it: with `expectedRevision` null it creates the draft (a retry finds the
 * draft it created), else it replaces exactly that revision of draft `id`. The model is resolved like an input's
 * (`model`, its options, `provider`); `worker` is the worker the message is sent to (null: the conversation's). A
 * replacement keeps what it doesn't name: the draft's files, model and worker. A draft from otti carries text only.
 */
const r5dctlSessionDraftSaveBodySchema = z
  .object({
    id: z.string().uuid(),
    expectedRevision: z.number().int().min(1).nullable(),
    message: z.string().refine((message) => !!message.trim(), { message: "A draft needs text" }),
    model: modelIdSchema.optional(),
    ...modelRunOptionFields,
    provider: z.string().trim().min(1).max(200).optional(),
    worker: messageWorkerLabelSchema.nullable().optional(),
  })
  .strict();

/** What `otti session start --draft` created besides the session: the draft its prompt became, nothing run. */
const r5dctlStartDraftSchema = z.object({ id: z.string(), revision: z.number().int().min(1) });

// Teams and read-only shares.
const teamRoleSchema = z.enum(["admin", "member"]);
const shareScopeSchema = z.enum(["session", "branch", "project"]);
// A person by their name and handle.
const teamPersonSchema = z.object({ id: z.string(), name: z.string(), handle: z.string(), avatarUrl: z.string().nullable() });
/** The team that has a project of its own, with the reader's role in it. */
const owningTeamSchema = z.object({ slug: z.string(), name: z.string(), role: teamRoleSchema });
/** A branch archived for the whole team: when, and who archived it
 * (null once their account is gone). */
const teamBranchArchiveSchema = z.object({ archivedAt: z.string(), archivedBy: teamPersonSchema.nullable() });
/** A team's branch: every member's sessions on the branch of that name
 * in their projects for the repository (the identifying remote, or
 * ~<owner>/<project> without one). */
const teamBranchRefSchema = z.object({ repositoryKey: z.string().min(1).max(2048), branchName: z.string().min(1).max(256) });
const teamSchema = z.object({
  id: z.string(), slug: z.string(), name: z.string(), role: teamRoleSchema, memberCount: z.number().int().nonnegative(), createdAt: z.string(),
  // The account that the team's own workers, projects, secrets and chats belong to; null until an admin sets it up. The
  // routes under `/teams/:team/account` answer for it what the same routes answer for one's own account, and it owns
  // (`ownerUserId`) the team's chats without a project.
  accountId: z.string().nullable(),
});
// Its invitee, exactly one of: an account by its handle, someone without
// an account by email, or a GitHub username (an invitation made before handles).
// For its team's admins also the account it names (`invitee`, with name and
// picture) and its latest email; both are
// null in the invitee's own list.
const teamInvitationEmailSchema = z.object({
  status: z.enum(["queued", "sent", "unknown", "failed", "not_sent"]),
  // Why it was not sent: `mail_off`, `rate_limited`, `no_email` (or another reason the outbox recorded, such as a shared
  // chat's `disabled`, when they turned these emails off, or `emailed_recently`).
  reason: z.string().nullable(),
  requestedAt: z.string(),
  finishedAt: z.string().nullable(),
});
const teamInvitationSchema = z.object({
  id: z.string(),
  team: z.object({ slug: z.string(), name: z.string() }),
  handle: z.string().nullable(),
  email: z.string().nullable(),
  githubUsername: z.string().nullable(),
  role: teamRoleSchema,
  invitedBy: teamPersonSchema.nullable(),
  createdAt: z.string(),
  invitee: teamPersonSchema.nullable(),
  emailDelivery: teamInvitationEmailSchema.nullable(),
});
/** Who an invitee as typed names, before inviting (the invite field's preview): an account, found by its handle or by
 * the address it signs in with; an address no account has; a handle nobody has; or neither a handle nor an address.
 * `member` and `invited`: the team has them already. `emails`: an invitation now would be emailed (mail is on, and
 * there is an address). */
const teamInviteePreviewSchema = z.object({
  kind: z.enum(["account", "email", "unknown_handle", "invalid"]),
  person: teamPersonSchema.nullable(),
  email: z.string().nullable(),
  handle: z.string().nullable(),
  member: z.boolean(),
  invited: z.boolean(),
  emails: z.boolean(),
});
const teamMemberSchema = teamPersonSchema.extend({ role: teamRoleSchema, joinedAt: z.string() });
/** One of a team's projects as a member's sidebar choice lists it (getTeamSidebar): a repository the team reads other
 * members' sessions on, by the team pages' repository key (its identifying remote, or `~<owner>/<project>`), with its
 * label and web page and its name (the name of the members' project its latest conversation is in); whether the
 * member's sidebar shows it (`shown`); the member's own live project for it, which then
 * lists those sessions with theirs (null without one, or for a project without a remote); and the members who work on
 * it, how many of their conversations the team reads there and their latest activity. */
const teamSidebarProjectSchema = z.object({
  key: z.string(),
  label: z.string(),
  name: z.string(),
  webUrl: z.string().nullable(),
  remote: z.boolean(),
  readerProjectId: z.string().nullable(),
  shown: z.boolean(),
  members: z.array(teamPersonSchema),
  conversations: z.number().int().nonnegative(),
  activeAt: z.string().nullable(),
});
/** A member's own choice of a team's projects in their sidebar (getTeamSidebar), by the team's latest activity first. */
const teamSidebarSchema = z.object({ team: z.object({ slug: z.string(), name: z.string() }), projects: z.array(teamSidebarProjectSchema) });
export type TeamSidebarProject = z.infer<typeof teamSidebarProjectSchema>;
/** A shared session as team members see it: never its owner's worker, queue or settings. An account workspace
 * conversation (`workspace`) has no project or branch: `projectSlug`
 * and `branchName` are null, and its repository key is its owner's workspace, `~<handle>`. */
const teamSessionSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  fixedMode: chatModeSchema.nullish(),
  projectSlug: z.string().nullable(),
  branchName: z.string().nullable(),
  workspace: z.boolean(),
  // The project's identifying remote, ~<owner>/<project> without one, or ~<owner> for their workspace.
  repositoryKey: z.string(),
  owner: teamPersonSchema,
  parentSessionId: z.string().nullable(),
  execution: sessionExecutionSchema,
  // Its status as integrations see it.
  status: z.enum(TEAM_SESSION_STATUSES),
  agentRunning: z.boolean(),
  agentWaiting: z.boolean(),
  workItems: z.array(workItemSchema),
  launch: launchViewSchema.nullable(),
  // Frozen by its owner: they archived it, or its branch. Teammates still list it, read-only,
  // with "archived" for its status, until a team of theirs archives it or they archive it for themselves.
  archived: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  // Where it opens: /t/<team>/s/<session>, or a team's own chat's page.
  path: z.string(),
  // A chat on the team's own workers: its owner is the team, and every member works in it, on the page of its
  // project. `worksFor`: the member who wrote last, on whose API key its agent runs; null once their account is gone.
  // `startedBy`: the account of the member who started it, who may delete it, as the team's admins may.
  teamChat: z.object({ projectId: z.string(), worksFor: teamPersonSchema.nullable(), startedBy: z.string().nullable() }).nullable(),
});
// A branch's pull request. `status` is null for one named only by a work item.
const teamRepositoryViewSchema = z.object({ key: z.string(), label: z.string(), webUrl: z.string().nullable(), remote: z.boolean() });
const readingTeamSchema = z.object({ slug: z.string(), name: z.string() });
/** One of the reader's teams through which they read a session. `wholeTeam`: the team reads it. False: its owner
 * shares it there with the reader, one of the team's members, and not with the team. */
const sessionReadingTeamSchema = readingTeamSchema.extend({ wholeTeam: z.boolean() });
/** A teammate's shared session as the reader's sidebar lists it: its
 * `path` opens it in `team`, the team of the nearest share of the reader's
 * teams they read it through; `teams` names all of them. */
const projectTeamSessionSchema = teamSessionSchema.extend({ team: sessionReadingTeamSchema, teams: z.array(sessionReadingTeamSchema) });
/** A team's archive of a conversation: `sessionId` is its main
 * session as the team reads it; when, and who archived it (null once their account is gone). */
const teamSessionArchiveSchema = z.object({ sessionId: z.string(), archivedAt: z.string(), archivedBy: teamPersonSchema.nullable() });
/** One of the reader's teams' archives that covers a session: of its conversation (`session`) or of its branch
 * (`branch`), when and by whom. */
const teamArchiveRefSchema = z.object({ team: readingTeamSchema, scope: z.enum(["session", "branch"]), archivedAt: z.string(), archivedBy: teamPersonSchema.nullable() });
/** A reader's own choice about other members' work (`reader_choices`): `archived` (Archive for me, Archive branch for
 * me) or `kept` (Unarchive for me against a team archive, or against their own archive of the branch), of the
 * conversation or of its branch, and when (between a conversation and its branch the latest wins). Only the reader ever
 * reads their own. */
const readerChoiceSchema = z.object({ choice: z.enum(["archived", "kept"]), scope: z.enum(["session", "branch"]), at: z.string() });
/**
 * Where a teammate's session is for the reader: live in their lists, or
 * archived for them (out of their lists and counts, on their Archived page): by their own choice (`reason` you), else
 * because every team they read it through archived it or its branch (`reason` team). `choice` is the reader's own
 * choice that decides: the newer of the session's and its branch's, except that archiving the session on its own
 * stands. `kept`: live by their choice against the archives of every
 * team they read it through, which the row marks. `teamArchives` names the archives of the teams that read it.
 */
const readerPlaceSchema = z.object({
  archived: z.boolean(),
  reason: z.enum(["you", "team"]).nullable(),
  choice: readerChoiceSchema.nullable(),
  kept: z.boolean(),
  teamArchives: z.array(teamArchiveRefSchema),
});
/** A teammate's session with where it is for the reader: the reader's sidebar, Branches page and Archived page. */
const readerTeamSessionSchema = projectTeamSessionSchema.extend({ place: readerPlaceSchema });
export type ReaderPlace = z.infer<typeof readerPlaceSchema>;
export type TeamArchiveRef = z.infer<typeof teamArchiveRefSchema>;

/** What a row says of a chat on a team's own workers, in which every member works as in one of theirs: its team, and the
 * member it works for, who wrote last (null once their account is gone). It asks the user, and is unseen, only when that is
 * them (`yours`). `deletable`: whether the user may delete it, as who started it or as one of the team's admins. */
const teamChatRowSchema = z.object({
  team: z.object({ slug: z.string(), name: z.string() }), worksFor: teamPersonSchema.nullable(), yours: z.boolean(), deletable: z.boolean(),
});

/*
 * The sidebar's list:
 * the user's conversations and their teammates' shared ones, by project.
 * A conversation is a main session with its subagents at any depth, as Latest
 * groups them (`getRecentChats`); a teammate's is a shared session on the
 * repository whose parent the list doesn't hold there, with its readable
 * subagents.
 */
/** One of the user's sessions. `activeAt` is the latest activity of the
 * conversation on a main session's row, the session's own on a subagent's:
 * created, a message accepted, a run started or ended. `teamArchives`: the
 * archives of the user's teams that cover it (its conversation's, or its
 * branch's), which never take the user's own work out of their lists: Details in
 * its menu says them, for the teams that read it. `unseen`: a main session its owner
 * hasn't seen, as this answer's counts take it; absent on the others. `folderId`: the folder of the user's sidebar a
 * main session's conversation is in; absent in none. `sectionId`: the section of the request it is in, `rest` where those
 * no rule fits are one list; absent in none. `done`: its conversation is done, also where the row stands elsewhere, as
 * the open chat's does; `inDone`: it stands in the group of those that are. */
const sessionListOwnRowSchema = chatSessionSummarySchema.extend({
  activeAt: z.string(), teamArchives: z.array(teamArchiveRefSchema).optional(), unseen: z.literal(true).optional(), folderId: z.string().optional(), sectionId: z.string().optional(),
  teamChat: teamChatRowSchema.optional(), done: z.literal(true).optional(), inDone: z.literal(true).optional(),
});
/** One thing for the user to do, in Needs you: a to-do that an agent put on their list, or a chat itself (`kind`) while an agent
 * of it asks them something or waits for them to go on, or once it failed, until they open it. `chatId` is its chat's main
 * session, and `opens` the one to open for it. `place`: where an agent put it among the others, as if it had been added then
 * (`at` otherwise). `continues`: its agent waits to go on after it, so ticking it off tells the agent. `working`: its chat's agent
 * is at work. `reviewUrl`: the pull request whose merge or close ticks it off. `snoozedUntil`: it is out of the list until then. */
const todoEntrySchema = z.object({
  id: z.string(), kind: z.enum(TODO_ENTRY_KINDS), text: z.string(), details: z.string().optional(), fileOrigin: z.object({ nodeId: z.string(), worker: z.object({ label: z.string(), resourceId: z.string() }), cwd: z.string().optional() }).optional(), at: z.string(), place: z.string().optional(), chatId: z.string(), name: z.string().nullable(), projectId: z.string().nullable(), branchName: z.string().nullable(),
  opens: z.object({ sessionId: z.string(), projectId: z.string().nullable(), branchName: z.string().nullable() }),
  continues: z.literal(true).optional(), working: z.literal(true).optional(), reviewUrl: z.string().optional(), snoozedUntil: z.string().optional(),
});
/** What became of an entry: `sent`, one whose agent got the reply to it; `gone`, one that is no longer there; `refused`, one whose
 * agent couldn't be told, which stays. */
const todoOutcomeSchema = z.object({ id: z.string(), status: z.enum(["done", "deleted", "open", "snoozed", "sent", "gone", "refused"]), error: z.string().optional(), code: z.string().optional() });
const todoOutcomes = { [Status.OK]: z.object({ results: z.array(todoOutcomeSchema) }) };
const todoIds = z.array(z.string().min(1).max(300)).min(1).max(500);
/** What became of a chat that was to be moved to Done, or brought back. */
const chatMoveOutcomeSchema = z.object({ sessionId: z.string(), chatId: z.string(), status: z.enum(["done", "listed", "at_work", "refused"]), error: z.string().optional(), code: z.string().optional() });
/** A teammate's shared session, with the list's group its conversation
 * is in (`group`): the reader's project for its main session's repository
 * (`readerProjectId`), or that repository's team project group
 * (`repo:<repository key>`, `readerProjectId` null) where the reader has no
 * live project for it. With where it is for the reader (`place`).
 * `manage` names the reader's teams (slugs) that read it and that the reader
 * may archive its branch for: as one of the team's admins, or because
 * the team reads the reader's own work on the branch. `manageSession` names
 * those the reader may archive the session's conversation for or remove it
 * from: as one of the team's admins (its owner is the other who may).
 * `review` is its branch's review, from its owner's record of that branch:
 * the row's git mark, the review alone. `folderId`: the folder of the
 * reader's sidebar its conversation is in, and `sectionId`, the section of the
 * request, as on the user's own rows, on its main session's row; the
 * conversation is then listed there, and `group` names its project still. */
const sessionListTeammateRowSchema = readerTeamSessionSchema.extend({
  readerProjectId: z.string().nullable(),
  group: z.string(),
  folderId: z.string().optional(),
  sectionId: z.string().optional(),
  inDone: z.literal(true).optional(),
  activeAt: z.string(),
  manage: z.array(z.string()),
  manageSession: z.array(z.string()),
  review: branchReviewSchema.nullable(),
});
/** A group of the list (`kind`): a project of the user's (`projectId`), the
 * workspace chats, a team project, a repository the user reads teammates'
 * sessions on and has no live project for, a folder of the user's sidebar
 * that holds chats (the chats in it are in no other group; what it is, the
 * folders say), or a section of the request, whose chats are in no other
 * group either: the sections come first, in the request's order, also those
 * without a chat, and after them, where the chats no rule fits are one list,
 * that one; or, the last of all with `done`, the chats that are done,
 * which are in no other group. `key` names it in `open` and in `branches`: the project's ID,
 * `workspace`, `repo:<repository key>`, `folder:<folder ID>`,
 * `section:<section ID>` (`section:rest`), or `done`. */
const sessionListGroupSchema = z.object({
  key: z.string(),
  kind: z.enum(["project", "workspace", "repository", "folder", "section", "done"]),
  projectId: z.string().nullable(),
  /** The conversations the group lists, own and teammates' merged in the
   * list's order: as many as `open` asked for, and the kept conversation. */
  roots: z.array(z.string()),
  /** The conversations the group has that Whose and the filter let in. */
  total: z.number().int().nonnegative(),
  /** What the group holds of the user's own work, whatever the filters: a
   * question to the user that they didn't put aside, work in progress, a chat
   * they haven't seen. A closed project shows the first of them. */
  asking: z.boolean(),
  running: z.boolean(),
  unseen: z.boolean(),
  /** One of them has a to-do for the user that is due. */
  todo: z.boolean(),
  /** What was put away: the user's archived branches;
   * `archivedSessions`, the user's own conversations in the project archived
   * on their own; and `archivedTeammates`,
   * teammates' conversations on the project's repository archived for the
   * user, by their own choice or by their teams.
   * The sidebar's list has no row for them; when it shows no session, it reads
   * them to say where the sessions are (the Archived page). */
  archivedBranches: z.number().int().nonnegative(),
  archivedSessions: z.number().int().nonnegative(),
  archivedTeammates: z.number().int().nonnegative(),
  /** The teams (slugs) whose members' shared sessions on the project's
   * repository the list holds, whatever the filters. */
  teams: z.array(z.string()),
  /** The teams (slugs) for which the user hid the project from their sidebar
   * whose members' sessions on its
   * repository the list would hold otherwise: it leaves them out, and the
   * group's chip names them with their choice. */
  hiddenTeams: z.array(z.string()),
  /** The project's key in team paths (its identifying remote, or
   * `~<owner>/<project>`); null for the workspace chats. */
  repositoryKey: z.string().nullable(),
  /** What places it among the projects: when a project's own sessions were
   * last active, whatever the list shows of them (as `getProjects`'
   * `updatedAt`), and the latest activity of a team project's conversations
   * that Whose lets in, also of those in a section; null for the others. */
  activeAt: z.string().nullable(),
  /** A team project: its name, the name of the teammate's project its latest
   * conversation is in (the repository key is in lower case); null for the
   * others, which the user's projects name. */
  name: z.string().nullable(),
  /** With `search`, a folder or a project that has every word in its names or in
   * those of what it is in, so that all of its conversations match: `name`
   * where one of the words is in a name of its own, `place` where they all are
   * in those of what it is in. */
  found: z.enum(["name", "place"]).optional(),
  /** `byBranch`, an open project: the branches it lists, the most recently
   * active first (in the list's order, by each branch's first conversation),
   * each with how many conversations it has that Whose and the filter let in
   * (`roots` holds the ones listed, each branch's in a row); and how many of
   * its branches have such a conversation. */
  branches: z.array(z.object({ branchName: z.string(), total: z.number().int().nonnegative() })).optional(),
  branchTotal: z.number().int().nonnegative().optional(),
});
/** A branch of listed own sessions: how many visible sessions it holds (what
 * a branch's dialogs say goes along), how many of those still hold execution
 * (Delete branch is refused while one does), whether it is being archived,
 * and its stored state, which the rows' git marks and
 * card read; its incarnation (null where the project has no branch of that
 * name), a deletion under way or failed, and the project's primary branch,
 * with which the rows offer Archive and show a deletion without reading the
 * project's branch list. */
const sessionListBranchSchema = z.object({
  projectId: z.string(),
  branchName: z.string(),
  sessions: z.number().int().nonnegative(),
  busy: z.number().int().nonnegative(),
  archiving: z.boolean(),
  state: branchStateSchema.nullable(),
  branchId: z.string().nullable(),
  deletion: z.object({ status: z.enum(["pending", "failed"]), error: z.string().nullable() }).nullable(),
  primaryBranch: z.string().nullable(),
});
const sessionListSchema = z.object({
  /** The user's listed conversations (each main session followed by its
   * subagents in launch order), the kept one's and the included ones', and
   * those of their teams' own workers (`teamChat`). */
  sessions: z.array(sessionListOwnRowSchema),
  /** Teammates' listed conversations, each root followed by its readable subagents. */
  teammates: z.array(sessionListTeammateRowSchema),
  /** The request's sections; the folders that hold chats, or that `search` found; every live project of the user's and, when
   * they have any, the workspace chats; and the team projects. A project stays when all of its chats are in sections. */
  groups: z.array(sessionListGroupSchema),
  /** With sections before the folders and projects: how many conversations of each, by its group's key, are in a section. */
  inSections: z.record(z.string(), z.number().int().positive()).optional(),
  /** With `done`: how many conversations of each folder and project are in the group of those that are done. */
  inDone: z.record(z.string(), z.number().int().positive()).optional(),
  /** `limit`: the conversations listed across groups, in the list's order. */
  roots: z.array(z.string()),
  /** `limit`: how many conversations Whose and the filter let in. */
  total: z.number().int().nonnegative(),
  /** The head's counts: conversations Whose lets in that ask for an
   * answer, that are at work, whose main chat the user hasn't seen (their
   * own), and all of them, whatever the other filters. `needsYou`: how many
   * things the user has to do, whatever Whose: the count of `getTodos`, which
   * the apps' badges take from here. */
  counts: z.object({
    asking: z.number().int().nonnegative(),
    running: z.number().int().nonnegative(),
    unseen: z.number().int().nonnegative(),
    needsYou: z.number().int().nonnegative(),
    scope: z.number().int().nonnegative(),
  }),
  /** How many teammates' sessions the list leaves out because the user hid
   * their projects from the sidebar, which it would list otherwise: an empty list says where they
   * are. 0 under Mine. */
  hidden: z.number().int().nonnegative(),
  /** The user's teams, with their role. */
  teams: z.array(readingTeamSchema.extend({ role: teamRoleSchema })),
  /** The branches of the listed own sessions. */
  branches: z.array(sessionListBranchSchema),
});
export type SessionListResponse = z.infer<typeof sessionListSchema>;
export type SessionListOwnRow = z.infer<typeof sessionListOwnRowSchema>;
export type SessionListTeammateRow = z.infer<typeof sessionListTeammateRowSchema>;
export type SessionListGroup = z.infer<typeof sessionListGroupSchema>;

/*
 * Archiving sessions: a conversation (a main session with its sub-agents) leaves its
 * owner's lists, goes quiet and turns read-only until it is unarchived.
 */
/** A session of the conversation at work, which archiving stops. */
const archiveWorkingSessionSchema = z.object({ id: z.string(), name: z.string().nullable(), status: z.string() });
/** A process still running in the conversation, which archiving stops (10 seconds to shut down); `stale`: its
 * worker isn't connected, so it can't be stopped now. */
const archiveProcessSchema = z.object({
  runId: z.string(), sessionId: z.string(), sessionName: z.string().optional(), workerLabel: z.string(), command: z.string(),
  description: z.string().optional(), stale: z.boolean(),
});
/** What archiving a conversation would do, changing nothing: why it can't be archived (`refusal`), or
 * whether something stops (`atWork`: its main session's own turn, its sub-agents at work, its processes), the
 * schedules that pause and the open questions and requests that stay open and silent. `sessionId` is the session
 * asked about, `conversationId` its conversation's main session. */
const sessionArchivePreviewSchema = z.object({
  sessionId: z.string(),
  conversationId: z.string(),
  name: z.string().nullable(),
  sessions: z.number().int().nonnegative(),
  archived: sessionArchiveViewSchema.nullable(),
  refusal: z.object({ error: z.string(), code: z.string() }).nullable(),
  atWork: z.boolean(),
  turn: archiveWorkingSessionSchema.nullable(),
  subagents: z.array(archiveWorkingSessionSchema),
  processes: z.array(archiveProcessSchema),
  schedules: z.array(z.object({ id: z.string(), prompt: z.string(), timing: z.unknown(), timezone: z.string(), nextRunAt: z.string().nullable() })),
  requests: z.number().int().nonnegative(),
  /** The user's teams that read the conversation (through a share of it, a session above it, its branch or its
   * project), and whether each archived it for the team already: archiving it is the owner's alone, so
   * the dialog offers "Also archive it for <team>", unticked, for the others. */
  teams: z.array(readingTeamSchema.extend({ archived: z.boolean() })),
  /** The team whose own chat it is: its archive takes it from every member's list, to the team's Archive tab. */
  ofTeam: readingTeamSchema.optional(),
});
/** An archive's outcome for one session asked about: archived (with what "Stop and archive" stopped; `unreachable`
 * counts processes on workers it couldn't reach; `branch`: its main session's live branch, with its state and how many
 * of its sessions are still live, which the toast's Archive branch… decides on; `teams`: the user's teams that read
 * it, which still list it, frozen: the toast says "Archived for you" and offers "Also archive for <team>"; `ofTeam`:
 * the team whose own chat it is), at work (its preview: nothing changed without `stop`), or refused. */
const sessionArchiveResultSchema = z.discriminatedUnion("status", [
  z.object({
    sessionId: z.string(), conversationId: z.string(), status: z.literal("archived"), archive: sessionArchiveViewSchema,
    name: z.string().nullable(), sessions: z.number().int().nonnegative(),
    stopped: z.object({ sessions: z.number().int().nonnegative(), processes: z.number().int().nonnegative(), unreachable: z.number().int().nonnegative() }),
    branch: z.object({
      projectId: z.string(), projectSlug: z.string(), branchName: z.string(), branchId: z.string(), state: branchStateSchema, liveSessions: z.number().int().nonnegative(),
    }).nullable(),
    teams: z.array(readingTeamSchema.extend({ archived: z.boolean() })),
    ofTeam: readingTeamSchema.optional(),
  }),
  z.object({ sessionId: z.string(), conversationId: z.string(), status: z.literal("at_work"), preview: sessionArchivePreviewSchema }),
  z.object({ sessionId: z.string(), conversationId: z.string(), status: z.literal("refused"), error: z.string(), code: z.string() }),
]);
/** An unarchive's outcome: refused while its branch is archived too (`branch_archived`, naming the branch to
 * unarchive first), or its project. `ofTeam`: the team whose own chat it is, back in every member's list. */
const sessionUnarchiveResultSchema = z.discriminatedUnion("status", [
  z.object({ sessionId: z.string(), conversationId: z.string(), status: z.literal("unarchived"), name: z.string().nullable(), ofTeam: readingTeamSchema.optional() }),
  z.object({
    sessionId: z.string(), conversationId: z.string(), status: z.literal("refused"), error: z.string(), code: z.string(), name: z.string().nullable().optional(),
    branch: z.object({ projectId: z.string(), projectSlug: z.string(), branchName: z.string(), archivedBranchId: z.string() }).nullable().optional(),
  }),
]);
const sessionArchiveRequestSchema = z.object({ sessionIds: z.array(z.string().min(1).max(200)).min(1).max(100) });
/** An archived conversation as the Archived page lists it: who and when, its own last activity, where it is, its
 * sub-agents, its branch's review (a merged pull request), what it still asks (open and silent), and whether its
 * branch is archived too. */
const archivedSessionSchema = sessionArchiveViewSchema.extend({
  name: z.string().nullable(),
  target: z.discriminatedUnion("type", [
    z.object({ type: z.literal("project"), projectId: z.string(), projectSlug: z.string(), branchName: z.string() }),
    z.object({ type: z.literal("workspace") }),
  ]),
  lastActiveAt: z.string(),
  createdAt: z.string(),
  subagents: z.number().int().nonnegative(),
  execution: sessionExecutionSchema,
  asks: z.object({ kind: z.enum(USER_REQUEST_KINDS), text: z.string() }).nullable(),
  review: branchReviewSchema.nullable(),
  branchArchived: z.object({ archivedBranchId: z.string() }).nullable(),
});
/** The Archived page's suggestion (never acted on by itself): the live conversations whose main session is done,
 * with nothing at work or asking, untouched for `days` days, the longest untouched first. `teams`: per team of the
 * user's, the user's own live conversations it archived (as in "Acme archived 3 of your sessions"), which a
 * team archive never takes out of their lists. `frozen`: teammates' conversations in the user's lists whose owners
 * archived them (as in "8 sessions in your list were archived by their owners"). */
const archiveSuggestionsSchema = z.object({
  days: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  sessions: z.array(z.object({
    sessionId: z.string(),
    name: z.string().nullable(),
    target: z.discriminatedUnion("type", [
      z.object({ type: z.literal("project"), projectId: z.string(), branchName: z.string() }),
      z.object({ type: z.literal("workspace") }),
    ]),
    lastActiveAt: z.string(),
  })),
  teams: z.array(z.object({
    team: readingTeamSchema,
    sessions: z.array(z.object({
      sessionId: z.string(), name: z.string().nullable(), projectId: z.string(), branchName: z.string(),
      archivedAt: z.string(), archivedBy: teamPersonSchema.nullable(),
    })),
  })),
  frozen: z.object({
    total: z.number().int().nonnegative(),
    sessions: z.array(z.object({ sessionId: z.string(), name: z.string().nullable(), owner: teamPersonSchema, readerProjectId: z.string(), branchName: z.string() })),
  }),
});
/** A teammate's conversation archived for the user: its main session as the
 * user's lists read it, with why (`session.place`: by the user's own choice, or by every team they read it through),
 * the user's project for its repository (null for one shared with them, not with the team, where they have none), its
 * archived sub-agents and its last activity. */
const archivedTeammateSessionSchema = z.object({
  session: readerTeamSessionSchema,
  readerProjectId: z.string().nullable(),
  subagents: z.number().int().nonnegative(),
  lastActiveAt: z.string(),
  // Its branch's review, from its owner's record of that branch (as a teammate's row in the sidebar has it).
  review: branchReviewSchema.nullable(),
});
export type ArchivedTeammateSession = z.infer<typeof archivedTeammateSessionSchema>;
/** What Archive for me and Unarchive for me act on: one of the reader's teammates' conversations (a session stands for
 * its conversation, its main session as the reader's lists have it) or a teammate branch, by repository key and name. */
const readerChoiceTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("session"), sessionId: z.string().min(1).max(200) }),
  z.object({ kind: z.literal("branch"), repositoryKey: z.string().min(1).max(2048), branchName: z.string().min(1).max(256) }),
]);
/** A choice's outcome for one target: `choice` is what the reader's choice is now (null: none, the teams decide) and
 * `previous` what it was, made at `previousAt` (an Undo sets it back as it was, `setReaderChoices`: the latest choice
 * wins between a conversation and its branch); `place` where its conversation is for them now (a session's). `target`
 * names the conversation's main session that was asked about through one of its sessions. Refused for what the reader
 * doesn't read through a team (`conversation_not_found`) and for their own work (`own_session`: Archive and Unarchive
 * act on it). */
const readerChoiceResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("done"), target: readerChoiceTargetSchema, choice: z.enum(["archived", "kept"]).nullable(), previous: z.enum(["archived", "kept"]).nullable(),
    previousAt: z.string().nullable(), place: readerPlaceSchema.nullable(),
  }),
  z.object({ status: z.literal("refused"), target: readerChoiceTargetSchema, error: z.string(), code: z.string() }),
]);
const readerChoiceRequestSchema = z.object({ targets: z.array(readerChoiceTargetSchema).min(1).max(100) });
/** Sets the reader's choices as given (null removes one): an Undo puts back what a choice's `previous` was, with `at`
 * its `previousAt` (when it was made; now when left out, never later than now). */
const readerChoiceSetRequestSchema = z.object({
  choices: z.array(z.object({ target: readerChoiceTargetSchema, choice: z.enum(["archived", "kept"]).nullable(), at: z.string().datetime().nullable().optional() })).min(1).max(100),
});
export type ReaderChoiceTarget = z.infer<typeof readerChoiceTargetSchema>;
export type ReaderChoiceResult = z.infer<typeof readerChoiceResultSchema>;
export type SessionArchivePreview = z.infer<typeof sessionArchivePreviewSchema>;
export type SessionArchiveResult = z.infer<typeof sessionArchiveResultSchema>;
export type SessionUnarchiveResult = z.infer<typeof sessionUnarchiveResultSchema>;
export type ArchivedSession = z.infer<typeof archivedSessionSchema>;
const sessionArchiveErrorResponses = {
  [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
  [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
  [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
  [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
};

/*
 * The session table (shared/session-table.ts): the user's sessions and their teammates' shared ones on the
 * user's repositories, filed under each session's own project, as a tree: a
 * session's row is under its parent's where that is in the table's scope. A
 * project's Sessions page and All sessions.
 */
/** A session's sub-agents (any depth) in the table's tree: how many, how many
 * at work (running, waiting or asking), how many running, and whether one asks
 * for the user's answer. A question that the user put aside in Needs you is none. */
const sessionTableFamilySchema = z.object({
  total: z.number().int().nonnegative(),
  atWork: z.number().int().nonnegative(),
  running: z.number().int().nonnegative(),
  asking: z.boolean(),
});
/** A row of the table: the user's own session (`own`, its row in `sessions`)
 * or a teammate's (`teammate`, in `teammates`), whose `activeAt` is its
 * subtree's latest activity (the session's own in the
 * flat Sub-agents list). */
const sessionTableRowSchema = z.object({
  kind: z.enum(["own", "teammate"]),
  id: z.string(),
  /** The row it is under: its parent, where that is in the table's scope; null
   * for a top-level row (and every row of the flat list). */
  parent: z.string().nullable(),
  /** It matches the search and the filter; false for a session shown only as
   * the way to matches under it (a context row). True while neither is on. */
  match: z.boolean(),
  /** Its own latest activity. */
  ownActiveAt: z.string(),
  /** The earliest creation of it or a session under it (the timeline's span
   * of a closed group). */
  spanStart: z.string(),
  /** Its sub-agents in the tree; null without any. */
  subagents: sessionTableFamilySchema.nullable(),
  /** How many rows its group holds: its children in the tree (narrowed: those
   * that match or hold a match). */
  children: z.number().int().nonnegative(),
});
/** The rows' sessions and what their cells read. */
const sessionTableSessionsSchema = {
  /** The user's own sessions of the rows. */
  sessions: z.array(sessionListOwnRowSchema),
  /** Teammates' sessions of the rows, each in the user's project for its own repository (`readerProjectId`). */
  teammates: z.array(sessionListTeammateRowSchema),
  /** The branches of the rows' own sessions, as the list's `branches`. */
  branches: z.array(sessionListBranchSchema),
  /** The primary branch of each project of the rows, by project ID. */
  primaryBranches: z.record(z.string(), z.string()),
};
const sessionTableSchema = z.object({
  /** The page: its top-level rows in the table's order, each followed by the
   * rows of its open groups, depth first, each group's in the same order (its
   * first rows; while narrowed every group with matches is open), at most
   * SESSION_TABLE_ROWS_MAX of them. */
  rows: z.array(sessionTableRowSchema),
  /** The page would list more rows than SESSION_TABLE_ROWS_MAX: `rows` are
   * its first, and more top-level rows show only once groups are closed. */
  capped: z.boolean(),
  ...sessionTableSessionsSchema,
  /** The sessions that started the top-level rows that are sub-agents (those
   * whose parent the table doesn't hold): the user's own with their `target`,
   * a teammate's with the team (slug) it opens in. */
  parents: z.array(z.object({
    id: z.string(),
    name: z.string().nullable(),
    fixedMode: chatModeSchema.nullish(),
    updatedAt: z.string(),
    target: sessionTargetSchema.nullable(),
    team: z.string().nullable(),
  })),
  /** The sessions the filter names (its `parent` and `family` conditions'
   * IDs) that the user reads: their own, and teammates' they read; what
   * the chips call them. */
  named: z.array(z.object({
    id: z.string(),
    name: z.string().nullable(),
    fixedMode: chatModeSchema.nullish(),
    updatedAt: z.string(),
  })),
  /** The sessions the scope, the search and the filter let in. */
  total: z.number().int().nonnegative(),
  /** The top-level rows the tree holds (the flat list: its rows), which the
   * page lists `limit` at a time. */
  topTotal: z.number().int().nonnegative(),
  /** The scope's sessions (the project, which sessions and whose), whatever
   * the search and the filter: all of them, how many of them are chats (as
   * the sidebar's list counts them: the others are sub-agents), each status,
   * the unseen main chats and those with the user's draft. */
  counts: z.object({
    scope: z.number().int().nonnegative(),
    chats: z.number().int().nonnegative(),
    asking: z.number().int().nonnegative(),
    running: z.number().int().nonnegative(),
    waiting: z.number().int().nonnegative(),
    stopped: z.number().int().nonnegative(),
    finished: z.number().int().nonnegative(),
    idle: z.number().int().nonnegative(),
    unseen: z.number().int().nonnegative(),
    draft: z.number().int().nonnegative(),
  }),
  /** The user's teams, with their role. */
  teams: z.array(readingTeamSchema.extend({ role: teamRoleSchema })),
});
export type SessionTableResponse = z.infer<typeof sessionTableSchema>;
/** A chat the user started, as New Chat's list shows it. */
const startedChatSchema = z.object({
  id: z.string(),
  /** Its first message was sent; or it holds only a draft; or nothing yet. */
  kind: z.enum(["sent", "draft", "empty"]),
  /** Of a draft that is the message the chat was created for: whether the browser it was written in is still bringing it. */
  arriving: z.enum(DRAFT_ARRIVING_STATES).optional(),
  /** The first line of its first message, or of its draft, as written: a file's reference in it is one still. Of a
   * message without text, the names of its files; without either, the chat's name. Empty for a chat with none of them. */
  title: z.string(),
  /** Null for a chat without a project. */
  project: z.object({ id: z.string(), slug: z.string() }).nullable(),
  branchName: z.string().nullable(),
  createdAt: z.string(),
  /** The user dismissed it, on any of their devices. */
  dismissed: z.boolean(),
});
export type StartedChat = z.infer<typeof startedChatSchema>;
/** One group of the table, open: its session first, then its rows. */
const sessionTableGroupSchema = z.object({
  /** The group's session (its family as it is now), then its first rows and
   * those of the open groups under it, depth first, at most
   * SESSION_TABLE_ROWS_MAX of them. Empty where the group is gone or out of
   * the table's scope. */
  rows: z.array(sessionTableRowSchema),
  ...sessionTableSessionsSchema,
});
export type SessionTableGroupResponse = z.infer<typeof sessionTableGroupSchema>;
/** The timeline's runs: per session under the named rows, its runs in the
 * range as [start, end, busy] (epoch milliseconds; a running run's end null;
 * busy, how long the runs of a merged segment ran), nearby ones merged, the
 * waits between them as [start, end] (from the end of a run that ended
 * waiting, the agent's `wait` or a run parked for its worker, to the start of
 * the run after it; null: none came after it, it waits on), and how many runs
 * it made and for how long, all of them. */
const sessionTableRunsSchema = z.object({
  sessions: z.array(z.object({
    id: z.string(),
    runs: z.array(z.tuple([z.number(), z.number().nullable(), z.number().nonnegative()])),
    waits: z.array(z.tuple([z.number(), z.number().nullable()])),
    count: z.number().int().nonnegative(),
    workMs: z.number().nonnegative(),
    // When its latest run started or ended (epoch milliseconds): its own last activity, whatever the range.
    lastAt: z.number().nullable().optional(),
  })),
});
export type SessionTableRunsResponse = z.infer<typeof sessionTableRunsSchema>;
/** An input a run of the timeline took (`getSessionTableRunEvents`): what
 * started it (its first), or what reached it while it ran. Built from the
 * input's recorded payload, which is display data: what it doesn't hold reads
 * as null or empty. */
const sessionTableRunEventSchema = z.object({
  /** When it was sent (epoch milliseconds). */
  at: z.number(),
  /** It reached the run while it ran (sent after the run started); else the
   * run started for it. */
  during: z.boolean(),
  /** `message`: a message (`delivery`: a prompt, a message sent while the
   * agent worked, `steer`, or one that interrupted it, `force`); `answer`: an
   * answer to the agent's questions or environment request, or their
   * dismissal; `notice`: a platform notice that woke the session (`notice`);
   * `resume`: what continued it without a message (Resume, the end of a
   * maintenance pause, a worker switch or a workspace remediation, a request
   * to compact its context); `stop`: a Stop. */
  kind: z.enum(["message", "answer", "notice", "resume", "stop"]),
  delivery: z.enum(["prompt", "steer", "force"]).nullable(),
  /** Who sent a message or an answer: the session's owner (`user`), another
   * agent (`session`), a worker credential, or the platform. */
  from: z.enum(["user", "agent", "worker", "platform"]).nullable(),
  /** Who wrote a person's message or answer that isn't the session's owner's: a teammate with prompt access, or in a
   * team's own chat the member. */
  sentBy: z.object({ id: z.string(), name: z.string() }).optional(),
  /** The session of an agent's message, the sub-agent a notice is about, or
   * the session whose Stop stopped this one. */
  session: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  /** What an agent's message asks of its recipient, as its sender says. */
  messageKind: z.enum(AGENT_MESSAGE_KINDS).nullable(),
  notice: z.enum(SESSION_WAKE_EVENT_REASONS).nullable(),
  /** A finished sub-agent's outcome. */
  outcome: z.enum(["completed", "failed", "stopped"]).nullable(),
  /** What it says, cut to SESSION_TIMELINE_EVENT_TEXT_MAX characters: the
   * message, the answers, a sub-agent's report or question, a shell
   * command's description and exit, a notice's words, a Stop's reason. */
  text: z.string(),
  /** The files a message attached. */
  attachments: z.number().int().nonnegative(),
});
export type SessionTableRunEvent = z.infer<typeof sessionTableRunEventSchema>;
/** A run of a session's timeline and what started it. */
const sessionTableRunSchema = z.object({
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  state: z.enum(["running", "completed", "cancelled", "waiting", "unknown"]),
  /** What started it: an input (`events`' first), the end of the wait it
   * was in (`wait`: its timer, as no event ended it), or nothing it took
   * (`continued`: a recovery). */
  start: z.enum(["input", "wait", "continued"]),
  events: z.array(sessionTableRunEventSchema),
  /** The inputs it took beyond `events`. */
  moreEvents: z.number().int().nonnegative(),
  /** Where its chat shows what started it: the first input that started it
   * and that the transcript shows (a message, an answer, a notice: not a
   * Stop or a Resume), else the `wait` call of the wait it came out of;
   * null where neither is. */
  link: transcriptLinkSchema.nullable(),
});
/** What happened in a stretch of a session's timeline (a bar's segment, the
 * runs it merged): the runs that started in it, the earliest first, each with
 * the inputs it took, what started it first. */
const sessionTableRunEventsSchema = z.object({
  runs: z.array(sessionTableRunSchema),
  /** The runs that started in the stretch beyond `runs`. */
  moreRuns: z.number().int().nonnegative(),
});
export type SessionTableRunEventsResponse = z.infer<typeof sessionTableRunEventsSchema>;
/** A wait of a session's timeline: from the end of a run that ended waiting
 * to the start of the run after it (`endedAt`, null while it waits on), the
 * `wait` call that ended that run (its reason, cut to
 * SESSION_TIMELINE_EVENT_TEXT_MAX characters, its deadline and the call in
 * the transcript; none for a run parked for its worker), and the run that
 * ended it, with what started it. Null where no run ended waiting then. */
const sessionTableWaitSchema = z.object({
  wait: z.object({
    startedAt: z.number(),
    endedAt: z.number().nullable(),
    reason: z.string(),
    until: z.number().nullable(),
    link: transcriptLinkSchema.nullable(),
    next: sessionTableRunSchema.nullable(),
  }).nullable(),
});
export type SessionTableWaitResponse = z.infer<typeof sessionTableWaitSchema>;
/** What removing a branch from a team revokes, or revoked, and leaves:
 * the team's shares of every member's branch of that name and of the
 * sessions on it; the sessions the team stops reading, on the branch and
 * elsewhere (subagents those shares covered); and what stays readable on the
 * branch, through a project share (which covers every branch of its project)
 * or through sessions on other branches that started its sessions. */
const teamBranchRemovalSchema = z.object({
  team: readingTeamSchema,
  repositoryKey: z.string(),
  branchName: z.string(),
  shares: z.array(z.object({
    id: z.string(), kind: z.enum(["branch", "session"]), owner: teamPersonSchema, projectSlug: z.string(),
    session: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  })),
  stops: z.object({ onBranch: z.number().int().nonnegative(), elsewhere: z.number().int().nonnegative() }),
  stays: z.object({
    sessions: z.number().int().nonnegative(),
    projectShares: z.array(z.object({ id: z.string(), owner: teamPersonSchema, projectSlug: z.string() })),
    throughParents: z.number().int().nonnegative(),
  }),
});
/** A conversation a team reads, by one of its sessions: it stands for its conversation, its main session as the team
 * reads it. */
const teamSessionRefSchema = z.object({ sessionId: z.string().min(1).max(200) });
/** What removing a conversation from a team revokes, or revoked, and leaves:
 * the team's shares of its sessions (`shares`), the sessions the team stops reading, and whether the team
 * still reads it after (`stays.readable`): through a share of its branch or of its project, which cover every session
 * there, or through a session above it that another share covers. */
const teamSessionRemovalSchema = z.object({
  team: readingTeamSchema,
  sessionId: z.string(),
  name: z.string().nullable(),
  owner: teamPersonSchema,
  shares: z.array(z.object({ id: z.string(), owner: teamPersonSchema, projectSlug: z.string().nullable(), session: z.object({ id: z.string(), name: z.string().nullable() }) })),
  stops: z.number().int().nonnegative(),
  stays: z.object({
    readable: z.boolean(),
    branchShares: z.array(z.object({ id: z.string(), owner: teamPersonSchema, projectSlug: z.string(), branchName: z.string() })),
    projectShares: z.array(z.object({ id: z.string(), owner: teamPersonSchema, projectSlug: z.string() })),
    throughParents: z.boolean(),
  }),
});
export type TeamSessionRemoval = z.infer<typeof teamSessionRemovalSchema>;
/** A session the caller can mention: one of their own,
 * whose `path` is its chat (/b/<project>/<branch>/chat/<session>), whose
 * `projectId` is its project (a chip previews it as their chat) and
 * whose `team` is null, or one a team of theirs reads, whose `path` opens it
 * in `team`, the team of the nearest share, and whose `projectId` is
 * null: a reader never learns the owner's project ID. */
const sessionMentionSchema = teamSessionSchema.extend({ own: z.boolean(), team: readingTeamSchema.nullable(), projectId: z.string().nullable() });
/** How many direct subagents of a listed session the team can't read, by the
 * session's ID: all a team learns of them. Sessions without any are left out. */
const teamUnreadableSubagentsSchema = z.record(z.string(), z.number().int().positive());
/*
 * The team page's lists: getTeamWork (Active) and getTeamArchive.
 */
/** A session the team reads, as the team page lists it. `activeAt` is the
 * latest activity of its conversation on a main session's row, the session's
 * own on a subagent's. `projectId` is the caller's own session's project, so
 * it opens as their own chat; null on another member's. */
const teamListRowSchema = teamSessionSchema.extend({
  activeAt: z.string(),
  // The caller's own session: its row opens their chat (a project's, by `projectId`, or their workspace's). One of the
  // team's own (`teamChat`) names its project too: every member works in it.
  own: z.boolean(),
  projectId: z.string().nullable(),
  // The caller's own session's archive, so its menu offers Unarchive chat; null on another
  // member's (their frozen session says only `archived`) and while it isn't archived.
  archive: sessionArchiveViewSchema.nullable(),
});
/** A group of a team page's list: a repository's key, or a member's user ID;
 * the items it lists (conversations' main sessions, or archived branches'
 * names) in the list's order, as many as `open` asked for; how many it has;
 * and its latest activity. */
const teamListGroupSchema = z.object({ key: z.string(), roots: z.array(z.string()), total: z.number().int().nonnegative(), lastActivityAt: z.string() });
/** The team page's tabs: its live conversations, and what its Archive holds: the conversations archived for the team
 * (`archiveSessions`) and the branches (`archiveBranches`), `archive` being both. */
const teamListTabsSchema = z.object({
  active: z.number().int().nonnegative(),
  archive: z.number().int().nonnegative(),
  archiveSessions: z.number().int().nonnegative(),
  archiveBranches: z.number().int().nonnegative(),
});
/** A repository a team page lists, with the caller's own live project for it
 * (where a teammate's session's menu makes or hides a branch); null without
 * one, and always for a project without a remote. */
const teamListRepositorySchema = teamRepositoryViewSchema.extend({ readerProjectId: z.string().nullable() });
/** A member, with how many live conversations of theirs the team reads. */
const teamListMemberSchema = teamMemberSchema.extend({ sessions: z.number().int().nonnegative() });
/** getTeamWork's answer. */
const teamWorkSchema = z.object({
  team: teamSchema,
  members: z.array(teamListMemberSchema),
  /** The listed conversations' sessions, each main session followed by its live subagents in launch order. */
  rows: z.array(teamListRowSchema),
  /** The groups with conversations that `member` and `filter` let in, the most recently active first. */
  groups: z.array(teamListGroupSchema),
  /** `status`: the conversations listed, in the list's order, and how many `member` and `filter` let in. */
  roots: z.array(z.string()),
  total: z.number().int().nonnegative(),
  /** The head's counts: conversations `member` lets in that ask for an answer, that are at work, and all of them. */
  counts: z.object({ asking: z.number().int().nonnegative(), running: z.number().int().nonnegative(), scope: z.number().int().nonnegative() }),
  tabs: teamListTabsSchema,
  repositories: z.array(teamListRepositorySchema),
  /** The branches of the listed conversations' main sessions: their permanent page, their review (the preferred
   * record of the members' project branches; none for a primary branch), and whether the caller
   * may archive or remove it for the team: an admin, or a member whose work on it the team reads. */
  branches: z.array(z.object({ repositoryKey: z.string(), branchName: z.string(), path: z.string(), review: branchReviewSchema.nullable(), canManage: z.boolean() })),
  unreadableSubagents: teamUnreadableSubagentsSchema,
  /** The caller's own choices about the listed conversations, by main session: the choice that decides for each (of its
   * own and its branch's, as `readerChoiceFor` picks: Archive for me or Archive branch for me `archived`, Unarchive for
   * me `kept`), as a teammate's row's `place.choice`. Never another member's; none for a team API key. */
  choices: z.record(z.string(), readerChoiceSchema),
});
/** A conversation archived for the team, as the Archive tab's Sessions lists it: its main session, who archived it and
 * when, its latest activity, whether there is new work in it since (`activeAgain`: it stays in the archive), and
 * whether the caller may unarchive it for the team or remove it (an admin, or its owner). */
const teamArchivedSessionSchema = teamSessionArchiveSchema.extend({ lastActivityAt: z.string(), activeAgain: z.boolean(), canManage: z.boolean() });
/** getTeamArchive's answer. */
const teamArchiveSchema = z.object({
  team: teamSchema,
  members: z.array(teamListMemberSchema),
  tabs: teamListTabsSchema,
  /** Branches: per repository, the branch names it lists, how many it has, when the latest was archived. */
  groups: z.array(teamListGroupSchema),
  /** The repositories of both lists' groups. */
  repositories: z.array(teamListRepositorySchema),
  /** The branches archived for the team, with how many conversations on them the archive holds. */
  branches: z.array(z.object({
    repositoryKey: z.string(), branchName: z.string(), path: z.string(),
    teamArchive: teamBranchArchiveSchema,
    sessions: z.number().int().nonnegative(),
    archivedAt: z.string(), lastActivityAt: z.string(), canManage: z.boolean(),
  })),
  /** Sessions: the conversations archived for the team, by repository (`groups` as the branches'), the most recently
   * archived first; `rows` their sessions as getTeamWork's rows (each main session followed by the sessions under it
   * the archive holds), `archives` each one's archive. */
  sessions: z.object({
    groups: z.array(teamListGroupSchema),
    rows: z.array(teamListRowSchema),
    archives: z.array(teamArchivedSessionSchema),
    total: z.number().int().nonnegative(),
    /** The branches of the listed conversations' main sessions, as getTeamWork's `branches`. */
    branches: z.array(z.object({ repositoryKey: z.string(), branchName: z.string(), path: z.string(), review: branchReviewSchema.nullable(), canManage: z.boolean() })),
  }),
  unreadableSubagents: teamUnreadableSubagentsSchema,
  /** The caller's own choices about the listed conversations, as getTeamWork's. */
  choices: z.record(z.string(), readerChoiceSchema),
});
export type TeamWorkResponse = z.infer<typeof teamWorkSchema>;
export type TeamArchiveResponse = z.infer<typeof teamArchiveSchema>;
export type TeamListRow = z.infer<typeof teamListRowSchema>;
/** A share that makes a session readable: on itself (depth 0) or an ancestor. */
const shareCoverageSchema = z.object({
  id: z.string(),
  kind: shareScopeSchema,
  team: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
  sharedSessionId: z.string().nullable(),
  sharedSessionName: z.string().nullable(),
  branchName: z.string().nullable(),
  depth: z.number().int().nonnegative(),
  sharedBy: teamPersonSchema.nullable(),
  createdAt: z.string(),
});
/** A member of one of the owner's teams a conversation is shared with, instead of the whole team (`team`), as its owner
 * manages it: how the share reaches it (of the conversation, `depth` 0, or of one above it that started it), and what
 * became of the email that told them (null: none was asked for), with the states of a team invitation's. */
const sharedMemberSchema = z.object({
  id: z.string(),
  team: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
  member: teamPersonSchema,
  sharedSessionId: z.string(),
  sharedSessionName: z.string().nullable(),
  depth: z.number().int().nonnegative(),
  sharedBy: teamPersonSchema,
  createdAt: z.string(),
  emailDelivery: teamInvitationEmailSchema.nullable(),
});
export type SharedMember = z.infer<typeof sharedMemberSchema>;
/** What a team shares without the Team plan, for a member about to share something with it. */
const teamShareLimitSchema = z.object({
  team: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
  role: teamRoleSchema,
  /** How many sessions it shares at a time, and how many it shares now. */
  limit: z.number().int(),
  shared: z.number().int(),
  /** The session asked about has no room: sharing it is refused until one of these isn't shared any more. */
  full: z.boolean(),
  /** The sessions it shares, the latest first, at most 20: each once, with the sessions it started. */
  sessions: z.array(z.object({
    /** Null for one shared with specific members the caller isn't among: only whose it is. */
    id: z.string().nullable(),
    name: z.string().nullable(),
    owner: teamPersonSchema,
    /** False: shared with specific members alone. */
    wholeTeam: z.boolean(),
    /** The shares the caller can end so that it isn't shared any more: their own, and an admin any with the whole team. */
    shareIds: z.array(z.string()),
    /** One of the team's own chats (its owner is the team): archiving it makes room. */
    ownedByTeam: z.boolean(),
  })),
  /** Who can get the Team plan for it. */
  admins: z.array(teamPersonSchema),
});
export type TeamShareLimit = z.infer<typeof teamShareLimitSchema>;
/** The refusal of what gives lasting access or shows a secret: `approval_required` names the request that waits for the
 * account's owner (`approval`), and `confirmation_required` what a browser's person confirms first (`confirmation`), or
 * `recent_sign_in_required` where signing in again confirms it. */
const guardedErrorSchema = z.object({
  error: z.string(),
  code: z.string().optional(),
  approval: approvalReferenceSchema.optional(),
  confirmation: confirmationRequestSchema.optional(),
});
const teamErrorSchema = guardedErrorSchema;
const teamErrorResponses = { 400: teamErrorSchema, 403: teamErrorSchema, 404: teamErrorSchema, 409: teamErrorSchema };
/** A share's: also what a team doesn't share without the Team plan, where the installation sells plans: one session more
 * than it shares at a time (`team_share_limit`), or a whole branch or project (`team_plan_required`). */
const shareErrorResponses = { ...teamErrorResponses, 402: teamErrorSchema };
const approvalErrorResponses = { 400: teamErrorSchema, 403: teamErrorSchema, 404: teamErrorSchema, 409: teamErrorSchema, 429: teamErrorSchema, 503: teamErrorSchema };
const approvalParamsSchema = z.object({ approvalId: z.string().min(1).max(100) });
const teamParamsSchema = z.object({ team: z.string().min(1).max(100) });
const teamSessionParamsSchema = teamParamsSchema.extend({ sessionId: z.string() });
/** A published conversation, by its session's ID. */
const publicSessionParamsSchema = z.object({ sessionId: z.string().min(1).max(128) });
/** A published conversation's session as anyone reads it: as team members see a shared one
 * (a publication shows what a team member sees), its `path` its public page,
 * `/p/<session>`. */
const publicSessionSchema = teamSessionSchema;
export type PublicSession = z.infer<typeof publicSessionSchema>;
/** A conversation's publication as its owner sees it: published by its own (`publication`)
 * or by a session above it (`inherited`, the nearest), each with whether its visitors read the
 * branch's code and Git (`code`), and the link anyone reads it at. */
const sessionPublicationSchema = z.object({
  sessionId: z.string(),
  published: z.boolean(),
  url: z.string(),
  publication: z.object({ id: z.string(), publishedAt: z.string(), code: z.boolean() }).nullable(),
  inherited: z.object({ sessionId: z.string(), sessionName: z.string().nullable(), depth: z.number().int().positive(), publishedAt: z.string(), code: z.boolean() }).nullable(),
  /** An administrator took it off the web, itself or with the session above it (`inherited`, named by `sessionName`):
   * why, and since when. It can't be published while this is set. */
  removal: z.object({
    reason: z.string(),
    /** The rule or law it breaks; null where the administrator named none. */
    rule: z.string().nullable(),
    removedAt: z.string(),
    inherited: z.boolean(),
    sessionName: z.string().nullable(),
    /** The address an objection goes to; null where the installation names none. */
    contact: z.string().nullable(),
  }).nullable(),
});
export type SessionPublication = z.infer<typeof sessionPublicationSchema>;
/** Prompt access to a conversation: who may prompt it, a team or one member. */
const promptGranteeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("team"), team: z.object({ slug: z.string(), name: z.string() }) }),
  z.object({ kind: z.literal("member"), person: teamPersonSchema }),
]);
/** A grant as its owner manages it: the grantee, the model (the owner's connection) and worker its messages run on,
 * when it ends (null: until revoked) and whether its grantee can prompt now (`active`: they read the conversation). */
const promptGrantSchema = z.object({
  id: z.string(),
  grantee: promptGranteeSchema,
  selection: modelSelectionSchema,
  workerLabel: z.string(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  active: z.boolean(),
});
const promptRequestSchema = z.object({ id: z.string(), requester: teamPersonSchema, team: z.object({ slug: z.string(), name: z.string() }), note: z.string().nullable(), createdAt: z.string() });
const sessionPromptAccessSchema = z.object({
  sessionId: z.string(),
  grants: z.array(promptGrantSchema),
  requests: z.array(promptRequestSchema),
  // Whom it can be given to: the teams that read the conversation (`everyone`), each with its members but the owner, and
  // those it is shared in with specific members, each with those.
  teams: z.array(z.object({ slug: z.string(), name: z.string(), everyone: z.boolean(), members: z.array(teamPersonSchema) })),
});
export type SessionPromptAccess = z.infer<typeof sessionPromptAccessSchema>;
/** Who may prompt a conversation now with its owner's prompt access: a team or one member, until when (null: until
 * revoked). */
const prompterSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("team"), team: z.object({ slug: z.string(), name: z.string() }), expiresAt: z.string().nullable() }),
  z.object({ kind: z.literal("member"), person: teamPersonSchema, expiresAt: z.string().nullable() }),
]);
/** A reader's prompt access to a teammate's conversation: their grant (the model by its ID, effort and speed, never the
 * owner's connection), else their pending request, and who may prompt it now. */
const readerPromptAccessSchema = z.object({
  grant: z.object({
    id: z.string(),
    model: z.string(),
    effort: z.string().nullable(),
    speed: modelSpeedSchema.optional(),
    workerLabel: z.string(),
    expiresAt: z.string().nullable(),
    via: z.discriminatedUnion("kind", [z.object({ kind: z.literal("team"), team: z.object({ slug: z.string(), name: z.string() }) }), z.object({ kind: z.literal("member") })]),
  }).nullable(),
  request: z.object({ id: z.string(), note: z.string().nullable(), createdAt: z.string() }).nullable(),
  prompters: z.array(prompterSchema),
  /** Whether the owner's account is disabled: the conversation is read-only, and nobody is there to ask for access. */
  ownerDisabled: z.boolean(),
});
export type ReaderPromptAccess = z.infer<typeof readerPromptAccessSchema>;
/** One of a shared session's commands as a teammate reads it: the owner's
 * view of the run, with the worker that runs it as the owner's sidebar names it,
 * without the owner's project ID, process ID, argv and routes; `error` in a reader's words. */
const teamProcessRunSchema = activeProcessRunSchema.omit({ target: true, platform: true, arch: true, pid: true, argv: true, logPath: true });
export type TeamProcessRun = z.infer<typeof teamProcessRunSchema>;
/** One of a published conversation's commands as anyone reads it: a teammate's view, without the computer it ran on and
 * its folder there. The ID of one on a remote doesn't name the remote. */
const publicProcessRunSchema = teamProcessRunSchema.omit({ workerLabel: true, cwd: true, cwdLabel: true });
export type PublicProcessRun = z.infer<typeof publicProcessRunSchema>;

// A conversation's recorded files: what
// its messages link, attach and save, with the size and SHA-256 recorded then.
const conversationFileSchema = z.object({
  id: z.string(),
  nodeId: z.string().nullable(),
  kind: z.enum(CONVERSATION_FILE_KINDS),
  path: z.string(),
  name: z.string(),
  size: z.number().int().nonnegative().nullable(),
  sha256: z.string().nullable(),
  recordedAt: z.string(),
  state: z.enum(CONVERSATION_FILE_STATES),
  scope: z.enum(CONVERSATION_FILE_SCOPES).nullable(),
  sharing: z.enum(CONVERSATION_FILE_SHARING),
  shared: z.boolean(),
  cached: z.boolean(),
});
const conversationFilesPageSchema = z.object({ files: z.array(conversationFileSchema), nextCursor: z.string().nullable() });
const conversationFilesQuerySchema = z.object({ cursor: z.string().max(512).optional(), limit: z.coerce.number().int().min(1).max(200).optional() });
// Files shared on their own: a file of the owner's
// conversation as the file viewer names it, the versions teams open, and the team's Files tab.
const sharedFileRefSchema = z.discriminatedUnion("kind", [
  // A message's link: its path, and the node whose worker reads it.
  z.object({ kind: z.literal("link"), path: z.string().min(1).max(4096), nodeId: z.string().min(1).max(200) }),
  // A file of the conversation's artifacts folder, and the worker holding it when an attachment names one.
  z.object({ kind: z.literal("artifact"), filename: z.string().min(1).max(1024), workerId: z.string().min(1).max(256).nullable().optional() }),
  // One of the conversation's records (the Files view).
  z.object({ kind: z.literal("recorded"), fileId: z.string().regex(/^f[0-9a-f]{40}$/) }),
  // A file of the conversation's checkout as the Code panel beside the chat shows it: its path in the checkout.
  z.object({ kind: z.literal("checkout"), path: z.string().min(1).max(2000) }),
]);
// The same, in a query: `kind` with `path` and `node`, `file` and `worker`, `id`, or a checkout's `path`. `measure=0`:
// nothing asks a worker.
const sharedFileQuerySchema = z.object({
  kind: z.enum(["link", "artifact", "recorded", "checkout"]),
  path: z.string().min(1).max(4096).optional(),
  node: z.string().min(1).max(200).optional(),
  file: z.string().min(1).max(1024).optional(),
  worker: z.string().min(1).max(256).optional(),
  id: z.string().regex(/^f[0-9a-f]{40}$/).optional(),
  measure: z.enum(["0", "1"]).optional(),
});
const fileVersionSchema = z.object({ size: z.number().int().nonnegative(), sha256: z.string(), at: z.string() });
const fileVersionViaSchema = z.enum(["conversation", "share"]);
const sessionFileSharingSchema = z.object({
  // The file as the conversation names it (`$OTTI_SESSION_ID` resolved), and its name.
  path: z.string(),
  name: z.string(),
  // Whether the file was looked at as it is now (`measure`); without, the next three say nothing.
  measured: z.boolean(),
  // The file as it is now, which Share shares: null while it can't be read (`currentError`), or when Share copies it
  // into the conversation's artifacts folder (`copies`: outside the conversation's own files, or not synchronized).
  current: z.object({ size: z.number().int().nonnegative(), sha256: z.string() }).nullable(),
  currentError: z.string().nullable(),
  copies: z.boolean(),
  // Why it can't be shared at all (a folder, a file that was missing), or null.
  refusal: z.string().nullable(),
  // Every team of the owner's: whether it reads the conversation, its share of the file on its own (the version it
  // pins), the version it opens now (the newest shared with it) and the file's page there.
  teams: z.array(z.object({
    team: z.object({ slug: z.string(), name: z.string() }),
    conversation: z.object({ kind: shareScopeSchema, depth: z.number().int().nonnegative(), branchName: z.string().nullable(), sharedSessionName: z.string().nullable() }).nullable(),
    share: z.object({ id: z.string(), version: fileVersionSchema }).nullable(),
    opens: fileVersionSchema.extend({ via: fileVersionViaSchema }).nullable(),
    href: z.string(),
  })),
});
const teamFileSchema = z.object({
  // One file of one owner: the row's identity.
  key: z.string(),
  name: z.string(),
  path: z.string(),
  sessionId: z.string(),
  // How the version came in: a message's link, an attachment, a saved file, an upload, or `share` (shared on its own).
  kind: z.enum(CONVERSATION_FILE_KINDS),
  size: z.number().int().nonnegative(),
  sha256: z.string(),
  at: z.string(),
  via: fileVersionViaSchema,
  owner: teamPersonSchema,
  // The conversation, when the team reads it.
  session: z.object({ id: z.string(), name: z.string().nullable(), path: z.string() }).nullable(),
  // The team's share of the file on its own, and whether the caller may stop it (its owner, a team admin).
  share: z.object({ id: z.string(), canRemove: z.boolean() }).nullable(),
  // The file's page: /t/<team>/s/<session>/file?path=…
  href: z.string(),
});
const fileShareErrorSchema = z.object({ error: z.string(), code: z.string().optional() });
const fileShareErrorResponses = { 400: fileShareErrorSchema, 403: fileShareErrorSchema, 404: fileShareErrorSchema, 409: fileShareErrorSchema, 413: fileShareErrorSchema, 503: fileShareErrorSchema };
export type SessionFileSharingResponse = z.infer<typeof sessionFileSharingSchema>;
export type TeamFileResponse = z.infer<typeof teamFileSchema>;
// The plan a session shows: the synchronized copy of the file its agent named with show_plan.
const sessionPlanSchema = z.object({
  path: z.string().nullable(),
  head: z.string().nullable(),
  state: z.enum(["none", "waiting", "invalid", "ready"]),
  content: z.string().optional(),
  issues: z.array(z.string()).optional(),
});

// Team integrations: API keys, the event feed and webhooks.
const teamSessionStatusSchema = z.enum(TEAM_SESSION_STATUSES);
const teamRefSchema = z.object({ id: z.string(), slug: z.string(), name: z.string() });
/** A shared session as integrations read it, with links a tracker can show. */
const teamIntegrationSessionSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  status: teamSessionStatusSchema,
  // The sequence of the event that last reported the status; null until the event sweep reported it.
  statusVersion: z.number().int().nonnegative().nullable(),
  execution: sessionExecutionSchema,
  // Null for an account workspace conversation, which works in no project and on no branch: its repository is its
  // owner's workspace, `~<handle>`.
  projectSlug: z.string().nullable(),
  branchName: z.string().nullable(),
  repository: teamRepositoryViewSchema,
  owner: teamPersonSchema,
  parentSessionId: z.string().nullable(),
  workItems: z.array(workItemSchema),
  launch: launchViewSchema.nullable(),
  // Archived for the team: its conversation (`scope` session) or its branch (`scope` branch), when
  // and by whom; null while it isn't. Its owner's own archive (frozen) is no team archive.
  teamArchive: teamBranchArchiveSchema.extend({ scope: z.enum(["session", "branch"]) }).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  // `branch`: the branch's team page, null for an account workspace conversation.
  links: z.object({ session: z.string(), branch: z.string().nullable() }),
});
// The branch's review as integrations read it: the review
// record with the fields integrations read.
// A review known only by a session's link has no status, draft or number.
const teamIntegrationReviewSchema = integrationReviewSchema;
const teamIntegrationBranchSchema = z.object({
  repository: teamRepositoryViewSchema,
  branchName: z.string(),
  // The most significant status of its sessions: running, waiting_for_input, provisioning, failed, stopped, completed, idle.
  status: teamSessionStatusSchema,
  lastActivityAt: z.string(),
  sessions: z.array(teamIntegrationSessionSchema),
  workItems: z.array(workItemSchema),
  // The pull or merge request the event sweep last found for the branch.
  reviewRequest: teamIntegrationReviewSchema.nullable(),
  // Archived for the team: when and by whom; null while it isn't.
  teamArchive: teamBranchArchiveSchema.nullable(),
  links: z.object({ branch: z.string() }),
});
/** Filters of the session and branch lists. `status` takes several,
 * comma-separated; `workItem` is a work item's URL (its identity). */
const teamIntegrationFiltersSchema = z.object({
  remote: z.string().min(1).max(2048).optional(),
  branch: z.string().min(1).max(256).optional(),
  workItem: z.string().min(1).max(MAX_WORK_ITEM_URL_CHARS).optional(),
  status: z.string().min(1).max(200).optional(),
});
const teamEventSchema = z.object({
  id: z.string(),
  type: z.enum(TEAM_EVENT_TYPES),
  sequence: z.number().int().positive(),
  createdAt: z.string(),
  team: teamRefSchema,
  data: z.record(z.string(), z.unknown()),
});
const teamApiKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  // The token's start, `otti_team_<public id>`, to recognize the key.
  prefix: z.string(),
  scopes: z.array(z.string()),
  createdBy: z.object({ id: z.string(), name: z.string(), handle: z.string() }).nullable(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
const teamWebhookDeliveryStatusSchema = z.enum(["pending", "delivering", "delivered", "failed"]);
const teamWebhookSchema = z.object({
  id: z.string(),
  url: z.string(),
  active: z.boolean(),
  createdBy: z.object({ id: z.string(), name: z.string(), handle: z.string() }).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastDelivery: z.object({ status: teamWebhookDeliveryStatusSchema, at: z.string(), responseStatus: z.number().int().nullable() }).nullable(),
});
const teamWebhookAttemptSchema = z.object({ at: z.string(), status: z.number().int().nullable(), error: z.string().nullable(), durationMs: z.number().int().nonnegative() });
const teamWebhookDeliverySchema = z.object({
  id: z.string(),
  event: z.object({ id: z.string(), type: z.string(), sequence: z.number().int() }),
  status: teamWebhookDeliveryStatusSchema,
  attempts: z.number().int().nonnegative(),
  maxAttempts: z.number().int().positive(),
  responseStatus: z.number().int().nullable(),
  error: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  nextAttemptAt: z.string().nullable(),
  lastAttemptAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  createdAt: z.string(),
  attemptLog: z.array(teamWebhookAttemptSchema),
});
const teamWebhookParamsSchema = teamParamsSchema.extend({ webhookId: z.string() });

/** What a request to compact a session's context did (`SessionCompactionReceipt`). */
const sessionCompactionReceiptSchema = z.object({
  sessionId: z.string(),
  compaction: z.object({
    requestId: z.string(),
    status: z.enum(["requested", "started", "already_compacting"]),
    when: z.enum(["next_boundary", "on_continue", "now"]).optional(),
    stopped: z.literal(true).optional(),
    instructions: z.boolean(),
    detail: z.string(),
  }),
});
/** Optional instructions for the summary of a requested compaction. */
const compactionInstructionsSchema = z.string().trim().min(1).max(COMPACTION_INSTRUCTIONS_MAX_CHARS).optional();

const connectionNameSchema = z.string().max(CONNECTION_NAME_MAX_LENGTH, "The name can have at most 200 characters");
const connectionBaseUrlSchema = z.string().max(CONNECTION_ADDRESS_MAX_LENGTH, "The address can have at most 2,048 characters");

export const contract = defineContract({
  // Teams. Any user creates a team and is its admin;
  // members read what is shared with the team and never act on it. A team
  // that the caller is not a member of answers 404.
  listTeams: {
    type: "standard", method: "GET", path: "/teams",
    responses: { [Status.OK]: z.object({ teams: z.array(teamSchema), invitations: z.array(teamInvitationSchema) }) },
    errorResponses: teamErrorResponses,
  },
  createTeam: {
    type: "standard", method: "POST", path: "/teams",
    body: z.object({ slug: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(100) }),
    responses: { [Status.Created]: teamSchema },
    errorResponses: teamErrorResponses,
  },
  getTeam: {
    type: "standard", method: "GET", path: "/teams/:team",
    params: teamParamsSchema,
    // Pending invitations are listed for admins only, and so is who left since the team has workers of its own, until an
    // admin has seen to what they could use there (`person`: null once their account is gone; `disabled`: still a member,
    // whose account was disabled).
    responses: {
      [Status.OK]: z.object({
        team: teamSchema, invitations: z.array(teamInvitationSchema),
        // `disabled`: still a member, whose account was disabled, so that nobody signs in to it.
        members: z.array(teamMemberSchema.extend({ disabled: z.boolean() })),
        formerMembers: z.array(z.object({
          userId: z.string(), person: teamPersonSchema.nullable(), leftAt: z.string(), disabled: z.boolean(),
          // What of it is still as it was when they left: a secret by its name, an SSH key or an access token by its git
          // host, a worker by its name, and so a sign-in that no worker connected with yet; `project`, by its slug, where
          // it is that project's alone. And what they entered or made themselves: a variable by its name, an API key of
          // the team by its name, a webhook by its host, an open invitation by whom it is for.
          kept: z.array(z.object({ kind: z.enum(["secret", "variable", "ssh_key", "access_token", "worker", "sign_in", "api_key", "webhook", "invitation"]), name: z.string(), project: z.string().nullable() })),
        })),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  dismissFormerTeamMember: {
    type: "standard", method: "DELETE", path: "/teams/:team/former-members/:userId",
    params: teamParamsSchema.extend({ userId: z.string() }),
    responses: { [Status.OK]: z.object({ dismissed: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  updateTeam: {
    type: "standard", method: "PATCH", path: "/teams/:team",
    params: teamParamsSchema,
    body: z.object({ name: z.string().trim().min(1).max(100) }),
    responses: { [Status.OK]: teamSchema },
    errorResponses: teamErrorResponses,
  },
  deleteTeam: {
    type: "standard", method: "DELETE", path: "/teams/:team",
    params: teamParamsSchema,
    responses: { [Status.OK]: z.object({ deleted: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // An admin gives the team workers, projects and secrets of its own. Asked again, it changes nothing.
  setUpTeamWorkers: {
    type: "standard", method: "POST", path: "/teams/:team/account",
    params: teamParamsSchema,
    responses: { [Status.OK]: teamSchema },
    errorResponses: teamErrorResponses,
  },
  // By handle, or by email: an address an account signs in with names that
  // account, any other someone without one. The invitee accepts after
  // signing in, and is emailed.
  createTeamInvitation: {
    type: "standard", method: "POST", path: "/teams/:team/invitations",
    params: teamParamsSchema,
    body: z.object({ invitee: z.string().trim().min(1).max(320), role: teamRoleSchema.default("member") }),
    responses: { [Status.Created]: teamInvitationSchema },
    errorResponses: teamErrorResponses,
  },
  // Who a handle or an address names, as the invite field shows it as it is typed (admins).
  previewTeamInvitee: {
    type: "standard", method: "GET", path: "/teams/:team/invitee",
    params: teamParamsSchema,
    query: z.object({ invitee: z.string().trim().min(1).max(320) }),
    responses: { [Status.OK]: teamInviteePreviewSchema },
    errorResponses: { ...teamErrorResponses, 429: teamErrorSchema },
  },
  // An admin emails a pending invitation again, or for the first time (one made before invitation emails).
  resendTeamInvitationEmail: {
    type: "standard", method: "POST", path: "/teams/:team/invitations/:invitationId/email",
    params: teamParamsSchema.extend({ invitationId: z.string() }),
    responses: { [Status.OK]: teamInvitationSchema },
    errorResponses: { ...teamErrorResponses, 429: teamErrorSchema },
  },
  deleteTeamInvitation: {
    type: "standard", method: "DELETE", path: "/teams/:team/invitations/:invitationId",
    params: teamParamsSchema.extend({ invitationId: z.string() }),
    responses: { [Status.OK]: z.object({ deleted: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  acceptTeamInvitation: {
    type: "standard", method: "POST", path: "/team-invitations/:invitationId/accept",
    params: z.object({ invitationId: z.string() }),
    responses: { [Status.OK]: teamSchema },
    errorResponses: teamErrorResponses,
  },
  declineTeamInvitation: {
    type: "standard", method: "POST", path: "/team-invitations/:invitationId/decline",
    params: z.object({ invitationId: z.string() }),
    responses: { [Status.OK]: z.object({ declined: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  updateTeamMember: {
    type: "standard", method: "PATCH", path: "/teams/:team/members/:userId",
    params: teamParamsSchema.extend({ userId: z.string() }),
    body: z.object({ role: teamRoleSchema }),
    responses: { [Status.OK]: teamMemberSchema },
    errorResponses: teamErrorResponses,
  },
  // An admin removes a member; a member removes themselves to leave. The
  // member's shares with the team end with the membership.
  removeTeamMember: {
    type: "standard", method: "DELETE", path: "/teams/:team/members/:userId",
    params: teamParamsSchema.extend({ userId: z.string() }),
    responses: { [Status.OK]: z.object({ removed: z.boolean(), left: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // The member's own choice of the team's projects in their sidebar:
  // every project shows until
  // they hide it, also one shared with the team later. A hidden project's
  // teammates' sessions are out of the caller's sidebar list (getSessionList),
  // unless its Whose names the team; the team page, the session tables, links
  // and mentions don't change. Only the member reads or sets it: an admin
  // can't set a member's, and nothing else shows it (the team's pages, its API
  // keys and its feed). `setTeamSidebar` shows or hides the projects it names
  // (by key; a key the team has no project for is kept as the member's choice
  // should one come) and answers as `getTeamSidebar`.
  getTeamSidebar: {
    type: "standard", method: "GET", path: "/teams/:team/sidebar",
    params: teamParamsSchema,
    responses: { [Status.OK]: teamSidebarSchema },
    errorResponses: teamErrorResponses,
  },
  setTeamSidebar: {
    type: "standard", method: "PUT", path: "/teams/:team/sidebar",
    params: teamParamsSchema,
    body: z.object({
      projects: z.array(z.object({ key: z.string().trim().min(1).max(TEAM_SIDEBAR_KEY_MAX_LENGTH), shown: z.boolean() })).min(1).max(TEAM_SIDEBAR_HIDDEN_MAX),
    }),
    responses: { [Status.OK]: teamSidebarSchema },
    errorResponses: teamErrorResponses,
  },
  // The team page's Active list: every session the team reads that is live, the caller's own
  // shared sessions included, as conversations (a main session and the live
  // subagents under it, wherever they work), grouped and paged on the server
  // as the sidebar's list is (getSessionList). Query:
  // - `grouping`: `repository` (the default) and `branch` group by repository,
  //   `member` by the main session's owner, `status` lists one page under
  //   the statuses' buckets (waiting for their owner, working, the rest).
  // - `open`: per group how many conversations to list, `<group>:<n>` with
  //   the group's key (a repository key, or a member's user ID) URI-encoded,
  //   comma-separated, `*:<n>` for the groups not named (10 by default).
  //   `limit`: the page of the grouping by status.
  // - `member`: one member's conversations (Whose's place on the team page).
  //   `counts` are of what it lets in, whatever `filter`.
  // - `filter`: the list's filter language (shared/chat-filter.ts), matched
  //   by what the page shows of a conversation; never `unseen` or `draft`,
  //   which are their owners'. `project:` takes a repository by any of its
  //   names (`api`, `acme/api`, `github.com/acme/api`), and `project:none` the
  //   members' chats without a project. `today`: when the caller's day began
  //   (an ISO time), for the filter's `today`; by default the day in UTC.
  getTeamWork: {
    type: "standard", method: "GET", path: "/teams/:team/work",
    params: teamParamsSchema,
    query: z.object({
      grouping: z.enum(["repository", "member", "branch", "status"]).default("repository"),
      order: z.enum(["activity", "created", "name"]).default("activity"),
      open: z.string().max(20_000).optional(),
      limit: z.coerce.number().int().min(0).max(1000).optional(),
      member: z.string().max(200).optional(),
      filter: z.string().max(CHAT_FILTER_MAX_LENGTH).optional(),
      today: z.string().datetime({ offset: true }).optional(),
    }),
    responses: { [Status.OK]: teamWorkSchema },
    errorResponses: teamErrorResponses,
  },
  // The team page's Archive: what was archived for the team (an owner's own archive never files anything here).
  // Branches: the branches archived for the team (`teamArchive`),
  // by repository, the most recently archived first, `open` paging each repository's branches as getTeamWork's
  // groups. Sessions: the conversations archived for the team, the same way, `sessionsOpen` paging them.
  getTeamArchive: {
    type: "standard", method: "GET", path: "/teams/:team/archive",
    params: teamParamsSchema,
    query: z.object({ open: z.string().max(20_000).optional(), sessionsOpen: z.string().max(20_000).optional() }),
    responses: { [Status.OK]: teamArchiveSchema },
    errorResponses: teamErrorResponses,
  },
  // A branch's permanent page, /t/<team>/<repository>/tree/<branch>: `path`
  // is everything after /t/<team>/. It lists the branch's sessions in the
  // team page's rows (getTeamWork): `roots` are its conversations, its
  // sessions whose parent isn't on it, by latest activity; `rows` hold them
  // and the readable sessions elsewhere that the list nests (the subagents of
  // its sessions at any depth, on other branches or in other projects) or
  // that started its sessions.
  getTeamBranch: {
    type: "standard", method: "GET", path: "/teams/:team/branch",
    params: teamParamsSchema,
    query: z.object({ path: z.string().min(1).max(2048) }),
    responses: {
      [Status.OK]: z.object({
        team: teamSchema, repository: teamListRepositorySchema, branchName: z.string(), path: z.string(),
        rows: z.array(teamListRowSchema), roots: z.array(z.string()), unreadableSubagents: teamUnreadableSubagentsSchema,
        // The branch's review, as getTeamWork's branches have it; `primary` when it is a member's project's primary
        // branch, which has no review.
        review: branchReviewSchema.nullable(), primary: z.boolean(),
        // Archived for the team, and whether the caller may act on it (see getTeamWork).
        teamArchive: teamBranchArchiveSchema.nullable(), canManage: z.boolean(),
        // The caller's own choices about its conversations, as getTeamWork's.
        choices: z.record(z.string(), readerChoiceSchema),
        // The team's archives of conversations on its own (not by the branch), one per listed row they cover (`sessionId`
        // is the row's): such a row's menu offers Unarchive for <team> rather than Archive for <team>….
        archives: z.array(teamSessionArchiveSchema),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // Archiving a branch for the whole team: a team
  // admin, or a member whose work on the branch the team reads, moves it into
  // the team archive, on the team page and in members' sidebars, and back.
  // Members' own branches, checkouts and sessions stay as they are. 201 when
  // it is archived now, 200 with `created: false` when it already was.
  archiveTeamBranch: {
    type: "standard", method: "POST", path: "/teams/:team/branches/archive",
    params: teamParamsSchema,
    body: teamBranchRefSchema,
    responses: {
      [Status.Created]: z.object({ created: z.boolean(), teamArchive: teamBranchArchiveSchema }),
      [Status.OK]: z.object({ created: z.boolean(), teamArchive: teamBranchArchiveSchema }),
    },
    errorResponses: teamErrorResponses,
  },
  // `unarchived: false` when it wasn't archived.
  unarchiveTeamBranch: {
    type: "standard", method: "POST", path: "/teams/:team/branches/unarchive",
    params: teamParamsSchema,
    body: teamBranchRefSchema,
    responses: { [Status.OK]: z.object({ unarchived: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // What removing a branch from the team would do; changes nothing.
  previewTeamBranchRemoval: {
    type: "standard", method: "POST", path: "/teams/:team/branches/removal/preview",
    params: teamParamsSchema,
    body: teamBranchRefSchema,
    responses: { [Status.OK]: teamBranchRemovalSchema },
    errorResponses: teamErrorResponses,
  },
  // Removing a branch from the team: the same people revoke the
  // team's shares of every member's branch of that name and of the sessions
  // on it, whoever made them (`share.revoked`). A project share isn't split;
  // 409 `team_branch_not_removable` when nothing else shares it.
  removeTeamBranch: {
    type: "standard", method: "POST", path: "/teams/:team/branches/removal",
    params: teamParamsSchema,
    body: teamBranchRefSchema,
    responses: { [Status.OK]: teamBranchRemovalSchema },
    errorResponses: teamErrorResponses,
  },
  // Archiving a conversation for the whole team:
  // a team admin, or the conversation's owner, moves it into the team's Archive and,
  // by default, out of members' lists, and back. It never freezes, stops or notifies anything, and never touches its
  // owner's own lists; members keep it with Unarchive for me. A session stands for its conversation (its main session
  // as the team reads it). 201 when it is archived now, 200 with `created: false` when it already was.
  archiveTeamSession: {
    type: "standard", method: "POST", path: "/teams/:team/conversations/archive",
    params: teamParamsSchema,
    body: teamSessionRefSchema,
    responses: {
      [Status.Created]: z.object({ created: z.boolean(), teamArchive: teamSessionArchiveSchema }),
      [Status.OK]: z.object({ created: z.boolean(), teamArchive: teamSessionArchiveSchema }),
    },
    errorResponses: teamErrorResponses,
  },
  // `unarchived: false` when it wasn't archived for the team. `sessionId`: the conversation's main session.
  unarchiveTeamSession: {
    type: "standard", method: "POST", path: "/teams/:team/conversations/unarchive",
    params: teamParamsSchema,
    body: teamSessionRefSchema,
    responses: { [Status.OK]: z.object({ unarchived: z.boolean(), sessionId: z.string() }) },
    errorResponses: teamErrorResponses,
  },
  // What removing a conversation from the team would do; changes nothing.
  previewTeamSessionRemoval: {
    type: "standard", method: "POST", path: "/teams/:team/conversations/removal/preview",
    params: teamParamsSchema,
    body: teamSessionRefSchema,
    responses: { [Status.OK]: teamSessionRemovalSchema },
    errorResponses: teamErrorResponses,
  },
  // Removing a conversation from the team: the same people revoke the team's shares of its sessions, whoever made them
  // (`share.revoked`). A branch or project share isn't split: 409 `team_session_not_removable` when nothing but those
  // (or a share of a session above it) shares it.
  removeTeamSession: {
    type: "standard", method: "POST", path: "/teams/:team/conversations/removal",
    params: teamParamsSchema,
    body: teamSessionRefSchema,
    responses: { [Status.OK]: teamSessionRemovalSchema },
    errorResponses: teamErrorResponses,
  },
  // The caller's own choices about other members' work:
  // Archive for me (a teammate's conversation) and Archive branch for me (every session of a teammate
  // branch, now and later) take it out of the caller's lists whatever the teams do. Private: nothing else shows them.
  archiveForMe: {
    type: "standard", method: "POST", path: "/reader-choices/archive",
    body: readerChoiceRequestSchema,
    responses: { [Status.OK]: z.object({ results: z.array(readerChoiceResultSchema) }) },
    errorResponses: teamErrorResponses,
  },
  // Unarchive for me: what the caller archived for themselves comes back (the choice goes); what a team of theirs
  // archived is kept in their lists (`kept`), marked, and stays in the team's archive for everyone else.
  unarchiveForMe: {
    type: "standard", method: "POST", path: "/reader-choices/unarchive",
    body: readerChoiceRequestSchema,
    responses: { [Status.OK]: z.object({ results: z.array(readerChoiceResultSchema) }) },
    errorResponses: teamErrorResponses,
  },
  // Sets the caller's choices as given: what Undo after Archive for me or Unarchive for me sends.
  setReaderChoices: {
    type: "standard", method: "POST", path: "/reader-choices",
    body: readerChoiceSetRequestSchema,
    responses: { [Status.OK]: z.object({ results: z.array(readerChoiceResultSchema) }) },
    errorResponses: teamErrorResponses,
  },
  getTeamShares: {
    type: "standard", method: "GET", path: "/teams/:team/shares",
    params: teamParamsSchema,
    responses: {
      [Status.OK]: z.object({
        shares: z.array(z.object({
          id: z.string(), kind: shareScopeSchema, owner: teamPersonSchema, projectSlug: z.string().nullable(), repositoryKey: z.string(), branchName: z.string().nullable(),
          session: z.object({ id: z.string(), name: z.string().nullable(), path: z.string() }).nullable(), branchPath: z.string().nullable(),
          createdAt: z.string(), canRemove: z.boolean(),
        })),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // A shared session, read-only, with a window of the owner's conversation,
  // like getChatSession. Also: /history, /items/:itemId,
  // /calls/:toolCallId, /search and /events (SSE), which the server answers
  // like the owner's chat routes.
  getTeamChatSession: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId",
    params: teamSessionParamsSchema,
    query: chatWindowQuerySchema,
    responses: { [Status.OK]: chatSessionSchema },
    errorResponses: teamErrorResponses,
  },
  // A shared session's header: its shares, its branch page (none for an account workspace conversation), and the parent
  // and direct subagents the team reads, wherever they work. The team learns only how many subagents it can't read.
  getTeamSessionInfo: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/info",
    params: teamSessionParamsSchema,
    responses: {
      [Status.OK]: z.object({
        team: teamSchema, session: teamSessionSchema,
        // The team's shares that cover it. Without one, its owner shares it with the caller, one of the team's members:
        // `sharedWithYou` says who, when and through which session (`depth` 0: itself), and its branch has no page
        // there (`branchPath` null). Null for its owner too, who reads it through the team wherever they share it.
        shares: z.array(shareCoverageSchema),
        sharedWithYou: z.object({
          sharedSessionId: z.string(), sharedSessionName: z.string().nullable(), depth: z.number().int().nonnegative(),
          sharedBy: teamPersonSchema, createdAt: z.string(),
        }).nullable(),
        branchPath: z.string().nullable(),
        // Only the authenticated session owner gets a link to the writable view.
        sourceSessionPath: z.string().nullable(),
        // A member's own project for the session's repository, whose
        // sidebar lists the session under its branch; null without one, and
        // for team API keys.
        readerProjectId: z.string().nullable(),
        parent: teamSessionSchema.nullable(), subagents: z.array(teamSessionSchema), unreadableSubagents: z.number().int().nonnegative(),
        // Its branch's review: the owner's record of the branch the session is on, as the
        // sidebar's teammate rows carry it; none for a primary branch.
        review: branchReviewSchema.nullable(),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // What a member's own menu on a shared session's page offers, as their
  // sidebar row's menu does: every team of theirs that reads it, the page's first (Open in…, For everyone in…); where
  // its conversation is for them (`place`: Archive for me or Unarchive for me, and for its branch); the teams they may
  // archive its branch for (`manage`: its admins, and those that read the member's own work on the branch) and
  // archive its conversation for or remove it from (`manageSession`: its admins); their own project for its repository
  // (`readerProjectId`: Unarchive my branch…). Members only: a team API key has no menu. Read while the menu shows.
  getTeamSessionReaderMenu: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/reader-menu",
    params: teamSessionParamsSchema,
    responses: {
      [Status.OK]: z.object({
        teams: z.array(sessionReadingTeamSchema),
        place: readerPlaceSchema,
        manage: z.array(z.string()),
        manageSession: z.array(z.string()),
        readerProjectId: z.string().nullable(),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // A model a shared session names, as its owner's catalog names it: the
  // display name, the efforts it takes and who makes it, found by its ID among
  // all of the owner's connections (IDs are unique across them), for the
  // transcript's footers and Started sub-agent rows, whose reader has none of
  // the owner's providers; and its context window, for the context meter of a
  // teammate whose messages run on it, before the session's first request.
  // Never a connection's name or settings. `model` is
  // null for an ID the owner's catalogs don't list (a connection deleted since):
  // the reader names the model by its ID, as it is recorded.
  getTeamSessionModel: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/model",
    params: teamSessionParamsSchema,
    query: z.object({ id: modelIdSchema }),
    responses: {
      [Status.OK]: z.object({
        model: z.object({
          modelId: z.string(),
          displayName: z.string().optional(),
          efforts: z.array(modelEffortSchema),
          maker: modelMakerSchema.nullable(),
          contextWindow: z.number().int().positive(),
        }).nullable(),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // A shared session's token usage and estimated cost, with its readable
  // sub-agent tree: membership and the share checked as for opening the
  // session. Uses the viewer's own model cost parameters (with the owner's
  // catalog pricing presets as fallback) and omits the owner's connection
  // names, internal project IDs, and any sub-agents or ancestors the team
  // cannot read.
  getTeamSessionUsage: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/usage",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: sessionUsageResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionStatus: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/status",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: r5dctlSessionRunResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionOverview: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/conversation/overview",
    params: teamSessionParamsSchema,
    query: z.object({ view: z.enum(["standard", "skeleton"]).optional(), tail: z.coerce.number().int().min(1).max(200).optional() }),
    responses: { [Status.OK]: r5dctlConversationOverviewResponseSchema },
    errorResponses: teamErrorResponses,
  },
  // r5dctl's other reads of a shared session, in its
  // format: the transcript as the agent's model saw it (`conversation <id>`,
  // with `--raw`, `--tools` and `--system`), the agent's latest message
  // (`--last`), one node (`inspect-node`), one turn's work (`inspect-work`)
  // and its direct subagents (`sessions children`). A shell run's outcome
  // comes from the conversation only: nothing here asks the owner's workers.
  getTeamSessionConversation: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/conversation",
    params: teamSessionParamsSchema,
    query: r5dctlConversationQuerySchema,
    responses: { [Status.OK]: r5dctlConversationResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionChildren: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/children",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: z.array(r5dctlSessionListEntrySchema) },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionLastMessage: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/conversation/last",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: r5dctlConversationLastMessageResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionNode: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/conversation/nodes/:nodeId",
    params: teamSessionParamsSchema.extend({ nodeId: z.string().min(1) }),
    responses: { [Status.OK]: r5dctlConversationNodeResponseSchema },
    errorResponses: teamErrorResponses,
  },
  // A shared session's recorded files: those its teammates may open,
  // newest first. Their bytes are read at `…/file?id=` (or `?path=&node=`).
  listTeamSessionFiles: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/files",
    params: teamSessionParamsSchema,
    query: conversationFilesQuerySchema,
    responses: { [Status.OK]: conversationFilesPageSchema },
    errorResponses: teamErrorResponses,
  },
  // The plan a shared session shows, as its owner's chat shows
  // it: the synchronized copy, read without its owner's worker. A plan outside
  // the conversation's own files (plans, its checkout, memory notes) reads
  // `none` for a teammate.
  getTeamSessionPlan: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/plan",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: sessionPlanSchema },
    errorResponses: teamErrorResponses,
  },
  // A shared session's commands, for a teammate's sidebar and banner: the
  // commands its agent and its sub-agents the team reads run (`running`) or ran last (`ended`, the last first,
  // `limit`, 10 when absent), as the owner's Activity lists them, never the owner's own terminals. Membership and the
  // share are checked as for the session. `complete` is false while a worker that runs one of them is not reporting:
  // the list holds what it last reported. Ended commands whose output the server keeps are listed from there.
  getTeamSessionProcessRuns: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/process-runs",
    params: teamSessionParamsSchema,
    query: z.object({ state: z.enum(["running", "ended"]), limit: z.coerce.number().int().min(1).max(50).optional() }),
    responses: { [Status.OK]: z.object({ processes: z.array(teamProcessRunSchema), complete: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // One of those commands, whatever its state, for as long as its worker reports it or the server keeps its output (a
  // teammate's Command tab).
  getTeamSessionProcessRun: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/process-runs/:runId",
    params: teamSessionParamsSchema.extend({ runId: z.string().min(1).max(512) }),
    responses: { [Status.OK]: teamProcessRunSchema },
    errorResponses: teamErrorResponses,
  },
  // Its output, from where the owner's getProcessRunOutput reads it: the server's copy once the command ended and
  // its worker uploaded it, else the worker that runs it, through the server. The owner's secrets are redacted in it, or
  // it is withheld (`withheld`).
  getTeamSessionProcessRunOutput: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/process-runs/:runId/output",
    params: teamSessionParamsSchema.extend({ runId: z.string().min(1).max(512) }),
    query: z.object({
      cursor: z.string().max(512).optional(),
      from: z.enum(["beginning"]).optional(),
      maxBytes: z.coerce.number().int().min(1).max(64_000).optional(),
    }),
    responses: { [Status.OK]: processRunOutputSchema },
    errorResponses: teamErrorResponses,
  },
  // The worker each of a shared session's sessions is on, the session's and its sub-agents' the team reads, for a
  // teammate's Agents tab (a teammate's sidebar names workers as the owner's does).
  getTeamSessionWorkers: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/workers",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: z.object({ workers: z.array(z.object({ sessionId: z.string(), workerLabel: z.string() })) }) },
    errorResponses: teamErrorResponses,
  },
  // A shared session's agent context for a teammate's Usage tab: what its model request `step` was made of, as
  // the owner's getChatSessionContext answers it, and one part's text or tool definitions (what `otti conversation
  // --system --tools` gives a teammate). An MCP server's tools, which no request holds, stay the owner's.
  getTeamSessionContext: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/context",
    params: teamSessionParamsSchema,
    query: contextTargetQuerySchema,
    responses: { [Status.OK]: contextViewSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionContextPart: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/context/parts/:partId",
    params: teamSessionParamsSchema.extend({ partId: z.string().min(1) }),
    query: contextTargetQuerySchema,
    responses: { [Status.OK]: contextPartSchema },
    errorResponses: teamErrorResponses,
  },
  // The team page's Files tab: every file the team opens, newest first, a page at a
  // time: the files its members' shared conversations link, attach, save or upload, and the files shared with it on
  // their own, each file once at the newest version the team opens. `q` keeps the files whose name holds it, `member`
  // one member's (a user ID).
  listTeamFiles: {
    type: "standard", method: "GET", path: "/teams/:team/files",
    params: teamParamsSchema,
    query: z.object({
      cursor: z.string().max(1024).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
      q: z.string().max(200).optional(),
      member: z.string().max(200).optional(),
    }),
    responses: { [Status.OK]: z.object({ team: z.object({ slug: z.string(), name: z.string() }), files: z.array(teamFileSchema), nextCursor: z.string().nullable() }) },
    errorResponses: teamErrorResponses,
  },
  // One file as its page shows it (/t/<team>/s/<session>/file?path=…): the newest version the team opens, of a
  // conversation it reads or shared on its own. Its bytes are at /teams/:team/sessions/:session/file?path=….
  getTeamFile: {
    type: "standard", method: "GET", path: "/teams/:team/files/view",
    params: teamParamsSchema,
    query: z.object({ session: z.string().min(1).max(200), path: z.string().min(1).max(4096) }),
    responses: { [Status.OK]: z.object({ file: teamFileSchema }) },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionWork: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/conversation/work/:workId",
    params: teamSessionParamsSchema.extend({ workId: z.string().min(1) }),
    query: z.object({
      detail: r5dctlConversationWorkDetailSchema.optional(),
      calls: r5dctlConversationWorkCallsSchema.optional(),
      polls: r5dctlConversationWorkPollsSchema.optional(),
    }),
    responses: { [Status.OK]: r5dctlConversationWorkResponseSchema },
    errorResponses: teamErrorResponses,
  },
  // A shared session's branch, for the members of the team: sharing a session
  // shares its branch's code, the server's synchronized checkout and its history, read-only.
  // Each route checks membership and the share first, then reads the session's current branch with the
  // owner's ID, as the owner's Git routes read it (the same answers); no worker is asked. A reader reads the
  // session's branch and the project's primary branch, never the owner's other branches: Compare compares with the
  // primary branch, the heads and the branches named at a commit are those two, and a commit outside their history is
  // 404. The remote is the branch on the remote as the branch state last read it, never read
  // live with the owner's credentials; the owner's connection is left out (null) and the branch's ID is a digest of
  // it. Members only: team API keys read none of these (TEAM_API_KEY_ROUTES). Nothing writes. The branch's files are at
  // /teams/:team/sessions/:sessionId/code, /code/preview and /code/raw.
  //
  // What the reader's Git view starts from: the branch, the project's primary branch (what Compare compares it with;
  // null when the project has none), whether the branch is archived, why the view is read-only (for people), the
  // branch's stored state and the stored heads of the two branches, which History and Compare are keyed by. 404
  // `branch_not_found` for a session whose branch no longer exists.
  getTeamSessionRepository: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository",
    params: teamSessionParamsSchema,
    responses: {
      [Status.OK]: z.object({
        branchName: z.string(),
        primaryBranch: z.string().nullable(),
        archived: z.boolean(),
        readOnlyReason: z.string(),
        state: branchStateSchema,
        heads: z.array(z.object({ branchName: z.string(), head: z.string().nullable(), remoteHead: z.string().nullable() })),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // The branch's synced changes against its head (Working tree), as getProjectBranchRepositoryState answers them.
  getTeamSessionRepositoryState: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository-state",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: projectBranchRepositoryStateSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionRepositoryDiff: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository-diff",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: projectBranchRepositoryDiffSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionRepositoryFileDiff: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository-file-diff",
    params: teamSessionParamsSchema,
    query: z.object({
      path: z.string().min(1).max(4_096),
      expectedBranchId: z.string().min(1).max(128),
      expectedMirrorHead: gitObjectIdSchema,
      expectedWorkspaceHead: gitObjectIdSchema,
      expectedTreeHash: gitObjectIdSchema,
    }),
    responses: { [Status.OK]: projectBranchRepositoryFileDiffSchema },
    errorResponses: teamErrorResponses,
  },
  // The newest commits to list: 100 unless given.
  getTeamSessionRepositoryHistory: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository-history",
    params: teamSessionParamsSchema,
    query: z.object({ limit: z.coerce.number().int().min(1).max(1000).optional() }),
    responses: { [Status.OK]: projectBranchRepositoryHistorySchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionRepositoryCommit: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository-commits/:commitHash",
    params: teamSessionParamsSchema.extend({ commitHash: gitObjectIdSchema }),
    responses: { [Status.OK]: projectBranchRepositoryCommitDetailSchema },
    errorResponses: teamErrorResponses,
  },
  // The branch compared with the project's primary branch; 400 `no_compare_base` on the primary branch itself.
  getTeamSessionRepositoryCompare: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository-compare",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: projectBranchRepositoryCompareSchema },
    errorResponses: teamErrorResponses,
  },
  getTeamSessionRepositoryRevisionFileDiff: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/repository-revision-file-diff",
    params: teamSessionParamsSchema,
    query: z.object({
      from: gitObjectIdSchema.optional(),
      to: gitObjectIdSchema,
      path: z.string().min(1).max(4_096),
      previousPath: z.string().min(1).max(4_096).optional(),
    }),
    responses: { [Status.OK]: projectBranchRepositoryRevisionFileDiffSchema },
    errorResponses: teamErrorResponses,
  },
  // A session as the caller reads it through their teams, for r5dctl
  // another member's: `team` is the team of the nearest share, whose routes
  // read it and whose page `path` opens, and `teams` every team of the
  // caller's they read it through, nearest first, each with whether the team
  // reads it or its owner shares it there with the caller (`wholeTeam`). A
  // team API key reads through its own team. A session none of them reads is
  // 404 `conversation_not_found`.
  findTeamSession: {
    type: "standard", method: "GET", path: "/team-sessions/:sessionId",
    params: z.object({ sessionId: z.string().min(1) }),
    responses: { [Status.OK]: z.object({ session: projectTeamSessionSchema }) },
    errorResponses: teamErrorResponses,
  },
  // Teammates' shared sessions in one of the caller's projects:
  // what the caller reads through any of their teams in other
  // members' projects for the same repository (the project's identifying
  // remote; empty for a project without one), for its sidebar to list under
  // their branches. `related` are the readable sessions elsewhere that the
  // list nests (their subagents that work in another repository) or names
  // (the parents elsewhere of their subagents); `unreadableSubagents` counts
  // what no team of the caller's reads. `teams` are the caller's
  // teams with their role, and `teamArchives` the repository's branches
  // archived for one of them; `branchChoices` the caller's own choices
  // about the repository's teammate branches (Archive branch for me, Unarchive
  // for me). Each session says where it is for the caller (`place`).
  // `repositoryKey` is the project's key in team paths (its identifying
  // remote, or ~<owner>/<project>). The change feed's `teamSessions` and
  // `readerChoices` families follow it.
  // Each session comes with its activity (`activeAt`: the latest of its
  // creation, its latest run's start or end and its latest prompt), which
  // orders it beside the caller's own.
  getProjectTeamSessions: {
    type: "standard", method: "GET", path: "/projects/:id/team-sessions",
    params: z.object({ id: z.string() }),
    responses: {
      [Status.OK]: z.object({
        sessions: z.array(readerTeamSessionSchema.extend({ activeAt: z.string() })), related: z.array(readerTeamSessionSchema.extend({ activeAt: z.string() })),
        unreadableSubagents: teamUnreadableSubagentsSchema,
        repositoryKey: z.string(),
        teams: z.array(readingTeamSchema.extend({ role: teamRoleSchema })),
        teamArchives: z.array(teamBranchArchiveSchema.extend({ team: readingTeamSchema, branchName: z.string() })),
        branchChoices: z.array(z.object({ branchName: z.string(), choice: z.enum(["archived", "kept"]), at: z.string() })),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // Mentioning a session: the composer's @ offers the
  // sessions the caller reads, their own and those teammates share with
  // them, whose name holds every word of `q` (or whose ID starts with it),
  // most recently active first, without `exclude` (the session the message is
  // written in). Without `q`, the most recently active ones. `team`: only those
  // on this team's own workers, for a message in one of them, whose agent
  // reads no other.
  searchSessionMentions: {
    type: "standard", method: "GET", path: "/session-mentions",
    query: z.object({
      q: z.string().max(200).optional(),
      exclude: z.string().min(1).max(200).optional(),
      limit: z.coerce.number().int().min(1).max(20).optional(),
      team: z.string().min(1).max(200).optional(),
    }),
    responses: { [Status.OK]: z.object({ sessions: z.array(sessionMentionSchema) }) },
    errorResponses: teamErrorResponses,
  },
  // What chips show of the sessions their links and IDs name, by
  // ID (comma-separated, at most 50): those the caller reads now, in the order
  // asked, each once. An ID may be a short ID, the first eight hex digits of a
  // session's ID as agents shorten it (`d5b47412`): it names the one session
  // the caller reads whose ID starts with it, and nothing when there is none
  // or more than one; `shortIds` maps each short ID that names one to its ID.
  // Any other is left out, so a chip shows a session's owner and name only to
  // someone who reads it.
  resolveSessionMentions: {
    type: "standard", method: "GET", path: "/session-mentions/resolve",
    query: z.object({ ids: z.string().min(1).max(6500) }),
    responses: { [Status.OK]: z.object({ sessions: z.array(sessionMentionSchema), shortIds: z.record(z.string(), z.string()) }) },
    errorResponses: teamErrorResponses,
  },
  // The shares of the caller's session, or of their project and one of its branches.
  listShares: {
    type: "standard", method: "GET", path: "/shares",
    query: z.object({ sessionId: z.string().optional(), projectId: z.string().optional(), branchName: z.string().optional() }),
    responses: {
      [Status.OK]: z.object({
        // repositoryKey names the project in team paths (`/t/<team>/<repositoryKey>/tree/<branch>`). Null for an account
        // workspace conversation, which has no project (and no branch): it is shared by session alone.
        project: z.object({ id: z.string(), slug: z.string(), repositoryKey: z.string() }).nullable(),
        branch: z.object({ id: z.string(), name: z.string() }).nullable(),
        // Those with whole teams.
        shares: z.array(shareCoverageSchema),
        // A session's: the members of the caller's teams it is shared with instead, nearest share first. None for a
        // branch or project.
        members: z.array(sharedMemberSchema),
        // A session's: who of its readers may prompt it now (they also stop its agent and answer its questions). None for
        // a branch or project.
        prompters: z.array(prompterSchema),
        // The branch's page on each team the shares name, for a pull request
        // description to link; none without a branch.
        branchPages: z.array(z.object({ team: z.object({ id: z.string(), slug: z.string(), name: z.string() }), url: z.string() })),
        // A session's: the archives of the teams that read it that cover it (its conversation's, or its branch's),
        // which its sharing popover says ("Archived for Acme by Sam Lee, Nov 24"). None for a branch or project.
        teamArchives: z.array(teamArchiveRefSchema),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // Every share of the caller's sessions, branches and projects: the sidebar
  // marks what they make readable. An account workspace conversation's
  // share has no project (`projectId` null).
  listOwnShares: {
    type: "standard", method: "GET", path: "/shares/own",
    responses: {
      [Status.OK]: z.object({
        shares: z.array(z.object({
          id: z.string(), kind: shareScopeSchema, team: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
          projectId: z.string().nullable(), branchName: z.string().nullable(), sessionId: z.string().nullable(),
        })),
        // The caller's sessions shared with specific members of a team, and with whom.
        members: z.array(z.object({
          id: z.string(), team: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
          projectId: z.string().nullable(), sessionId: z.string(), member: teamPersonSchema,
        })),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // Shares a session (with its subagents), every session of a branch or every
  // session of a project, read-only, with a team the caller is a member of. An
  // account workspace conversation is shared by session alone. An agent's share
  // of its own session that its owner would have to approve adds nothing where
  // the team reads the session already: the answer is the share it is read
  // through (`created: false`), which may be its branch's or its project's.
  // The caller's teams that share only so many sessions at a time, and no whole branch or project, until they get the
  // Team plan: what each shares now and who can get the plan. A team that isn't listed shares without a limit; none is
  // listed where the installation sells no plans. `sessionId`: the session about to be shared, without it a new one.
  getTeamShareLimits: {
    type: "standard", method: "GET", path: "/shares/limits",
    query: z.object({ sessionId: z.string().min(1).optional() }),
    responses: { [Status.OK]: z.object({ teams: z.array(teamShareLimitSchema) }) },
    errorResponses: teamErrorResponses,
  },
  createShare: {
    type: "standard", method: "POST", path: "/shares",
    body: z.discriminatedUnion("scope", [
      z.object({ scope: z.literal("session"), team: z.string().min(1).max(100), sessionId: z.string().min(1) }),
      z.object({ scope: z.literal("branch"), team: z.string().min(1).max(100), projectId: z.string().min(1), branchName: z.string().min(1).max(BRANCH_NAME_MAX_BYTES) }),
      z.object({ scope: z.literal("project"), team: z.string().min(1).max(100), projectId: z.string().min(1) }),
    ]),
    responses: {
      [Status.Created]: z.object({ id: z.string(), kind: shareScopeSchema, team: z.object({ id: z.string(), slug: z.string(), name: z.string() }), created: z.boolean() }),
      [Status.OK]: z.object({ id: z.string(), kind: shareScopeSchema, team: z.object({ id: z.string(), slug: z.string(), name: z.string() }), created: z.boolean() }),
    },
    errorResponses: shareErrorResponses,
  },
  // The people the caller can share a session with: each of their teams with its other members, by name.
  listTeammates: {
    type: "standard", method: "GET", path: "/teammates",
    responses: { [Status.OK]: z.object({ teams: z.array(readingTeamSchema.extend({ members: z.array(teamPersonSchema) })) }) },
    errorResponses: teamErrorResponses,
  },
  // Shares a session (with its subagents), read-only, with specific members of the caller's teams instead of a whole
  // team: `members` names each by the team and their handle or account ID (404 `member_not_found` for anyone else, and
  // then nothing is shared). Each reads it through that team; the rest of the team doesn't. 201 when a share is new; one
  // that exists answers `created: false` and emails nobody, and so does the share through which a member reads an agent's
  // own session already, where its owner would have to approve another one. `email`: tell those it is newly shared with by email, as
  // the sending limits allow and unless they turned these emails off.
  shareSessionWithMembers: {
    type: "standard", method: "POST", path: "/sessions/:sessionId/members",
    params: z.object({ sessionId: z.string().min(1) }),
    body: z.object({
      members: z.array(z.object({ team: z.string().min(1).max(100), member: z.string().min(1).max(200) }).strict()).min(1).max(MEMBER_SHARES_MAX),
      email: z.boolean(),
    }).strict(),
    responses: {
      [Status.Created]: z.object({ shares: z.array(sharedMemberSchema.extend({ created: z.boolean() })) }),
      [Status.OK]: z.object({ shares: z.array(sharedMemberSchema.extend({ created: z.boolean() })) }),
    },
    errorResponses: shareErrorResponses,
  },
  // Its owner revokes a share, with a team or with a member; a team admin removes a team's from it.
  revokeShare: {
    type: "standard", method: "DELETE", path: "/shares/:shareId",
    params: z.object({ shareId: z.string() }),
    responses: { [Status.OK]: z.object({ revoked: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // A conversation published to the web, for its owner: its own publication, the one of a
  // session above it that publishes it too (`inherited`), and its link. Publishing it (201 when new; never with an
  // agent's credential, 403 `agent_publish_forbidden`) lets anyone with the link read it, with its subagents, without
  // signing in, and the branch's code and Git where `code` says so (off without it; for one published already it changes
  // that, or leaves it as it is without `code`); unpublishing ends its own.
  getSessionPublication: {
    type: "standard", method: "GET", path: "/sessions/:sessionId/publication",
    params: z.object({ sessionId: z.string().min(1) }),
    responses: { [Status.OK]: sessionPublicationSchema },
    errorResponses: teamErrorResponses,
  },
  publishSession: {
    type: "standard", method: "POST", path: "/sessions/:sessionId/publication",
    params: z.object({ sessionId: z.string().min(1) }),
    body: z.object({ code: z.boolean().optional() }).strict().optional(),
    responses: { [Status.Created]: sessionPublicationSchema, [Status.OK]: sessionPublicationSchema },
    errorResponses: teamErrorResponses,
  },
  unpublishSession: {
    type: "standard", method: "DELETE", path: "/sessions/:sessionId/publication",
    params: z.object({ sessionId: z.string().min(1) }),
    responses: { [Status.OK]: sessionPublicationSchema.extend({ unpublished: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // Prompt access to a conversation, for its owner: who may prompt it (a team that
  // reads it, or one member of such a team), on which model and worker, until when; the readers' requests for it; and
  // whom it can be given to. Granting it (201 when new) is the owner's, in the app: never an agent's credential (403
  // `agent_prompt_access_forbidden`). A grant given again to the same team or member replaces its model, worker and
  // duration.
  getSessionPromptAccess: {
    type: "standard", method: "GET", path: "/sessions/:sessionId/prompt-access",
    params: z.object({ sessionId: z.string().min(1) }),
    responses: { [Status.OK]: sessionPromptAccessSchema },
    errorResponses: teamErrorResponses,
  },
  grantSessionPromptAccess: {
    type: "standard", method: "POST", path: "/sessions/:sessionId/prompt-access",
    params: z.object({ sessionId: z.string().min(1) }),
    body: z.object({
      grantee: z.union([z.object({ team: z.string().min(1).max(100) }).strict(), z.object({ userId: z.string().min(1).max(200) }).strict()]),
      selection: modelSelectionSchema,
      workerLabel: z.string().min(1).max(200),
      duration: z.enum(PROMPT_ACCESS_DURATIONS),
    }),
    responses: {
      [Status.Created]: sessionPromptAccessSchema.extend({ grantId: z.string(), created: z.boolean() }),
      [Status.OK]: sessionPromptAccessSchema.extend({ grantId: z.string(), created: z.boolean() }),
    },
    errorResponses: teamErrorResponses,
  },
  revokeSessionPromptAccess: {
    type: "standard", method: "DELETE", path: "/sessions/:sessionId/prompt-access/:grantId",
    params: z.object({ sessionId: z.string().min(1), grantId: z.string().min(1) }),
    responses: { [Status.OK]: sessionPromptAccessSchema.extend({ revoked: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  declineSessionPromptRequest: {
    type: "standard", method: "DELETE", path: "/sessions/:sessionId/prompt-requests/:requestId",
    params: z.object({ sessionId: z.string().min(1), requestId: z.string().min(1) }),
    responses: { [Status.OK]: sessionPromptAccessSchema.extend({ declined: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // Requests that wait for the account's owner: what an agent, an API key, the command-line tool or the desktop app asked
  // that gives lasting access (shared/approvals.ts). The waiting ones, with the removal of lost passkeys that the owner
  // can still stop, which the same line on every page shows; one with what its page shows; what confirms it's
  // the owner (a code sent to their email, their passkey's question, or a ticket for the phone app's sheet, which asks the
  // passkey there); and the decision, which only a person makes, never an agent's credential. Approving takes the answer,
  // or a sign-in made after the request where the installation asks for that, and gives the page its proof
  // (shared/confirmation.ts).
  listApprovals: {
    type: "standard", method: "GET", path: "/approvals",
    responses: { [Status.OK]: z.object({ approvals: z.array(approvalSummarySchema), passkeyReset: passkeyResetSchema.nullable() }) },
    errorResponses: approvalErrorResponses,
  },
  getApproval: {
    type: "standard", method: "GET", path: "/approvals/:approvalId",
    params: approvalParamsSchema,
    responses: { [Status.OK]: approvalViewSchema },
    errorResponses: approvalErrorResponses,
  },
  sendApprovalCode: {
    type: "standard", method: "POST", path: "/approvals/:approvalId/code",
    params: approvalParamsSchema,
    // `uncertain`: the mail service didn't say whether it took the email.
    responses: { [Status.OK]: z.object({ email: z.string(), expiresAt: z.string(), uncertain: z.boolean() }) },
    errorResponses: approvalErrorResponses,
  },
  askApprovalPasskey: {
    type: "standard", method: "POST", path: "/approvals/:approvalId/passkey",
    params: approvalParamsSchema,
    responses: { [Status.OK]: passkeyQuestionSchema },
    errorResponses: approvalErrorResponses,
  },
  openApprovalSheet: {
    type: "standard", method: "POST", path: "/approvals/:approvalId/sheet",
    params: approvalParamsSchema,
    responses: { [Status.OK]: z.object({ ticket: z.string() }) },
    errorResponses: approvalErrorResponses,
  },
  approveApproval: {
    type: "standard", method: "POST", path: "/approvals/:approvalId/approve",
    params: approvalParamsSchema,
    body: z.union([confirmationAnswerSchema, z.object({}).strict()]),
    responses: { [Status.OK]: approvedViewSchema },
    errorResponses: approvalErrorResponses,
  },
  denyApproval: {
    type: "standard", method: "POST", path: "/approvals/:approvalId/deny",
    params: approvalParamsSchema,
    responses: { [Status.OK]: approvalViewSchema },
    errorResponses: approvalErrorResponses,
  },
  // "Confirm it's you" on a page (shared/confirmation.ts), in a browser only: a code for what a refusal asked, sent to the
  // account's email, the question for its passkey, or a ticket for the phone app's sheet; and the answer, for which the
  // page gets its proof.
  sendConfirmationCode: {
    type: "standard", method: "POST", path: "/confirmation/code",
    body: z.object({ ask: z.string().min(1).max(4_096) }).strict(),
    responses: { [Status.OK]: z.object({ email: z.string(), expiresAt: z.string(), uncertain: z.boolean() }) },
    errorResponses: approvalErrorResponses,
  },
  askConfirmationPasskey: {
    type: "standard", method: "POST", path: "/confirmation/passkey",
    responses: { [Status.OK]: passkeyQuestionSchema },
    errorResponses: approvalErrorResponses,
  },
  openConfirmationSheet: {
    type: "standard", method: "POST", path: "/confirmation/sheet",
    body: z.object({ ask: z.string().min(1).max(4_096) }).strict(),
    responses: { [Status.OK]: z.object({ ticket: z.string() }) },
    errorResponses: approvalErrorResponses,
  },
  confirmIdentity: {
    type: "standard", method: "POST", path: "/confirmation",
    body: confirmationAnswerSchema,
    responses: { [Status.OK]: confirmationProofSchema },
    errorResponses: approvalErrorResponses,
  },
  // The account's passkeys, with the removal of lost ones that waits (`reset`) and where its code goes (`email`, null
  // where none can be sent). Adding and removing one is a browser's, and confirmed first.
  getPasskeys: {
    type: "standard", method: "GET", path: "/passkeys",
    responses: { [Status.OK]: z.object({ passkeys: z.array(passkeySchema), reset: passkeyResetSchema.nullable(), email: z.string().nullable() }) },
    errorResponses: approvalErrorResponses,
  },
  askNewPasskey: {
    type: "standard", method: "POST", path: "/passkeys/question",
    responses: { [Status.OK]: passkeyQuestionSchema },
    errorResponses: approvalErrorResponses,
  },
  addPasskey: {
    type: "standard", method: "POST", path: "/passkeys",
    body: z.object({ answer: passkeyAnswerSchema }).strict(),
    responses: { [Status.Created]: passkeySchema },
    errorResponses: approvalErrorResponses,
  },
  removePasskey: {
    type: "standard", method: "DELETE", path: "/passkeys/:passkeyId",
    params: z.object({ passkeyId: z.string().min(1).max(100) }),
    responses: { [Status.OK]: z.object({ removed: z.boolean() }) },
    errorResponses: approvalErrorResponses,
  },
  // Lost passkeys: an emailed code has all of them removed a day later, and the person can keep them until then.
  sendPasskeyResetCode: {
    type: "standard", method: "POST", path: "/passkeys/reset/code",
    responses: { [Status.OK]: z.object({ email: z.string(), expiresAt: z.string(), uncertain: z.boolean() }) },
    errorResponses: approvalErrorResponses,
  },
  requestPasskeyReset: {
    type: "standard", method: "POST", path: "/passkeys/reset",
    body: z.object({ code: z.string().max(20) }).strict(),
    responses: { [Status.Created]: passkeyResetSchema },
    errorResponses: approvalErrorResponses,
  },
  // `kept`: whether the account still has its passkeys; false once their day was over.
  keepPasskeys: {
    type: "standard", method: "DELETE", path: "/passkeys/reset",
    responses: { [Status.OK]: z.object({ kept: z.boolean() }) },
    errorResponses: approvalErrorResponses,
  },
  // The asker's own look at its request, for a command that waits until it is decided.
  r5dctlApproval: {
    type: "standard", method: "GET", path: "/otti/approvals/:approvalId",
    params: approvalParamsSchema,
    responses: { [Status.OK]: approvalReferenceSchema.extend({ what: z.string() }) },
    errorResponses: approvalErrorResponses,
  },
  // A member's prompt access to a teammate's conversation they read through `team`:
  // members only, never a team API key or an agent's credential. Their grant, else their request; asking for it (201
  // when new, a new note replaces the old one) and withdrawing the request. With a grant they send messages, stop the
  // agent and answer its questions on `/teams/:team/sessions/:sessionId/messages` and `/stop`.
  getTeamSessionPromptAccess: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/prompt-access",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: readerPromptAccessSchema },
    errorResponses: teamErrorResponses,
  },
  // The skills a member with a grant can name in the conversation, as their composer's `/` lists them: its owner's
  // account's and its project branch's, each with the path a message names it by (shared/skill-references.ts). 403
  // without a grant.
  getTeamSessionSkills: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/skills",
    params: teamSessionParamsSchema,
    responses: {
      [Status.OK]: z.object({
        skills: z.array(z.object({ scope: z.enum(["account", "project"]), name: z.string(), description: z.string(), path: z.string() })),
        projectUnreadable: z.boolean(),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // Which of the names an environment request asks for (`names`, comma-separated) have a value already, which one that a
  // member with a grant gives takes the place of: in the conversation's project, or its owner's account without one. Who
  // entered it, unless its owner did, and never a value. 403 without a grant.
  getTeamSessionEnvironment: {
    type: "standard", method: "GET", path: "/teams/:team/sessions/:sessionId/environment",
    params: teamSessionParamsSchema,
    query: z.object({ names: z.string().max(8_000) }),
    responses: {
      [Status.OK]: z.object({ saved: z.array(z.object({ name: z.string(), ...environmentEnteredFields })) }),
    },
    errorResponses: teamErrorResponses,
  },
  requestTeamSessionPromptAccess: {
    type: "standard", method: "POST", path: "/teams/:team/sessions/:sessionId/prompt-access/request",
    params: teamSessionParamsSchema,
    body: z.object({ note: z.string().max(PROMPT_REQUEST_NOTE_MAX).optional() }),
    responses: { [Status.Created]: readerPromptAccessSchema, [Status.OK]: readerPromptAccessSchema },
    errorResponses: teamErrorResponses,
  },
  cancelTeamSessionPromptRequest: {
    type: "standard", method: "DELETE", path: "/teams/:team/sessions/:sessionId/prompt-access/request",
    params: teamSessionParamsSchema,
    responses: { [Status.OK]: readerPromptAccessSchema.extend({ cancelled: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // A published conversation, for anyone, signed in or not: answered before any credential
  // is looked at, the same 404 `conversation_not_found` for one that isn't published. A window or the whole of it, like
  // getTeamChatSession; also /history, /items/:itemId, /calls/:toolCallId, /search, /images, /media/:sha256, /file and
  // /events (SSE).
  getPublicChatSession: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId",
    params: publicSessionParamsSchema,
    query: chatWindowQuerySchema,
    responses: { [Status.OK]: chatSessionSchema },
    errorResponses: teamErrorResponses,
  },
  // Its page's head, as a team's getTeamSessionInfo has it: the session, the publication that publishes it (its own or
  // one above it) with whether anyone reads its branch's code and Git (`code`), its parent and direct subagents a
  // publication covers, how many others there are, and its branch's review.
  getPublicSessionInfo: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/info",
    params: publicSessionParamsSchema,
    responses: {
      [Status.OK]: z.object({
        session: publicSessionSchema,
        publication: z.object({ sessionId: z.string(), sessionName: z.string().nullable(), depth: z.number().int().nonnegative(), publishedAt: z.string(), code: z.boolean() }),
        parent: publicSessionSchema.nullable(),
        subagents: z.array(publicSessionSchema),
        unreadableSubagents: z.number().int().nonnegative(),
        review: branchReviewSchema.nullable(),
        /** The address a reader writes to about the page; null where the installation names none. */
        reportTo: z.string().nullable(),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionStatus: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/status",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: r5dctlSessionRunResponseSchema },
    errorResponses: teamErrorResponses,
  },
  // A model it names, as its owner's catalog names it (as getTeamSessionModel): never a connection's name or settings.
  getPublicSessionModel: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/model",
    params: publicSessionParamsSchema,
    query: z.object({ id: modelIdSchema }),
    responses: {
      [Status.OK]: z.object({
        model: z.object({ modelId: z.string(), displayName: z.string().optional(), efforts: z.array(modelEffortSchema), maker: modelMakerSchema.nullable() }).nullable(),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // Its recorded files anyone may open (the conversation's own, as listTeamSessionFiles lists a team's), and the plan
  // it shows when that is one of its own files. Their bytes are read at `…/file?id=` (or `?path=&node=`).
  listPublicSessionFiles: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/files",
    params: publicSessionParamsSchema,
    query: conversationFilesQuerySchema,
    responses: { [Status.OK]: conversationFilesPageSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionPlan: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/plan",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: sessionPlanSchema },
    errorResponses: teamErrorResponses,
  },
  // otti's reads of a published conversation, in its format (as the team's): the transcript (`conversation <id>`,
  // with `--raw` and `--tools`, as a team member reads it, and for `--system` a line in the system prompt's place: its
  // owner's instructions stay out), `--last`, `overview`, `inspect-node`, `inspect-work` (a shell run's outcome from the
  // conversation only) and `sessions children`.
  getPublicSessionConversation: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/conversation",
    params: publicSessionParamsSchema,
    query: r5dctlConversationQuerySchema,
    responses: { [Status.OK]: r5dctlConversationResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionOverview: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/conversation/overview",
    params: publicSessionParamsSchema,
    query: z.object({ view: z.enum(["standard", "skeleton"]).optional(), tail: z.coerce.number().int().min(1).max(200).optional() }),
    responses: { [Status.OK]: r5dctlConversationOverviewResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionLastMessage: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/conversation/last",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: r5dctlConversationLastMessageResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionNode: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/conversation/nodes/:nodeId",
    params: publicSessionParamsSchema.extend({ nodeId: z.string().min(1) }),
    responses: { [Status.OK]: r5dctlConversationNodeResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionWork: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/conversation/work/:workId",
    params: publicSessionParamsSchema.extend({ workId: z.string().min(1) }),
    query: z.object({
      detail: r5dctlConversationWorkDetailSchema.optional(),
      calls: r5dctlConversationWorkCallsSchema.optional(),
      polls: r5dctlConversationWorkPollsSchema.optional(),
    }),
    responses: { [Status.OK]: r5dctlConversationWorkResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionChildren: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/children",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: z.array(r5dctlSessionListEntrySchema) },
    errorResponses: teamErrorResponses,
  },
  // What a teammate's sidebar and menus read of a shared session (getTeamSessionUsage, the process runs, the context
  // and the branch's Git), for anyone reading a published conversation: the same handlers answer them as for a team
  // member, without the owner's computers (no `workers`, and commands without theirs).
  getPublicSessionUsage: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/usage",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: sessionUsageResponseSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionProcessRuns: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/process-runs",
    params: publicSessionParamsSchema,
    query: z.object({ state: z.enum(["running", "ended"]), limit: z.coerce.number().int().min(1).max(50).optional() }),
    responses: { [Status.OK]: z.object({ processes: z.array(publicProcessRunSchema), complete: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionProcessRun: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/process-runs/:runId",
    params: publicSessionParamsSchema.extend({ runId: z.string().min(1).max(512) }),
    responses: { [Status.OK]: publicProcessRunSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionProcessRunOutput: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/process-runs/:runId/output",
    params: publicSessionParamsSchema.extend({ runId: z.string().min(1).max(512) }),
    query: z.object({
      cursor: z.string().max(512).optional(),
      from: z.enum(["beginning"]).optional(),
      maxBytes: z.coerce.number().int().min(1).max(64_000).optional(),
    }),
    responses: { [Status.OK]: processRunOutputSchema },
    errorResponses: teamErrorResponses,
  },
  // What a model request was made of, as the team's reads have it, but its system prompt as one part, whose read only
  // says that it isn't shown, and without the owner's MCP servers.
  getPublicSessionContext: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/context",
    params: publicSessionParamsSchema,
    query: contextTargetQuerySchema,
    responses: { [Status.OK]: contextViewSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionContextPart: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/context/parts/:partId",
    params: publicSessionParamsSchema.extend({ partId: z.string().min(1) }),
    query: contextTargetQuerySchema,
    responses: { [Status.OK]: contextPartSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepository: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository",
    params: publicSessionParamsSchema,
    responses: {
      [Status.OK]: z.object({
        branchName: z.string(),
        primaryBranch: z.string().nullable(),
        archived: z.boolean(),
        readOnlyReason: z.string(),
        state: branchStateSchema,
        heads: z.array(z.object({ branchName: z.string(), head: z.string().nullable(), remoteHead: z.string().nullable() })),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepositoryState: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository-state",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: projectBranchRepositoryStateSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepositoryDiff: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository-diff",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: projectBranchRepositoryDiffSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepositoryFileDiff: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository-file-diff",
    params: publicSessionParamsSchema,
    query: z.object({
      path: z.string().min(1).max(4_096),
      expectedBranchId: z.string().min(1).max(128),
      expectedMirrorHead: gitObjectIdSchema,
      expectedWorkspaceHead: gitObjectIdSchema,
      expectedTreeHash: gitObjectIdSchema,
    }),
    responses: { [Status.OK]: projectBranchRepositoryFileDiffSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepositoryHistory: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository-history",
    params: publicSessionParamsSchema,
    query: z.object({ limit: z.coerce.number().int().min(1).max(1000).optional() }),
    responses: { [Status.OK]: projectBranchRepositoryHistorySchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepositoryCommit: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository-commits/:commitHash",
    params: publicSessionParamsSchema.extend({ commitHash: gitObjectIdSchema }),
    responses: { [Status.OK]: projectBranchRepositoryCommitDetailSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepositoryCompare: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository-compare",
    params: publicSessionParamsSchema,
    responses: { [Status.OK]: projectBranchRepositoryCompareSchema },
    errorResponses: teamErrorResponses,
  },
  getPublicSessionRepositoryRevisionFileDiff: {
    type: "standard", method: "GET", path: "/public/sessions/:sessionId/repository-revision-file-diff",
    params: publicSessionParamsSchema,
    query: z.object({
      from: gitObjectIdSchema.optional(),
      to: gitObjectIdSchema,
      path: z.string().min(1).max(4_096),
      previousPath: z.string().min(1).max(4_096).optional(),
    }),
    responses: { [Status.OK]: projectBranchRepositoryRevisionFileDiffSchema },
    errorResponses: teamErrorResponses,
  },
  // Team API keys: read-only credentials of the team for tracker
  // integrations. Admins list, create and revoke them; the token is in the
  // creation's answer only.
  listTeamApiKeys: {
    type: "standard", method: "GET", path: "/teams/:team/api-keys",
    params: teamParamsSchema,
    responses: { [Status.OK]: z.object({ keys: z.array(teamApiKeySchema) }) },
    errorResponses: teamErrorResponses,
  },
  createTeamApiKey: {
    type: "standard", method: "POST", path: "/teams/:team/api-keys",
    params: teamParamsSchema,
    body: z.object({ name: z.string().trim().min(1).max(TEAM_API_KEY_NAME_MAX_LENGTH) }),
    responses: { [Status.Created]: z.object({ key: teamApiKeySchema, token: z.string() }) },
    errorResponses: teamErrorResponses,
  },
  revokeTeamApiKey: {
    type: "standard", method: "DELETE", path: "/teams/:team/api-keys/:keyId",
    params: teamParamsSchema.extend({ keyId: z.string() }),
    responses: { [Status.OK]: z.object({ revoked: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // Webhooks: the team's events, POSTed to a URL and signed with a
  // secret. Admins manage them and read the delivery log. A secret r5d
  // generates is in the creation's (or rotation's) answer only.
  listTeamWebhooks: {
    type: "standard", method: "GET", path: "/teams/:team/webhooks",
    params: teamParamsSchema,
    responses: { [Status.OK]: z.object({ webhooks: z.array(teamWebhookSchema) }) },
    errorResponses: teamErrorResponses,
  },
  createTeamWebhook: {
    type: "standard", method: "POST", path: "/teams/:team/webhooks",
    params: teamParamsSchema,
    body: z.object({ url: z.string().trim().min(1).max(2048), secret: z.string().min(TEAM_WEBHOOK_SECRET_MIN_LENGTH).max(TEAM_WEBHOOK_SECRET_MAX_LENGTH).optional() }),
    responses: { [Status.Created]: z.object({ webhook: teamWebhookSchema, secret: z.string().nullable() }) },
    errorResponses: teamErrorResponses,
  },
  updateTeamWebhook: {
    type: "standard", method: "PATCH", path: "/teams/:team/webhooks/:webhookId",
    params: teamWebhookParamsSchema,
    // `secret: "generate"` rotates to a secret r5d generates.
    body: z.object({
      url: z.string().trim().min(1).max(2048).optional(),
      active: z.boolean().optional(),
      secret: z.string().min(TEAM_WEBHOOK_SECRET_MIN_LENGTH).max(TEAM_WEBHOOK_SECRET_MAX_LENGTH).or(z.literal("generate")).optional(),
    }),
    responses: { [Status.OK]: z.object({ webhook: teamWebhookSchema, secret: z.string().nullable() }) },
    errorResponses: teamErrorResponses,
  },
  deleteTeamWebhook: {
    type: "standard", method: "DELETE", path: "/teams/:team/webhooks/:webhookId",
    params: teamWebhookParamsSchema,
    responses: { [Status.OK]: z.object({ deleted: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  listTeamWebhookDeliveries: {
    type: "standard", method: "GET", path: "/teams/:team/webhooks/:webhookId/deliveries",
    params: teamWebhookParamsSchema,
    query: z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
    responses: { [Status.OK]: z.object({ deliveries: z.array(teamWebhookDeliverySchema) }) },
    errorResponses: teamErrorResponses,
  },
  // Sends a failed or pending delivery again now, with a fresh set of attempts.
  redeliverTeamWebhookDelivery: {
    type: "standard", method: "POST", path: "/teams/:team/webhooks/:webhookId/deliveries/:deliveryId/redeliver",
    params: teamWebhookParamsSchema.extend({ deliveryId: z.string() }),
    responses: { [Status.OK]: z.object({ delivery: teamWebhookDeliverySchema }) },
    errorResponses: teamErrorResponses,
  },
  // POSTs a signed `ping` to the webhook now and answers what it returned. Not an event; not retried.
  testTeamWebhook: {
    type: "standard", method: "POST", path: "/teams/:team/webhooks/:webhookId/test",
    params: teamWebhookParamsSchema,
    responses: { [Status.OK]: z.object({ delivered: z.boolean(), responseStatus: z.number().int().nullable(), error: z.string().nullable(), durationMs: z.number().int().nonnegative() }) },
    errorResponses: teamErrorResponses,
  },
  // The integration read API: what is shared with a team, for its
  // members and its API keys. `cursor` is the team's newest event: list, then
  // follow the feed after it.
  getTeamIntegration: {
    type: "standard", method: "GET", path: "/v1/teams/:team",
    params: teamParamsSchema,
    responses: { [Status.OK]: z.object({ team: teamRefSchema, access: z.enum(["member", "api_key"]), cursor: z.string(), links: z.object({ team: z.string() }) }) },
    errorResponses: teamErrorResponses,
  },
  listTeamIntegrationSessions: {
    type: "standard", method: "GET", path: "/v1/teams/:team/sessions",
    params: teamParamsSchema,
    query: teamIntegrationFiltersSchema,
    responses: { [Status.OK]: z.object({ team: teamRefSchema, cursor: z.string(), sessions: z.array(teamIntegrationSessionSchema) }) },
    errorResponses: teamErrorResponses,
  },
  getTeamIntegrationSession: {
    type: "standard", method: "GET", path: "/v1/teams/:team/sessions/:sessionId",
    params: teamSessionParamsSchema,
    responses: {
      [Status.OK]: z.object({
        team: teamRefSchema, session: teamIntegrationSessionSchema, subagents: z.array(teamIntegrationSessionSchema), reviewRequest: teamIntegrationReviewSchema.nullable(),
      }),
    },
    errorResponses: teamErrorResponses,
  },
  // The conversation overview for summaries; `view: "skeleton"` lists turns and agent work without tool output.
  getTeamIntegrationSessionOverview: {
    type: "standard", method: "GET", path: "/v1/teams/:team/sessions/:sessionId/overview",
    params: teamSessionParamsSchema,
    query: z.object({ view: z.enum(["standard", "skeleton"]).optional(), tail: z.coerce.number().int().min(1).max(200).optional() }),
    responses: { [Status.OK]: r5dctlConversationOverviewResponseSchema },
    errorResponses: teamErrorResponses,
  },
  listTeamIntegrationBranches: {
    type: "standard", method: "GET", path: "/v1/teams/:team/branches",
    params: teamParamsSchema,
    query: teamIntegrationFiltersSchema,
    responses: { [Status.OK]: z.object({ team: teamRefSchema, cursor: z.string(), branches: z.array(teamIntegrationBranchSchema) }) },
    errorResponses: teamErrorResponses,
  },
  // The team's event feed: events after `after` (a cursor; omitted: the
  // oldest kept event), oldest first. Without events it waits up to `wait`
  // seconds (at most 30) for one. Pass `cursor` as the next `after`;
  // `hasMore`: ask again at once. `truncated`: events between `after` and
  // the first one returned are no longer kept.
  listTeamEvents: {
    type: "standard", method: "GET", path: "/v1/teams/:team/events",
    params: teamParamsSchema,
    query: z.object({
      after: z.string().regex(/^\d{1,15}$/).optional(),
      wait: z.coerce.number().int().min(0).max(TEAM_EVENT_MAX_WAIT_SECONDS).optional(),
      limit: z.coerce.number().int().min(1).max(TEAM_EVENT_PAGE_LIMIT).optional(),
    }),
    responses: { [Status.OK]: z.object({ events: z.array(teamEventSchema), cursor: z.string(), hasMore: z.boolean(), truncated: z.boolean() }) },
    errorResponses: teamErrorResponses,
  },
  // User operations
  getUser: {
    type: "standard",
    method: "GET",
    path: "/users/:id",
    params: z.object({ id: z.string() }),
    responses: {
      [Status.OK]: userSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  createUser: {
    type: "standard",
    method: "POST",
    path: "/users",
    body: z.object({
      name: z.string(),
      email: z.string().email(),
      password: z.string().min(8),
      inviteCode: z.string(),
    }),
    responses: {
      [Status.Created]: userSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  login: {
    type: "standard",
    method: "POST",
    path: "/auth/login",
    body: z.object({
      email: z.string().email(),
      password: z.string(),
      rememberMe: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: userSchema,
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  getCurrentUser: {
    type: "standard",
    method: "GET",
    path: "/me",
    responses: {
      [Status.OK]: userSchema.extend({
        isAdmin: z.boolean(),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // Settings → Delete account: what deleting the signed-in account would do (its projects, running
  // conversations, teams and plan) and what must change first.
  getAccountDeletion: {
    type: "standard",
    method: "GET",
    path: "/me/deletion",
    responses: { [Status.OK]: accountDeletionViewSchema },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }) },
  },
  uploadUserAvatar: {
    type: "standard",
    method: "POST",
    path: "/me/avatar",
    body: z.object({
      // Base64 encoded image data (data URL format: data:image/png;base64,...)
      imageData: z.string(),
    }),
    responses: {
      [Status.OK]: z.object({ avatarUrl: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },

  deleteUserAvatar: {
    type: "standard",
    method: "DELETE",
    path: "/me/avatar",
    responses: {
      [Status.OK]: z.object({ avatarUrl: z.string() }), // Returns generated avatar URL,
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },

  // Settings operations
  getAccountWorkspaceSettings: {
    type: "standard",
    method: "GET",
    path: "/settings/workspace",
    responses: { [Status.OK]: accountWorkspaceSettingsSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  getAgentFiles: {
    type: "standard", method: "GET", path: "/agent-files",
    query: z.object({ scope: z.enum(["account", "project", "all"]).optional(), projectId: z.string().optional(), branchName: z.string().optional() }),
    responses: { [Status.OK]: agentFilesSchema }, errorResponses: codedErrorResponses,
  },
  readAgentFile: {
    type: "standard", method: "GET", path: "/agent-files/file", query: readAgentFileQuerySchema,
    responses: { [Status.OK]: z.object({ head: z.string().nullable(), file: agentFileSchema.nullable() }) }, errorResponses: codedErrorResponses,
  },
  writeAgentFiles: {
    type: "standard", method: "POST", path: "/agent-files", body: writeAgentFilesSchema,
    // 409: a file changed since it was loaded (`file_changed`, with its current
    // version), or another refusal with its code.
    responses: { [Status.OK]: agentFileOperationSchema }, errorResponses: { ...codedErrorResponses, 409: z.union([agentFileConflictSchema, codedErrorSchema]) },
  },
  deleteAgentSkill: {
    type: "standard", method: "POST", path: "/agent-files/delete-skill",
    body: z.object({ requestId: z.string().uuid(), scope: agentFileScopeSchema, path: agentFilePathSchema }).strict(),
    responses: { [Status.OK]: agentFileOperationSchema }, errorResponses: codedErrorResponses,
  },
  // An administrator's entry can't be saved, replaced or reused by hand: 409 `admin_managed_entry`.
  saveAccountEnvironmentEntry: {
    type: "standard",
    method: "PUT",
    path: "/settings/workspace/environment",
    body: accountEnvironmentUpdateSchema,
    responses: { [Status.OK]: z.object({ success: z.boolean() }) },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // An administrator's entry is 409 `admin_managed_entry`.
  revokeAccountEnvironmentEntry: {
    type: "standard",
    method: "DELETE",
    path: "/settings/workspace/environment/:id/value",
    params: z.object({ id: z.string() }),
    responses: { [Status.OK]: accountEnvironmentRemovalSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }), [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  deleteAccountEnvironmentEntry: {
    type: "standard",
    method: "DELETE",
    path: "/settings/workspace/environment/:id",
    params: z.object({ id: z.string() }),
    responses: { [Status.OK]: accountEnvironmentRemovalSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }), [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // The saved value of an entry added by hand, for Settings → Secrets to show and copy: the signed-in
  // browser's only (403 `browser_session_required` for an API, worker or agent credential). An administrator's
  // entry is 409 `admin_managed_entry`; an entry without a value is 404 `no_saved_value`.
  revealAccountEnvironmentValue: {
    type: "standard",
    method: "POST",
    path: "/settings/workspace/environment/:id/reveal",
    params: z.object({ id: z.string().min(1) }),
    responses: { [Status.OK]: z.object({ value: z.string() }) },
    errorResponses: {
      [Status.Forbidden]: guardedErrorSchema,
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Account MCP servers. Secrets are write-only.
  listMcpServers: {
    type: "standard",
    method: "GET",
    path: "/mcp/servers",
    responses: { [Status.OK]: mcpServerListSchema },
    errorResponses: { [Status.Forbidden]: mcpServerErrorSchema },
  },
  createMcpServer: {
    type: "standard",
    method: "POST",
    path: "/mcp/servers",
    body: mcpServerCreateSchema,
    responses: { [Status.Created]: mcpServerViewSchema },
    errorResponses: { [Status.BadRequest]: mcpServerErrorSchema, [Status.Forbidden]: mcpServerErrorSchema, [Status.Conflict]: mcpServerErrorSchema },
  },
  updateMcpServer: {
    type: "standard",
    method: "PATCH",
    path: "/mcp/servers/:id",
    params: z.object({ id: z.string() }),
    body: mcpServerUpdateSchema,
    responses: { [Status.OK]: mcpServerViewSchema },
    errorResponses: {
      [Status.BadRequest]: mcpServerErrorSchema,
      [Status.Forbidden]: mcpServerErrorSchema,
      [Status.NotFound]: mcpServerErrorSchema,
      [Status.Conflict]: mcpServerErrorSchema,
    },
  },
  deleteMcpServer: {
    type: "standard",
    method: "DELETE",
    path: "/mcp/servers/:id",
    params: z.object({ id: z.string() }),
    responses: { [Status.OK]: z.object({ success: z.boolean() }) },
    errorResponses: { [Status.Forbidden]: mcpServerErrorSchema, [Status.NotFound]: mcpServerErrorSchema },
  },
  setMcpServerBearerToken: {
    type: "standard",
    method: "PUT",
    path: "/mcp/servers/:id/bearer-token",
    params: z.object({ id: z.string() }),
    body: mcpBearerTokenUpdateSchema,
    responses: { [Status.OK]: mcpServerViewSchema },
    errorResponses: { [Status.BadRequest]: mcpServerErrorSchema, [Status.Forbidden]: mcpServerErrorSchema, [Status.NotFound]: mcpServerErrorSchema },
  },
  /** Discovers the server (probe) and lists its tools; health reports failures. */
  refreshMcpServer: {
    type: "standard",
    method: "POST",
    path: "/mcp/servers/:id/refresh",
    params: z.object({ id: z.string() }),
    body: z.object({}),
    responses: { [Status.OK]: mcpServerViewSchema },
    errorResponses: { [Status.Forbidden]: mcpServerErrorSchema, [Status.NotFound]: mcpServerErrorSchema },
  },
  /** Starts OAuth: the browser navigates to the returned authorization URL,
   * which redirects back to /api/mcp/oauth/callback. */
  startMcpServerOAuth: {
    type: "standard",
    method: "POST",
    path: "/mcp/servers/:id/oauth/start",
    params: z.object({ id: z.string() }),
    body: mcpOAuthStartSchema,
    responses: { [Status.OK]: mcpOAuthStartResultSchema },
    errorResponses: {
      [Status.BadRequest]: mcpServerErrorSchema,
      [Status.Forbidden]: mcpServerErrorSchema,
      [Status.NotFound]: mcpServerErrorSchema,
      [Status.BadGateway]: mcpServerErrorSchema,
    },
  },
  disconnectMcpServerOAuth: {
    type: "standard",
    method: "DELETE",
    path: "/mcp/servers/:id/oauth",
    params: z.object({ id: z.string() }),
    responses: { [Status.OK]: mcpServerViewSchema },
    errorResponses: { [Status.Forbidden]: mcpServerErrorSchema, [Status.NotFound]: mcpServerErrorSchema },
  },
  // The MCP server: an app's authorization request on its consent page (`/auth/connect/:id`),
  // read and decided in the signed-in browser only; the decision answers where the browser goes back to the app.
  getMcpAuthorization: {
    type: "standard",
    method: "GET",
    path: "/mcp-server/authorizations/:authorizationId",
    params: z.object({ authorizationId: z.string().min(1).max(100) }),
    responses: { [Status.OK]: mcpAuthorizationViewSchema },
    errorResponses: { [Status.Forbidden]: codedErrorSchema, [Status.NotFound]: codedErrorSchema },
  },
  decideMcpAuthorization: {
    type: "standard",
    method: "POST",
    path: "/mcp-server/authorizations/:authorizationId/decision",
    params: z.object({ authorizationId: z.string().min(1).max(100) }),
    body: mcpAuthorizationDecisionSchema,
    responses: { [Status.OK]: mcpAuthorizationDecisionResultSchema },
    errorResponses: { [Status.Forbidden]: guardedErrorSchema, [Status.NotFound]: codedErrorSchema },
  },
  // Settings → Connected apps: the MCP endpoint and the apps connected over MCP, each narrowed to read only or
  // disconnected. A browser session, an agent's credential or a sign-in with Full access; never an MCP connection.
  listMcpConnections: {
    type: "standard",
    method: "GET",
    path: "/mcp-server/connections",
    responses: { [Status.OK]: mcpConnectionsViewSchema },
    errorResponses: { [Status.Forbidden]: codedErrorSchema },
  },
  updateMcpConnection: {
    type: "standard",
    method: "PATCH",
    path: "/mcp-server/connections/:connectionId",
    params: z.object({ connectionId: z.string().min(1).max(100) }),
    body: mcpConnectionUpdateSchema,
    responses: { [Status.OK]: mcpConnectionViewSchema },
    errorResponses: { [Status.BadRequest]: codedErrorSchema, [Status.Forbidden]: codedErrorSchema, [Status.NotFound]: codedErrorSchema },
  },
  revokeMcpConnection: {
    type: "standard",
    method: "DELETE",
    path: "/mcp-server/connections/:connectionId",
    params: z.object({ connectionId: z.string().min(1).max(100) }),
    responses: { [Status.OK]: z.object({ revoked: z.literal(true) }) },
    errorResponses: { [Status.Forbidden]: codedErrorSchema, [Status.NotFound]: codedErrorSchema },
  },
  getSettings: {
    type: "standard",
    method: "GET",
    path: "/settings",
    responses: {
      [Status.OK]: settingsSchema,
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },

  updateSettings: {
    type: "standard",
    method: "PUT",
    path: "/settings",
    body: z.object({
      claudeApiKey: z.string().optional(),
      r5dCoAuthorEnabled: z.boolean().optional(),
      // The account's Git identity (Settings → Git); null goes back to the sign-in's name and verified email.
      gitIdentity: gitIdentityInputSchema.nullable().optional(),
      chatEmails: z.boolean().optional(),
      agentEmailNotifications: z.boolean().optional(),
      finishedChatEmails: z.boolean().optional(),
      stoppedChatEmails: z.boolean().optional(),
      questionEmails: z.boolean().optional(),
      sharedChatEmails: z.boolean().optional(),
      defaultWorkerLabel: z.string().min(1).max(128).refine(
        label => label.trim() === label && [...label].every(character => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127),
        "Invalid worker label",
      ).nullable().optional(),
      theme: themePreferenceSchema.optional(),
      editorFontSize: z.number().optional(),
      // The composer's Queue or Steer, as the user chose it last (Stop and send is never remembered).
      messageDelivery: rememberedMessageDeliverySchema.optional(),
      sidebarManualPositions: sidebarManualPositionsSchema.optional(),
      sidebarPinnedItems: z.array(sidebarPinnedItemSchema).optional(),
      // `sidebarSectionsFrom`: the sections the change was made of; where others are kept by now it is refused with a 409
      // (`sections_changed`).
      sidebarSections: namedSectionsInput.nullable().optional(),
      sidebarSectionsFrom: namedSectionsInput.nullable().optional(),
      doneAfterDays: z.number().int().min(1).max(DONE_DAYS_MAX).nullable().optional(),
      // Changes to the setup checklist's progress; the rest of it is kept.
      onboarding: onboardingUpdateSchema.optional(),
      // Help improve r5d: false forgets the account's usage analytics and records no more.
      shareUsageAnalytics: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: settingsSchema,
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: codedErrorSchema,
    },
  },

  // Project operations
  getProjects: {
    type: "standard",
    method: "GET",
    path: "/projects",
    // The user's own and, each naming its team, those on the workers of their teams, where every member works.
    responses: {
      [Status.OK]: z.array(projectSchema.extend({ team: owningTeamSchema.nullable() })),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  getProject: {
    type: "standard",
    method: "GET",
    path: "/projects/:id",
    params: z.object({ id: z.string() }),
    responses: {
      [Status.OK]: projectSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The browser container image of the installation's CLI version,
  // for running a browser on a Linux server: its
  // repository; `reference`, the moving tag `<repository>:<targetVersion>`,
  // which serves the newest Chrome build of that version; and `build`, that
  // build's immutable `<repository>:<targetVersion>-chrome<chrome version>`
  // with its digest and Chrome's version, null while the registry doesn't say.
  // `browserImage` is null where the installation names no image.
  getUserBrowserImage: {
    type: "standard",
    method: "GET",
    path: "/user/browser/image",
    responses: {
      [Status.OK]: z.object({
        targetVersion: z.string(),
        browserImage: z
          .object({
            repository: z.string(),
            reference: z.string(),
            build: z.object({ reference: z.string(), digest: z.string(), chromeVersion: z.string() }).nullable(),
          })
          .nullable(),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  getUserWorkers: {
    type: "standard",
    method: "GET",
    path: "/user/workers",
    responses: {
      [Status.OK]: z.object({
        targetVersion: z.string(),
        // The pinned Bun install of r5d-worker and r5dctl at `targetVersion` from
        // the installation's registry: Settings and the onboarding show it
        // before `r5d-worker auth` and `start`.
        installCommand: z.string(),
        // The same install of r5dctl alone, for Settings → CLI & API.
        r5dctlInstallCommand: z.string(),
        // Whether `installCommand` and `r5dctlInstallCommand` name the front
        // doors (@octomerge/otti-worker, @octomerge/otti):
        // the registry serves them at `targetVersion`. New machines (the
        // worker templates) then run otti-worker; otherwise r5d-worker, as a
        // release from before them has (expand-only, older servers omit it).
        frontDoors: z.boolean().optional(),
        // The worker container image at `targetVersion` and its Helm chart:
        // `reference` is `<repository>:<targetVersion>`, the chart is
        // `oci://` with `charts/` before the repository's last segment, at
        // `chartVersion` (`targetVersion`). Null where the installation names
        // no image (R5D_WORKER_IMAGE empty).
        workerImage: z
          .object({ repository: z.string(), reference: z.string(), chart: z.string(), chartVersion: z.string() })
          .nullable(),
        workers: z.array(userWorkerSchema),
        // Server clock at read time, for clock-independent "last seen" ages.
        serverTime: z.string().optional(),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  getUserBrowsers: {
    type: "standard",
    method: "GET",
    path: "/user/browsers",
    responses: { [Status.OK]: z.object({ browsers: z.array(userBrowserSummarySchema), serverTime: z.string() }) },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  // The account's default browser, by id or label:
  // chats that have not chosen a browser use it.
  setDefaultUserBrowser: {
    type: "standard",
    method: "POST",
    path: "/user/browsers/:browserId/default",
    params: z.object({ browserId: z.string().min(1).max(200) }),
    body: z.object({}),
    responses: { [Status.OK]: userBrowserSummarySchema },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The account's default browser, as Settings and the onboarding show it, or
  // the one browserId names (New Chat's choice).
  getUserBrowser: {
    type: "standard",
    method: "GET",
    path: "/user/browser",
    query: z.object({ browserId: z.string().min(1).max(200).optional() }),
    responses: {
      [Status.OK]: userBrowserSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // What the desktop app needs once signed in: this server, the clients it installs and runs
  // (the release getUserBrowser targets, from this installation's npm registry, by the packages' names, with what
  // checks them before they run) and the newest app release. The app's window shows this server's web app itself.
  // `server.origin` and `server.webOrigin` are this server's own http(s) origin. A sign-in with Chats and projects
  // (read only) or a browser session reads it.
  getDesktopBootstrap: {
    type: "standard",
    method: "GET",
    path: "/desktop/bootstrap",
    responses: {
      [Status.OK]: z.object({
        server: z.object({ origin: z.string(), productName: z.string(), webOrigin: z.string() }),
        clients: z.object({
          targetVersion: z.string(),
          registry: z.string(),
          frontDoors: z.boolean(),
          packages: z.object({ cli: z.string(), worker: z.string(), browser: z.string(), connect: z.string().nullable() }),
          connectVersion: z.string().nullable(),
          // Each package above's sha512 `dist.integrity` at its version, as the registry serves it; one that couldn't
          // be read is left out.
          integrity: z.record(z.string(), z.string()),
          // The environment's client target as recorded at publication: the source revision the packages'
          // `r5dSourceRevision` names and the working packages' integrities. Null without a target of its own.
          release: z.object({ revision: z.string(), version: z.string(), packages: z.record(z.string(), z.string()) }).nullable(),
        }),
        // The newest desktop app release in the edition's channel, and its package for the asking app.
        desktop: z.object({
          latestAppVersion: z.string().nullable(),
          downloadUrl: z.string().nullable(),
        }),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // What happened in the user's chats that the desktop app notifies them of on their computer: what became due since
  // `after`, the `at` of the last answer (without it, only what follows), of the `kinds` named, separated by commas (all
  // without them). `nextInMs`: how long until the next one is due, null while none waits; the app also asks when something
  // in the chats changed. `kinds`: those that this server tells of, so that the app finds out itself what an earlier one
  // doesn't (what agents ask, from the chat list).
  getDesktopNotices: {
    type: "standard",
    method: "GET",
    path: "/desktop/notices",
    query: z.object({ after: z.string().datetime().optional(), kinds: z.string().max(200).optional() }),
    responses: {
      [Status.OK]: z.object({ at: z.string(), notices: z.array(desktopNoticeSchema), nextInMs: z.number().int().nonnegative().nullable(), kinds: z.array(z.string()).readonly() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // A browser's open tabs, the default browser's without browserId.
  getUserBrowserTabs: {
    type: "standard",
    method: "GET",
    path: "/user/browser/tabs",
    query: z.object({ browserId: z.string().min(1).max(200).optional() }),
    responses: {
      [Status.OK]: userBrowserTabsSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // A chat's tab link: the tab's title, address and whether it can
  // come to the front, read when the link is hovered.
  getUserBrowserTab: {
    type: "standard",
    method: "GET",
    path: "/user/browser/tabs/:tabId",
    params: z.object({ tabId: browserTabIdSchema }),
    responses: {
      [Status.OK]: userBrowserTabLinkSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // A chat's tab link clicked: the user's own action, outside any chat
  // session. The browser that has the tab un-minimizes the tab's window, selects the tab
  // and activates Chrome, whichever chat holds the tab; tab locks and
  // ownership do not change. `foreground`:
  // whether Chrome became the app in front, null where that cannot be read.
  presentUserBrowserTab: {
    type: "standard",
    method: "POST",
    path: "/user/browser/tabs/:tabId/present",
    params: z.object({ tabId: browserTabIdSchema }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ tabId: z.string(), title: z.string(), url: z.string(), restored: z.boolean(), foreground: z.boolean().nullable() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // A browser's sessions, the default browser's without browserId,
  // read while Settings or the composer's browser menu shows them.
  getUserBrowserSessions: {
    type: "standard",
    method: "GET",
    path: "/user/browser/sessions",
    query: z.object({ browserId: z.string().min(1).max(200).optional() }),
    responses: {
      [Status.OK]: userBrowserSessionsSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Ends one of a browser's sessions, found by its id: its Chrome closes and its
  // profile, with its sign-ins and site data, is deleted. The user's own
  // action, outside any chat session, whichever chats use its tabs; agent
  // credentials are refused (agents use browser_end_session).
  endUserBrowserSession: {
    type: "standard",
    method: "POST",
    path: "/user/browser/sessions/:browserSessionId/end",
    params: z.object({ browserSessionId: browserSessionIdSchema }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ ended: z.literal(true), browserSession: z.object({ id: z.string(), name: z.string() }), closedTabs: z.number().int().nonnegative() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  stopUserBrowserPortForward: {
    type: "standard",
    method: "POST",
    path: "/user/browser/port-forwards/:forwardId/stop",
    params: z.object({ forwardId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ forwardId: z.string(), stopped: z.literal(true) }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // The owner's one-line description of a worker; an empty one clears it.
  // Agents read it in their context.
  updateUserWorkerDescription: {
    type: "standard",
    method: "PUT",
    path: "/user/workers/:label/description",
    params: z.object({ label: z.string() }),
    body: z.object({ description: z.string().max(1000) }),
    responses: {
      [Status.OK]: z.object({ label: z.string(), description: z.string().nullable(), updatedAt: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // How many agent commands a worker runs at once: 1 to 100, or null
  // for the default. The worker applies it at its next poll.
  updateUserWorkerCommandSlots: {
    type: "standard",
    method: "PUT",
    path: "/user/workers/:label/command-slots",
    params: z.object({ label: z.string() }),
    body: z.object({ commandSlots: z.number().int().min(1).max(100).nullable() }),
    responses: {
      [Status.OK]: z.object({ label: z.string(), commandSlots: z.number().int().positive().nullable(), defaultCommandSlots: z.number().int().positive(), updatedAt: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // Forget a machine of yours that is offline:
  // it leaves your lists until it registers again, and its registration and
  // update history is deleted. By kind: a worker or remote by its label (the
  // `id` of GET /user/workers); a browser by its id or label,
  // whose chats follow the default browser again. Forgetting the default
  // browser while others remain names the one that becomes the default
  // (`defaultBrowserId`; without it, 409 default_browser_required lists them).
  // `defaultBrowser`: the default browser afterwards. Refused while it is
  // connected (409, client_live).
  forgetUserClient: {
    type: "standard",
    method: "POST",
    path: "/user/clients/:kind/:id/forget",
    params: z.object({ kind: z.enum(["worker", "browser"]), id: z.string().min(1) }),
    body: z.object({ defaultBrowserId: z.string().min(1).max(200).optional() }),
    responses: {
      [Status.OK]: z.object({
        kind: z.enum(["worker", "browser"]),
        id: z.string(),
        label: z.string(),
        forgottenAt: z.string(),
        defaultBrowser: z.object({ id: z.string(), label: z.string() }).nullable().optional(),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Turn on or off that the computer of a connected worker, remote or browser is
  // kept awake while agents work on it, named as forgetUserClient names them.
  // It is the computer's own setting: the client takes it with its next poll,
  // within seconds, and every program there follows it. Refused (409, `code`):
  // `client_offline`, `keep_awake_needs_update` (its release doesn't know the
  // setting), `keep_awake_not_needed` (its computer doesn't go to sleep by
  // itself); 404 `client_not_found`.
  setUserClientKeepAwake: {
    type: "standard",
    method: "PUT",
    path: "/user/clients/:kind/:id/keep-awake",
    params: z.object({ kind: z.enum(["worker", "browser"]), id: z.string().min(1) }),
    body: z.object({ on: z.boolean() }),
    responses: {
      [Status.OK]: z.object({ kind: z.enum(["worker", "browser"]), id: z.string(), label: z.string(), keepAwake: keepAwakeSchema }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Agent runs on this r5d server, for every account together, and the
  // signed-in account's own.
  getAgentCapacity: {
    type: "standard",
    method: "GET",
    path: "/user/agent-capacity",
    responses: { [Status.OK]: agentCapacitySchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  // Settings → Usage: the signed-in account's files, storage and
  // agents against its limits; then what uses the workspace, by project and,
  // for one project, by branch (read from the workspace store: 503
  // `storage_unavailable` while it can't be read).
  getUsage: {
    type: "standard",
    method: "GET",
    path: "/user/usage",
    responses: { [Status.OK]: usageViewSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  getUsageByProject: {
    type: "standard",
    method: "GET",
    path: "/user/usage/projects",
    responses: { [Status.OK]: usageByProjectSchema },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  getProjectUsage: {
    type: "standard",
    method: "GET",
    path: "/user/usage/projects/:projectId",
    params: z.object({ projectId: z.string() }),
    responses: { [Status.OK]: projectUsageSchema },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // The account's largest conversations, at most `limit` (default 20).
  getUsageConversations: {
    type: "standard",
    method: "GET",
    path: "/user/usage/conversations",
    query: z.object({ limit: z.coerce.number().int().min(1).max(100).optional() }),
    responses: { [Status.OK]: usageConversationsSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  // The account's storage against its limit: what the composer
  // reads to say a full storage holds new agent work, cheaper than `getUsage` (no storage request).
  getStorage: {
    type: "standard",
    method: "GET",
    path: "/user/storage",
    responses: { [Status.OK]: storageViewSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },

  // Token & model usage stats, configurable model cost parameters & presets,
  // and per-session (+ sub-agent tree) cost rollups.
  getTokenUsage: {
    type: "standard",
    method: "GET",
    path: "/usage/tokens",
    query: tokenUsageQuerySchema,
    responses: { [Status.OK]: tokenUsageResponseSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  getModelPrices: {
    type: "standard",
    method: "GET",
    path: "/usage/model-prices",
    responses: { [Status.OK]: modelPricesResponseSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  updateModelPrices: {
    type: "standard",
    method: "PUT",
    path: "/usage/model-prices",
    body: updateModelPricesBodySchema,
    responses: { [Status.OK]: modelPricesResponseSchema },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  getSessionUsage: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/usage",
    params: z.object({ sessionId: z.string() }),
    responses: { [Status.OK]: sessionUsageResponseSchema },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },

  // Octomerge Wrapped: the owner's year with their agents as of now, in their time zone (`tz`), with
  // the years that have recorded work and the year's share. `year` defaults to the one a person most likely means
  // (last year in January). Sharing it (201 when it wasn't shared; never with an agent's credential, 403
  // `agent_publish_forbidden`) takes a snapshot that anyone with its link (`/wrapped/<id>`) sees, project names only
  // with `showProjects`, and without the cards the owner leaves out (`hiddenCards`), whose numbers aren't stored;
  // sharing again updates the snapshot at the same link, and unsharing ends it.
  getWrapped: {
    type: "standard",
    method: "GET",
    path: "/wrapped",
    query: wrappedQuerySchema,
    responses: { [Status.OK]: wrappedResponseSchema },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  shareWrapped: {
    type: "standard",
    method: "POST",
    path: "/wrapped/share",
    body: publishWrappedBodySchema,
    responses: {
      [Status.Created]: z.object({ share: wrappedShareSchema, stats: wrappedStatsSchema }),
      [Status.OK]: z.object({ share: wrappedShareSchema, stats: wrappedStatsSchema }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  unshareWrapped: {
    type: "standard",
    method: "DELETE",
    path: "/wrapped/share/:year",
    params: z.object({ year: z.coerce.number().int().min(2000).max(9999) }),
    responses: { [Status.OK]: z.object({ share: wrappedShareSchema.nullable(), unpublished: z.boolean() }) },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // A shared Wrapped, for anyone, signed in or not: answered before any credential is looked at, the
  // same 404 `wrapped_not_found` for one that isn't shared. Its picture (a JPEG) is at `…/card.jpg`.
  getPublicWrapped: {
    type: "standard",
    method: "GET",
    path: "/public/wrapped/:shareId",
    params: z.object({ shareId: z.string().min(1).max(64) }),
    responses: { [Status.OK]: publicWrappedResponseSchema },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }) },
  },

  // Billing: the account's access to agent runs, its plan, the
  // plans and the seats. Where the edition has no billing it answers `offered: false`.
  getBilling: {
    type: "standard",
    method: "GET",
    path: "/billing",
    responses: { [Status.OK]: billingViewSchema },
    errorResponses: { [Status.Unauthorized]: z.object({ error: z.string() }) },
  },
  // The plan picker's own read: the same view, and it records the analytics event `plan_viewed` for an account
  // without a plan. Only the plan picker calls it; everything else reads getBilling.
  getBillingPlans: {
    type: "standard",
    method: "GET",
    path: "/billing/plans",
    query: z.object({ surface: billingSurfaceSchema }),
    responses: { [Status.OK]: billingViewSchema },
    errorResponses: { [Status.Unauthorized]: z.object({ error: z.string() }) },
  },
  // A Polar checkout for a plan (the browser goes to its `url`), where the buyer may enter a discount code of Polar's.
  // Refused with a code: `already_subscribed`, `seats_full`, `email_in_use`, `checkout_superseded`, `billing_unavailable`.
  createBillingCheckout: {
    type: "standard",
    method: "POST",
    path: "/billing/checkouts",
    body: billingCheckoutRequestSchema,
    responses: { [Status.OK]: billingCheckoutResultSchema },
    errorResponses: {
      [Status.NotFound]: billingRefusalSchema,
      [Status.Conflict]: billingRefusalSchema,
      [Status.ServiceUnavailable]: billingRefusalSchema,
    },
  },
  // The checkout Polar's success URL names: asks Polar, and activates the plan at once when it is paid.
  verifyBillingCheckout: {
    type: "standard",
    method: "POST",
    path: "/billing/checkouts/verify",
    body: billingCheckoutVerifyRequestSchema,
    responses: { [Status.OK]: billingCheckoutVerifyResultSchema },
    errorResponses: { [Status.NotFound]: billingRefusalSchema, [Status.ServiceUnavailable]: billingRefusalSchema },
  },
  // A pre-authenticated link to Polar's customer portal (cancel, payment method, invoices, plan change), made per click.
  createBillingPortalSession: {
    type: "standard",
    method: "POST",
    path: "/billing/portal",
    body: z.object({}),
    responses: { [Status.OK]: z.object({ url: z.string() }) },
    errorResponses: { [Status.NotFound]: billingRefusalSchema, [Status.ServiceUnavailable]: billingRefusalSchema },
  },
  // The seat waitlist (Q1b): join while every seat is taken; leave at any time.
  joinBillingWaitlist: {
    type: "standard",
    method: "POST",
    path: "/billing/waitlist",
    body: z.object({ surface: billingSurfaceSchema }),
    responses: { [Status.OK]: billingViewSchema },
    errorResponses: { [Status.NotFound]: billingRefusalSchema, [Status.Conflict]: billingRefusalSchema },
  },
  leaveBillingWaitlist: {
    type: "standard",
    method: "DELETE",
    path: "/billing/waitlist",
    responses: { [Status.OK]: billingViewSchema },
    errorResponses: { [Status.NotFound]: billingRefusalSchema },
  },
  // A team's Team plan: its Billing tab, which every member reads; its checkout, its
  // billing portal and its switch of interval, which only its admins use, from their own browser. A team the caller
  // isn't a member of answers 404; a member who isn't an admin, 403.
  getTeamBilling: {
    type: "standard",
    method: "GET",
    path: "/teams/:team/billing",
    params: teamParamsSchema,
    responses: { [Status.OK]: teamBillingViewSchema },
    errorResponses: { [Status.Forbidden]: teamErrorSchema, [Status.NotFound]: teamErrorSchema },
  },
  // A Polar checkout of the Team plan for the team's members (the browser goes to its `url`). Refused with a code:
  // `already_subscribed`, `seats_full`, `billing_unavailable`, `checkout_superseded`.
  createTeamBillingCheckout: {
    type: "standard",
    method: "POST",
    path: "/teams/:team/billing/checkouts",
    params: teamParamsSchema,
    body: teamBillingCheckoutRequestSchema,
    responses: { [Status.OK]: billingCheckoutResultSchema },
    errorResponses: { [Status.Forbidden]: teamErrorSchema, [Status.NotFound]: teamErrorSchema, [Status.Conflict]: teamErrorSchema, [Status.ServiceUnavailable]: teamErrorSchema },
  },
  // Polar's customer portal for the team's billing, opened as one of its billing managers, made per click.
  createTeamBillingPortalSession: {
    type: "standard",
    method: "POST",
    path: "/teams/:team/billing/portal",
    params: teamParamsSchema,
    body: z.object({}),
    responses: { [Status.OK]: z.object({ url: z.string() }) },
    errorResponses: { [Status.Forbidden]: teamErrorSchema, [Status.NotFound]: teamErrorSchema, [Status.ServiceUnavailable]: teamErrorSchema },
  },
  // The team's switch between monthly and yearly billing, at once and prorated; answers the Billing tab.
  changeTeamBillingInterval: {
    type: "standard",
    method: "POST",
    path: "/teams/:team/billing/interval",
    params: teamParamsSchema,
    body: teamBillingIntervalRequestSchema,
    responses: { [Status.OK]: teamBillingViewSchema },
    errorResponses: { [Status.Forbidden]: teamErrorSchema, [Status.NotFound]: teamErrorSchema, [Status.Conflict]: teamErrorSchema, [Status.ServiceUnavailable]: teamErrorSchema },
  },
  syncUserWorkerWorkspace: {
    type: "standard",
    method: "POST",
    path: "/user/workers/:label/sync",
    params: z.object({ label: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: workspaceSyncResultSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
    },
  },
  updateUserWorkerClis: {
    type: "standard",
    method: "POST",
    path: "/user/workers/:label/update-clis",
    params: z.object({ label: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({
        label: z.string(),
        installedWorkerVersion: z.string(),
        installedR5dctlVersion: z.string(),
        activation: z.enum(["reconnecting", "restart-required"]),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
    },
  },
  // Backend-owned worker operations. Starting one persists it and answers
  // 202; the per-worker read model reports progress, outcome and stalls.
  getUserWorkerOperations: {
    type: "standard",
    method: "GET",
    path: "/user/workers/operations",
    query: z.object({ worker: z.string().optional() }),
    responses: {
      [Status.OK]: z.object({ operations: z.array(workerOperationSchema), observedAt: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  startUserWorkerSync: {
    type: "standard",
    method: "POST",
    path: "/user/workers/:label/operations/sync",
    params: z.object({ label: z.string() }),
    body: z.object({ requestId: z.string().uuid() }),
    responses: {
      [Status.Accepted]: workerOperationAcceptedSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workerOperationRefusalSchema,
    },
  },
  startUserWorkerCliUpdate: {
    type: "standard",
    method: "POST",
    path: "/user/workers/:label/operations/update-clis",
    params: z.object({ label: z.string() }),
    body: z.object({ requestId: z.string().uuid() }),
    responses: {
      [Status.Accepted]: workerOperationAcceptedSchema.extend({
        personalAction: z.object({ id: z.string(), state: z.enum(["pending", "completed", "unknown", "rejected"]) }),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workerOperationRefusalSchema,
    },
  },
  // Remove a worker or remote: a durable operation
  // that changes its sign-in (`signIn`: only this machine's access, the whole
  // machine's, or none) and takes it off every list;
  // a connected one that takes it first publishes, stops for good and, with
  // `deleteFiles`, deletes its data directory. `force` goes on although it
  // could not publish everything (Remove anyway). The same `requestId`
  // replays; a removal of the label in progress with the same input is
  // joined (`deduplicated`). Refused (409, `code`): `keep_needs_update` (it is
  // connected and its release can't be asked to stop),
  // `files_need_connection`, `files_need_update`, `removal_active`; 403
  // `credential_scope_required` for a credential that may not change sign-ins.
  startUserWorkerRemoval: {
    type: "standard",
    method: "POST",
    path: "/user/workers/:label/remove",
    params: z.object({ label: z.string().min(1) }),
    body: z.object({
      requestId: z.string().uuid(),
      signIn: z.enum(["only", "whole", "keep"]),
      deleteFiles: z.boolean(),
      force: z.boolean().optional(),
    }),
    responses: {
      [Status.Accepted]: z.object({ removal: workerRemovalSchema, deduplicated: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Shut a connected worker or remote down: the same durable operation as a
  // removal (`action` `shutdown`), which leaves it listed. One whose release
  // takes it publishes what it can and stops for good (exit code 78); its
  // sign-in then changes as `signIn` says (`keep`, the default of the form,
  // changes nothing). One whose release doesn't stops once its sign-in changes,
  // so it can't keep it. Followed with getUserWorkerRemoval. Refused (409,
  // `code`): `shutdown_needs_connection` (it is offline), `keep_needs_update`,
  // `removal_active`; 404 `worker_not_found`; 403 `credential_scope_required`
  // for a credential that may not change sign-ins, unless it keeps it.
  startUserWorkerShutdown: {
    type: "standard",
    method: "POST",
    path: "/user/workers/:label/shutdown",
    params: z.object({ label: z.string().min(1) }),
    body: z.object({
      requestId: z.string().uuid(),
      signIn: z.enum(["only", "whole", "keep"]),
    }),
    responses: {
      [Status.Accepted]: z.object({ removal: workerRemovalSchema, deduplicated: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Ask a connected browser to shut down: it stops as Ctrl+C stops it
  // (Chrome stays open unless it started with --close-browser-on-exit) and
  // exits with code 78; it stays listed, disconnected. Its sign-in doesn't
  // change: the settings and otti change it after it stopped. Asking again
  // before it stopped answers the same request. Refused (409, `code`):
  // `client_offline`, `shutdown_needs_update` (its release doesn't take it);
  // 404 `browser_not_found`.
  shutdownUserBrowser: {
    type: "standard",
    method: "POST",
    path: "/user/browsers/:browserId/shutdown",
    params: z.object({ browserId: z.string().min(1).max(200) }),
    body: z.object({}),
    responses: {
      [Status.Accepted]: z.object({ browserId: z.string(), label: z.string(), shutdown: z.object({ id: z.string(), requestedAt: z.string() }) }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // One removal or shutdown by its id, also once its worker is off every list.
  getUserWorkerRemoval: {
    type: "standard",
    method: "GET",
    path: "/user/worker-removals/:removalId",
    params: z.object({ removalId: z.string().uuid() }),
    responses: {
      [Status.OK]: z.object({ removal: workerRemovalSchema }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  listSessionTransfers: {
    type: "standard", method: "GET", path: "/sessions/:sessionId/transfers",
    params: z.object({ sessionId: z.string() }),
    responses: { [Status.OK]: z.object({ transfers: z.array(TransferProgress) }) },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  cancelSessionTransfer: {
    type: "standard", method: "POST", path: "/sessions/:sessionId/transfers/:operationId/cancel",
    params: z.object({ sessionId: z.string(), operationId: z.string().max(200) }), body: z.object({}),
    responses: { [Status.OK]: TransferProgress },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  getActiveProcessRuns: {
    type: "standard",
    method: "GET",
    path: "/user/process-runs/active",
    query: z.object({
      projectId: z.string().optional(),
      branchName: z.string().optional(),
      sessionId: z.string().optional(),
      // With sessionId: its subagents' processes too, at any depth.
      // Workers it cannot reach are named instead of refusing the list.
      includeSubagents: z.enum(["true", "false"]).optional(),
      workerLabel: z.string().optional(),
    }),
    responses: {
      [Status.OK]: z.object({
        processes: z.array(activeProcessRunSchema),
        unavailableWorkers: z.array(processInventoryUnavailableWorkerSchema).optional(),
        complete: z.boolean().optional(),
      }),
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // A conversation's commands that ended, the last one first (the large desktop's Activity lists the last 10): the
  // runs whose output the server keeps, and the runs its workers still report, each
  // worker the 200 that ended last, with how each ended. It never refuses: a worker that is not reporting contributes
  // how its runs stood when it last reported, and `unavailableWorkers` names it.
  getRecentProcessRuns: {
    type: "standard",
    method: "GET",
    path: "/user/process-runs/recent",
    query: z.object({
      sessionId: z.string(),
      // Its subagents' runs too, at any depth.
      includeSubagents: z.enum(["true", "false"]).optional(),
      // How many to list; 10 when absent.
      limit: z.coerce.number().int().min(1).max(50).optional(),
    }),
    responses: {
      [Status.OK]: z.object({
        processes: z.array(activeProcessRunSchema),
        unavailableWorkers: z.array(processInventoryUnavailableWorkerSchema),
        complete: z.boolean(),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // One run of the user's, whatever its state, for as long as its worker reports it or the server keeps its output (as
  // its output can be read): a command shown on its own, such as a sidebar's Command tab opened again from the address.
  getProcessRun: {
    type: "standard",
    method: "GET",
    path: "/user/process-runs/:runId",
    params: z.object({ runId: z.string() }),
    responses: {
      [Status.OK]: activeProcessRunSchema,
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  getProcessRunOutput: {
    type: "standard",
    method: "GET",
    path: "/user/process-runs/:runId/output",
    params: z.object({ runId: z.string() }),
    query: z.object({
      cursor: z.string().max(512).optional(),
      from: z.enum(["beginning"]).optional(),
      maxBytes: z.coerce.number().int().min(1).max(64_000).optional(),
    }),
    responses: {
      [Status.OK]: processRunOutputSchema,
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  cancelActiveProcessRun: {
    type: "standard",
    method: "POST",
    path: "/user/process-runs/:runId/cancel",
    params: z.object({ runId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: activeProcessRunSchema,
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // Accepted once the project and its connection are reserved; the server
  // imports the repository in the background. Follow getProjectRepoConnection.
  // A project starts from a provider's repository (`remote.type`
  // `repository`: GitHub's), an SSH or HTTPS remote on any git host, or no
  // remote at all. An SSH remote waits in its connecting state for
  // importProjectRepository, which the user chooses once
  // checkProjectRepositoryAccess reads the repository; an HTTPS remote is
  // checked in the request, and imported at once when that check reads it
  // (else it waits like an SSH remote); a project without a remote gets an
  // initial commit.
  createProject: {
    type: "standard",
    method: "POST",
    path: "/projects",
    body: z.object({
      // The project's name within the account; suggested from the repository name.
      slug: z.string().trim().min(1).max(100),
      remote: projectRemoteInputSchema,
    }),
    // The import runs in the request: a provider repository's
    // project answers once its default branch is imported, and an import
    // that fails is refused with the reason. An SSH remote is recorded and
    // waits for Check access, then Import repository; a project without a
    // remote answers once its initial commit exists.
    responses: {
      [Status.OK]: projectSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      // `project_limit`: the account has as many projects as its plan holds.
      402: codedErrorSchema,
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.BadGateway]: z.object({ error: z.string() }),
      // `code`: a storage_unavailable, storage_busy or server_handover 503
      // created nothing; any other leaves the outcome open (the import is
      // tried again).
      [Status.ServiceUnavailable]: codedErrorSchema,
    },
  },
  updateProject: {
    type: "standard",
    method: "PUT",
    path: "/projects/:id",
    params: z.object({ id: z.string() }),
    body: z.object({
      // Launch defaults; null clears one.
      launchModel: modelSelectionSchema.nullable().optional(),
      launchWorkerLabel: z.string().min(1).max(128).nullable().optional(),
      // The project's own Git identity and co-author credit; null goes back to the account's.
      gitIdentity: gitIdentityInputSchema.nullable().optional(),
      gitCoAuthorEnabled: z.boolean().nullable().optional(),
      // Its icon, all of it: what is left out is automatic, and null makes all of it so.
      icon: projectIconInputSchema.nullable().optional(),
    }),
    responses: {
      [Status.OK]: projectSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
    },
  },
  // Safely renames a project (`projects.slug`) atomically in canonical
  // storage and Postgres, moving `projects/<old-slug>` → `projects/<new-slug>`,
  // rewriting in-checkout `shownPlan` paths, and migrating remote-less team keys.
  renameProject: {
    type: "standard",
    method: "POST",
    path: "/projects/:id/rename",
    params: z.object({ id: z.string() }),
    body: z.object({
      slug: z.string().trim().min(1).max(100),
      wait: operationWaitSchema,
    }),
    responses: {
      [Status.OK]: projectSchema,
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  deleteProject: {
    type: "standard",
    method: "DELETE",
    path: "/projects/:id",
    params: z.object({ id: z.string() }),
    query: operationWaitQuerySchema,
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
      // A step did not finish (`code`, such as operation_continues once the
      // deletion is recorded); repeating the request resumes it.
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  getProjectRepoConnection: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/repository",
    params: z.object({ projectId: z.string() }),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Check access of a project's SSH or HTTPS remote: read access with
  // `git ls-remote`, write access with a dry-run push, recorded for the
  // remote's setup to show. A replacement deploy key waiting for a check is
  // the one tested, and becomes the remote's key once it reads the
  // repository. It never starts an import: importProjectRepository does, the
  // user's next step once a check reads the repository of a remote being set
  // up.
  checkProjectRepositoryAccess: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/repository/check-access",
    params: z.object({ projectId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Import repository: imports the
  // repository of a project's SSH or HTTPS remote being set up, the step after
  // Check access. It checks access first, as checkProjectRepositoryAccess
  // does, and records what it found; the import starts from the default
  // branch the remote advertises (a project with history only records the
  // remote). A check that can't read the repository starts nothing: 409
  // `remote_unreadable` says why, and the view's access check holds what it
  // found. A failed import starts again, as retryProjectRepositoryImport
  // does, and an interrupted one resumes. The import runs in the request and
  // goes on in the background past the request's wait; the answer is the
  // repository view: connected, failed with the reason, or still importing. A
  // connected remote answers as it stands; a provider's repository (GitHub's)
  // is imported when it is added (409 `remote_import_unsupported`).
  importProjectRepository: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/repository/import",
    params: z.object({ projectId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Syncs a provider-backed repository (e.g. GitHub) by its stable provider
  // repository ID: updates `project_repo_connections.url` & `identity`,
  // `projects.name`, team/reader `repositoryKey` rows, cached remote branch
  // identity, and bumps workspace inventory revision so workers update `origin`.
  // Where another repository has the remote's URL now (a rename, then a new
  // repository under the old name), it answers 409 `repository_split`
  // naming both, and `use` chooses: `id` follows the rename (the repository
  // with the ID), `url` switches the project to the repository at its URL in
  // place (409 `repository_not_split` where there is none). Either keeps the
  // project's branches, history and conversations, and reads its remote again.
  syncProjectRepository: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/repository/sync",
    params: z.object({ projectId: z.string() }),
    body: z.object({ use: z.enum(["id", "url"]).optional() }),
    responses: {
      [Status.OK]: z.object({
        synced: z.boolean(),
        changed: z.boolean(),
        previousUrl: z.string().nullable(),
        previousIdentity: z.string().nullable(),
        previousName: z.string().nullable(),
        // The repository ID the connection had before (a switch changes it).
        previousRepositoryId: z.string().nullable(),
        repository: projectRepositoryViewSchema,
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.BadGateway]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Retry import: starts again the import of a project's remote, of
  // any provider, that failed (`invalid`) or was interrupted (`connecting`
  // with an import started that none runs, `importRunning` false), with the
  // same incarnation and the remote's recorded URL, credentials and default
  // branch. It runs in the request, as an import does, and goes on in the
  // background past the request's wait; an import that runs already is waited
  // for, never started twice. Answers the repository view: connected, failed
  // again with the reason, or still importing. An active remote has nothing
  // to retry; an SSH or HTTPS remote whose import hasn't started (it waits for
  // importProjectRepository) is refused, `import_not_started`.
  retryProjectRepositoryImport: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/repository/retry-import",
    params: z.object({ projectId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      // `code`: operation_continues when r5d switched releases after the
      // retry was recorded (the import goes on), or a code that says nothing
      // was recorded (server_handover before it).
      [Status.ServiceUnavailable]: codedErrorSchema,
    },
  },
  // Chooses the key of a project's SSH remote. `deploy` generates a new
  // deploy key for the project; `account` uses the account key for the
  // remote's host. While the remote works with its current key, a new deploy
  // key waits for Check access (pendingDeployKey) and switching to the account
  // key first checks that it reads the repository; a remote still being set up
  // switches at once. A deploy key that is replaced or no longer used is
  // deleted: remove it on the host too.
  setProjectRepositorySshKey: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/repository/ssh-key",
    params: z.object({ projectId: z.string() }),
    body: z.object({ kind: z.enum(["deploy", "account"]) }),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Discards a replacement deploy key that is waiting for Check access.
  cancelProjectRepositorySshKey: {
    type: "standard",
    method: "DELETE",
    path: "/projects/:projectId/repository/ssh-key/pending",
    params: z.object({ projectId: z.string() }),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // Sets the own credential of a project's HTTPS remote:
  // a username and access token, or
  // neither, after which the remote uses the account's credential for its
  // host (Settings → Git, HTTPS hosts), else none (a public repository).
  // While the remote works, the credential it then uses must read the
  // repository first (409 `https_credential_refused` keeps the old one); a
  // remote still being set up takes it at once, and Check access runs with it
  // (importProjectRepository then imports the repository).
  setProjectRepositoryHttpsCredential: {
    type: "standard",
    method: "PUT",
    path: "/projects/:projectId/repository/https-credential",
    params: z.object({ projectId: z.string() }),
    body: z.object({ username: z.string().max(256).optional(), token: z.string().max(4096).optional() }),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Changes the URL of a project's SSH or HTTPS remote while it is still being
  // set up:
  // before its import has started (connecting, no import started), for a
  // mistyped host, port, user or path. The remote keeps its
  // transport, its deploy key and its own HTTPS credential, whose token then
  // goes to the new URL's host; an SSH remote that used the account key of a
  // host for which the new one has none gets a deploy key. The last Check
  // access is cleared: an SSH remote reads the new host's key and waits for
  // Check access, an HTTPS remote is checked again in the request; either then
  // waits for importProjectRepository. A remote whose import
  // has started, failed or finished is refused (`remote_import_started`).
  setProjectRepositoryUrl: {
    type: "standard",
    method: "PUT",
    path: "/projects/:projectId/repository/url",
    params: z.object({ projectId: z.string() }),
    body: z.object({ url: z.string().trim().min(1).max(2048) }),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Removes a project's identifying remote; the project keeps its
  // branches and history and has no remote afterwards. A remote removed before
  // it was ever imported leaves a project without history, which waits for the
  // next remote to import its repository (or startProjectWithoutRemote). Its
  // deploy key is deleted: `deployKey` names it so the user can remove it on the
  // host. An HTTPS remote's credential is deleted too (`httpsCredential`): the
  // user may revoke the token on the host.
  deleteProjectRepository: {
    type: "standard",
    method: "DELETE",
    path: "/projects/:projectId/repository",
    params: z.object({ projectId: z.string() }),
    responses: {
      [Status.OK]: z.object({
        removed: z.boolean(),
        url: z.string().nullable(),
        deployKey: z.object({ fingerprint: z.string(), publicKey: z.string() }).nullable(),
        httpsCredential: z.boolean(),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // Gives a project without history and without a remote (its remote was
  // removed before it was ever imported) the initial commit a project created
  // without a remote gets, in the request.
  // Refused for a project with a remote or with history.
  startProjectWithoutRemote: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/repository/start-without-remote",
    params: z.object({ projectId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: projectRepositoryViewSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      // The commit is recorded but not published yet (`code`: initial_commit_pending, operation_continues).
      [Status.ServiceUnavailable]: codedErrorSchema,
    },
  },
  getProjectBranches: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches",
    params: z.object({ projectId: z.string() }),
    responses: {
      // `archived`: the project's archived branches, which
      // leave `branches`. `primaryBranch`: the branch the others' state is
      // against.
      [Status.OK]: z.object({ primaryBranch: z.string().nullable(), branches: z.array(projectBranchSummarySchema), creations: z.array(projectBranchCreationResponseSchema).optional(), archived: z.array(archivedBranchSchema).optional() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // One branch, by name, as its chats' pages show it: its row of the branch
  // list (null where the project has no live branch of that name), whether it
  // is being created, its archive, and what the user's own chats on it say:
  // how many there are, those that still hold execution, and those that link a
  // review, latest first, each with that link (none for the primary branch).
  getProjectBranch: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branch",
    params: z.object({ projectId: z.string() }),
    query: z.object({ name: z.string().min(1).max(BRANCH_NAME_MAX_BYTES) }),
    responses: {
      [Status.OK]: z.object({
        primaryBranch: z.string().nullable(),
        branch: projectBranchSummarySchema.nullable(),
        creating: z.boolean(),
        archived: archivedBranchSchema.nullable(),
        chats: z.object({
          count: z.number(),
          busy: z.array(z.string()),
          reviews: z.array(z.object({ id: z.string(), name: z.string().nullable(), fixedMode: chatModeSchema.nullish(), updatedAt: z.string(), workItems: z.array(workItemSchema) })),
        }),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Whether this installation's storage keeps branches by any name the rule
  // takes (`storage-git-branch-names-v1`), as storage answers now. Until it does, a new
  // branch's name is also one the previous rule takes: the server refuses
  // any other with 503 `storage_upgrade_required`, and the web says so under
  // the name before anything is sent.
  getBranchNameStorage: {
    type: "standard",
    method: "GET",
    path: "/branch-names/storage",
    responses: { [Status.OK]: z.object({ takesAnyName: z.boolean() }) },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  // Each branch's head and the remote's head of its name (null: none, or not
  // read yet), as the branch state comparison last read them: what the Git
  // page's History and Compare are read at. Archived branches keep theirs. The change
  // feed's `heads` family says when one moved.
  getProjectBranchHeads: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/heads",
    params: z.object({ projectId: z.string() }),
    responses: {
      [Status.OK]: z.object({ branches: z.array(z.object({ branchName: z.string(), head: z.string().nullable(), remoteHead: z.string().nullable() })) }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The code editor's save of one text file of a live branch's checkout:
  // written in the request into the account's
  // workspace snapshot as a checked write of the version the editor loaded.
  // A repeat of `requestId` answers the same save's outcome. 409: the file
  // changed since it was loaded (`file_changed`, with its current version),
  // or another refusal with its code (`branch_archived`, `branch_archiving`,
  // `branch_deleting`, `branch_changed`, `project_renaming`, `unsafe_path`,
  // `operation_identity_conflict`, …); 503 `save_unfinished`: repeat it.
  writeBranchCodeFile: {
    type: "standard", method: "PUT", path: "/projects/:projectId/branches/:branchName/code/file",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    body: writeBranchCodeFileSchema,
    responses: { [Status.OK]: branchCodeFileSaveSchema },
    errorResponses: { ...codedErrorResponses, 409: z.union([branchCodeFileConflictSchema, codedErrorSchema]) },
  },
  // The branch's synced changes against its head, and the branch on the
  // remote read live (a push needs the head as it is now). `remote=none`
  // leaves the live read out (the header, which shows the stored branch
  // state's remote); the change feed's `checkouts`
  // family says when the changes moved.
  getProjectBranchRepositoryState: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/repository-state",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    query: z.object({ remote: z.enum(["live", "none"]).optional() }),
    responses: {
      [Status.OK]: projectBranchRepositoryStateSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
    },
  },
  getProjectBranchRepositoryHistory: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/repository-history",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    // The newest commits to list: 100 unless given.
    query: z.object({ limit: z.coerce.number().int().min(1).max(1000).optional() }),
    responses: {
      [Status.OK]: projectBranchRepositoryHistorySchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
    },
  },
  // One commit of the project's history and the files it changes.
  getProjectBranchRepositoryCommit: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/repository-commits/:commitHash",
    params: z.object({ projectId: z.string(), branchName: z.string(), commitHash: gitObjectIdSchema }),
    responses: {
      [Status.OK]: projectBranchRepositoryCommitDetailSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
    },
  },
  // The branch compared with another branch of the project.
  getProjectBranchRepositoryCompare: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/repository-compare",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    query: z.object({ base: z.string().min(1).max(255) }),
    responses: {
      [Status.OK]: projectBranchRepositoryCompareSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
    },
  },
  // One file between two commits of the project's history.
  getProjectBranchRepositoryRevisionFileDiff: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/repository-revision-file-diff",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    query: z.object({
      from: gitObjectIdSchema.optional(),
      to: gitObjectIdSchema,
      path: z.string().min(1).max(4_096),
      previousPath: z.string().min(1).max(4_096).optional(),
    }),
    responses: {
      [Status.OK]: projectBranchRepositoryRevisionFileDiffSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
    },
  },
  getProjectBranchRepositoryDiff: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/repository-diff",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    responses: {
      [Status.OK]: projectBranchRepositoryDiffSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
    },
  },
  getProjectBranchRepositoryFileDiff: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/repository-file-diff",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    query: z.object({
      path: z.string().min(1).max(4_096),
      expectedBranchId: z.string().min(1).max(128),
      expectedMirrorHead: gitObjectIdSchema,
      expectedWorkspaceHead: gitObjectIdSchema,
      expectedTreeHash: gitObjectIdSchema,
    }),
    responses: {
      [Status.OK]: projectBranchRepositoryFileDiffSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
    },
  },
  getProjectBranchRepositoryPull: {
    type: "standard", method: "GET", path: "/projects/:projectId/branches/:branchName/pull",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    responses: { [Status.OK]: z.object({ operation: repositoryPullOperationSchema.nullable(), target: repositoryPullTargetSchema, unavailableReason: z.string().nullable() }) },
    errorResponses: codedErrorResponses,
  },
  pullProjectBranchRepositoryHead: {
    type: "standard", method: "POST", path: "/projects/:projectId/branches/:branchName/pull",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    body: z.object({ requestId: z.string().min(1).max(128), expectedBranchId: z.string().min(1), expectedRemoteConnectionId: z.string().min(1), expectedRemoteConnectionGeneration: z.string().nullable(), expectedRepositoryUrl: z.string().min(1), expectedRemoteBranch: z.string().min(1) }),
    responses: { [Status.Accepted]: z.object({ operation: repositoryPullOperationSchema }) },
    errorResponses: codedErrorResponses,
  },
  getProjectBranchRepositoryGitOperations: {
    type: "standard", method: "GET", path: "/projects/:projectId/branches/:branchName/git-operations",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    responses: { [Status.OK]: repositoryGitOperationsSchema },
    errorResponses: codedErrorResponses,
  },
  startProjectBranchRepositoryGitOperation: {
    type: "standard", method: "POST", path: "/projects/:projectId/branches/:branchName/git-operations",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    body: startRepositoryGitOperationBodySchema,
    responses: { [Status.Accepted]: z.object({ operation: repositoryGitOperationSchema }) },
    errorResponses: codedErrorResponses,
  },
  // The user's project whose identifying remote is a launch link's
  // remote, or the repository the launch dialog (and a team project's `+`)
  // offers to add: a provider's repository (GitHub's), or the repository's
  // remote over each transport the installation offers (`remote`: HTTPS and
  // SSH), the one to preselect first.
  resolveLaunchRemote: {
    type: "standard", method: "GET", path: "/launch/remote",
    query: z.object({ url: z.string().min(1).max(2048) }),
    responses: {
      [Status.OK]: z.object({
        identity: z.string(),
        project: z.object({ id: z.string(), slug: z.string(), defaultBranch: z.string(), connected: z.boolean() }).nullable(),
        candidate: z.discriminatedUnion("type", [
          z.object({ type: z.literal("repository"), provider: repositoryProviderSchema, repositoryId: z.string(), owner: z.string(), name: z.string(), fullName: z.string(), defaultBranch: z.string().nullable() }),
          z.object({ type: z.literal("remote"), remotes: z.array(z.object({ provider: z.enum(["https", "ssh"]), url: z.string() })).min(1) }),
        ]).nullable(),
        candidateError: z.string().nullable(),
      }),
    },
    errorResponses: launchErrorResponses,
  },
  // Whether the project's identifying remote has a branch: a launch link's
  // "use" mode creates an r5d branch from origin/<name> when it does.
  getProjectRemoteBranch: {
    type: "standard", method: "GET", path: "/projects/:projectId/remote-branch",
    params: z.object({ projectId: z.string() }),
    query: z.object({ name: z.string().min(1).max(BRANCH_NAME_MAX_BYTES) }),
    responses: { [Status.OK]: z.object({ name: z.string(), exists: z.boolean(), head: z.string().nullable() }) },
    errorResponses: launchErrorResponses,
  },
  // A project's remote branches: the branches of its
  // remote r5d has no branch of (live or archived), as the runner last read
  // them, filtered (`not_merged`, the default: commits the primary branch
  // lacks and no merged or closed review; `review`; `all`) and found by name
  // (`q`), newest first, the first `limit` (100 unless given), with the counts
  // a list shows (`queryCounts`: the same, of the branches the query finds).
  // Reads rows only: requestProjectRemoteBranches asks for a read, and what it
  // finds comes through the change feed (`remoteBranches`). A project without a
  // remote answers `remote: null` and nothing to list.
  getProjectRemoteBranches: {
    type: "standard", method: "GET", path: "/projects/:projectId/remote-branches",
    params: z.object({ projectId: z.string() }),
    query: z.object({ filter: remoteBranchFilterSchema.optional(), q: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(1000).optional() }),
    responses: {
      [Status.OK]: remoteBranchListSchema.extend({
        queryCounts: z.object({ notMerged: z.number().int().nonnegative(), review: z.number().int().nonnegative(), all: z.number().int().nonnegative() }).nullable(),
      }),
    },
    errorResponses: launchErrorResponses,
  },
  // A list of the project's remote branches opened, or its Refresh (`force`):
  // a read is due at once, unless one runs, one succeeded in the last three
  // minutes (ten seconds with `force`), a rate limit holds until its reset,
  // or a failed one is in its backoff. `reading`: a read is due or runs; what
  // it finds comes through the change feed.
  requestProjectRemoteBranches: {
    type: "standard", method: "POST", path: "/projects/:projectId/remote-branches/read",
    params: z.object({ projectId: z.string() }),
    body: z.object({ force: z.boolean().optional() }),
    responses: { [Status.Accepted]: z.object({ reading: z.boolean() }) },
    errorResponses: launchErrorResponses,
  },
  // What a pasted link (`url`: a branch's page on the remote's host, or a
  // review of the project's repository, a fork's pull request included), or a
  // branch name looked up (`name`), names: the branch to continue, where it
  // starts and whether r5d has it, or `problem` in words.
  resolveProjectRemoteBranch: {
    type: "standard", method: "GET", path: "/projects/:projectId/remote-branches/resolve",
    params: z.object({ projectId: z.string() }),
    query: z.object({ url: z.string().min(1).max(2048).optional(), name: z.string().min(1).max(255).optional() })
      .refine((query) => (query.url === undefined) !== (query.name === undefined), { message: "Give either a url or a name" }),
    responses: { [Status.OK]: remoteBranchLinkSchema },
    errorResponses: launchErrorResponses,
  },
  createProjectBranch: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches",
    params: z.object({ projectId: z.string() }),
    body: z.object({
      requestId: z.string().uuid(),
      branchName: z.string(),
      source: worktreeSourceSchema,
      workingTree: projectWorktreeWorkingTreeModeSchema,
      wait: operationWaitSchema,
      // A fork's pull request as the source (`source.pullRequest`) is accepted here only, from a person, with this
      // acknowledgement, which the web's confirmation sends.
      trust: z.literal("fork").optional(),
    }),
    responses: {
      [Status.OK]: projectBranchCreationResponseSchema,
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
      // `creation_in_progress`: the creation outlasted the request's 60 s wait and goes on, its step in `error`
      // and in the branch list's `creations`; the same request again waits for it.
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  deleteProjectBranches: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches/deletions",
    params: z.object({ projectId: z.string() }),
    body: projectBranchDeletionsRequestSchema,
    responses: {
      [Status.OK]: projectBranchDeletionsResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  getProjectBranchDeletion: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/deletions/:branchId",
    params: z.object({ projectId: z.string(), branchId: z.string() }),
    responses: {
      [Status.OK]: projectBranchDeletionStatusSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Archiving branches: in the request, like a deletion.
  // An archived branch leaves every worker; its files, commits and
  // conversations stay, read-only. Deleting an archived branch is a deletion
  // (`deleteProjectBranches`) naming its archived incarnation.
  archiveProjectBranches: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches/archives",
    params: z.object({ projectId: z.string() }),
    body: projectBranchArchivesRequestSchema,
    responses: {
      [Status.OK]: projectBranchArchivesResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // What archiving the branches would do; changes nothing.
  previewProjectBranchArchives: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches/archives/preview",
    params: z.object({ projectId: z.string() }),
    body: projectBranchArchivesRequestSchema,
    responses: {
      [Status.OK]: projectBranchArchivePreviewSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  unarchiveProjectBranches: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches/archives/restore",
    params: z.object({ projectId: z.string() }),
    body: projectBranchRestoresRequestSchema,
    responses: {
      [Status.OK]: projectBranchRestoresResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  archiveProject: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/archive",
    params: z.object({ projectId: z.string() }),
    body: z.object({ wait: operationWaitSchema }),
    responses: {
      [Status.OK]: projectArchiveResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  unarchiveProject: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/unarchive",
    params: z.object({ projectId: z.string() }),
    body: projectUnarchiveRequestSchema,
    responses: {
      [Status.OK]: projectUnarchiveResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // A branch's header opened: a comparison of its
  // state, a read of the remote's heads unless one ran in the last 15
  // seconds and a check of its review unless one ran in the last 30. `now`: a
  // person asked for it (Refresh on the Git page), so only one of the last 2
  // seconds counts. Answers the stored state at once; what the refresh finds
  // arrives through the change feed (`branches`).
  refreshProjectBranchState: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches/:branchName/state/refresh",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    body: z.object({ now: z.boolean().optional() }).optional(),
    responses: {
      [Status.Accepted]: z.object({ branchName: z.string(), state: branchStateSchema }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },

  // Opens the branch's review with the project's provider (GitHub: a pull
  // request into the primary branch), or finds the open one. The branch's
  // review record is set at once, and teams that read the branch report it.
  createBranchReviewRequest: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches/:branchName/review-request",
    params: z.object({
      projectId: z.string(),
      branchName: z.string(),
    }),
    body: z.object({
      title: z.string().optional(),
      description: z.string().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ review: branchReviewSchema, created: z.boolean() }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },

  getConversation: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/conversation",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: conversationSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },

  getChatSession: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId",
    params: z.object({ sessionId: z.string() }),
    query: chatWindowQuerySchema,
    responses: {
      [Status.OK]: chatSessionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  setChatSessionWorker: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/worker",
    params: z.object({ sessionId: z.string() }),
    query: chatWindowQuerySchema,
    body: z.object({ workerLabel: z.string(), expectedWorkerLabel: z.string().nullable().optional(), wait: operationWaitSchema }),
    responses: {
      [Status.OK]: chatSessionSchema,
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.ServiceUnavailable]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The browser a chat uses: its own choice, else the
  // account's default; for the composer's browser menu.
  getChatSessionBrowser: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/browser",
    params: z.object({ sessionId: z.string() }),
    responses: { [Status.OK]: userBrowserSchema },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // The composer's Use: this chat's browser, by id or label; null follows the
  // account's default again. Only this chat changes, and nothing already sent
  // to a browser moves.
  setChatSessionBrowser: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/browser",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ browserId: z.string().min(1).max(200).nullable() }),
    responses: { [Status.OK]: userBrowserSchema },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  sendChatSessionMessage: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/messages",
    params: z.object({ sessionId: z.string() }),
    body: chatMessagePayloadSchema,
    responses: {
      [Status.OK]: z.object({
        delivery: z.enum(["immediate", "queued"]),
        execution: z.enum(["started", "starting", "blocked", "queued", "steered", "forced", "quiet"]),
        // Why a blocked message waits, for example tool calls whose replay needs confirmation.
        blocker: sessionMessageBlockerSchema.optional(),
        optimisticResponseId: z.string(),
        error: z.string().optional(),
        acceptedResponse: z
          .object({
            node: conversationNodeSchema,
            optimisticResponseId: z.string(),
            conversationRevision: z.number().int().nonnegative(),
            conversationHead: z.string().optional(),
          })
          .optional(),
        queuedMessages: z.array(queuedMessageSchema),
        queueVersion: queueVersionSchema,
        agentRunning: z.boolean(),
        status: agentStatusSchema,
        statusVersion: z.number().int().nonnegative(),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, z.object({ error: z.string(), code: z.string().optional() })]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  getChatSessionBranchAt: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/conversation/branch-at",
    params: z.object({ sessionId: z.string() }),
    query: z.object({ nodeId: z.string().min(1).optional() }),
    responses: {
      [Status.OK]: z.discriminatedUnion("applicable", [
        z.object({ applicable: z.literal(false) }),
        z.object({
          applicable: z.literal(true),
          currentBranch: z.string(),
          nodeBranch: z.string(),
          differs: z.boolean(),
          branchStatus: z.enum(["live", "archived", "archiving", "deleting", "deleted"]),
        }),
      ]),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  moveChatSessionHead: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/conversation/head",
    params: z.object({ sessionId: z.string() }),
    query: chatWindowQuerySchema,
    // A rollback says what becomes of the subagents started after the node and whether the conversation switches
    // back to the branch it was on there, when those are choices.
    body: z.object({ nodeId: z.string().min(1), choices: continueChoicesSchema.pick({ subagents: true, subagentSessionIds: true, branch: true, confirmPendingToolReplay: true }).optional() }).strict(),
    responses: {
      [Status.OK]: chatSessionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, z.object({ error: z.string() })]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Erases a message, a tool call or a fold of tool calls from the chat. It can't be undone.
  deleteFromChatSession: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/conversation/delete",
    params: z.object({ sessionId: z.string() }),
    query: chatWindowQuerySchema,
    body: chatDeletionSchema,
    responses: {
      [Status.OK]: chatSessionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  forkChatSession: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/conversation/fork",
    params: z.object({ sessionId: z.string() }),
    query: chatWindowQuerySchema,
    // Without `nodeId`, the fork copies the conversation up to its current head
    // (the chat menu's Fork conversation).
    body: z.object({ nodeId: z.string().min(1).optional(), name: z.string().trim().min(1).optional(), branchName: z.string().min(1).max(255).optional() }),
    responses: {
      [Status.Created]: z.object({
        sessionId: z.string(),
        forkedFromNodeId: z.string(),
        copiedNodeCount: z.number().int().nonnegative(),
        session: chatSessionSchema,
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  stopChatSession: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/stop",
    params: z.object({ sessionId: z.string() }),
    // `inputId` makes a retry the same Stop. `reason`, the user's own words
    // for stopping one subagent from its chat, reaches the agent that
    // started it with the subagent's stop notice; agent credentials can't give one.
    // `subagents` and `parent` say whether its working subagents stop too and
    // whether the agent that started it is told, where those are choices:
    // one left open is refused, 409
    // `stop_choice_required`.
    body: z.object({
      inputId: z.string().min(1).max(200).optional(),
      reason: z.string().max(STOP_REASON_MAX_CHARS).optional(),
      subagents: subagentChoiceSchema.optional(),
      parent: parentChoiceSchema.optional(),
    }).strict(),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: stopChoiceRefusalSchema,
    },
  },
  // What a Stop of this chat asks: its
  // working subagents, the agent that started it, the job's main chat.
  getChatSessionStopChoices: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/stop-choices",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: stopChoicePlanSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // What continuing this chat with `input` asks: the sessions stopped together
  // with it, and for an edit or a rollback to `node` (empty: a new root branch)
  // the subagents started after it and the branch it was on there.
  getChatSessionContinueChoices: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/continue-choices",
    params: z.object({ sessionId: z.string() }),
    query: z.object({ input: continueInputSchema.optional(), node: z.string().optional() }),
    responses: {
      [Status.OK]: continueChoicePlanSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // The job a chat belongs to: its conversation as Latest groups it,
  // the main chat first (`rootSessionId`) and then all of its visible
  // subagents at any depth, in launch order, whichever projects they work in.
  // The chat's page reads its name, status, parent and subagents from it, and a
  // subagent's Stop offers to stop all of them, or only this chat and its own
  // subagents. `activeAt` is each one's own latest activity, as in
  // `getProjectChats`.
  getChatSessionJob: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/job",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: z.object({ rootSessionId: z.string(), sessions: z.array(chatSessionSummarySchema.extend({ activeAt: z.string(), teamChat: teamChatRowSchema.optional() })) }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  resumeChatSession: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/resume",
    params: z.object({ sessionId: z.string() }),
    // A conversation that ends with tool calls without a result runs them
    // again on resume; unless every one is wait or switch_worker, the request
    // must confirm that. `selection` and `workerLabel` choose the model
    // and the worker the conversation continues on; omitted, it keeps
    // its own. Neither goes with a recovery decision, nor while messages are
    // queued: those run on the model and worker each names.
    // `choices.group` says whether the sessions stopped together with it
    // continue too: `all` does what
    // Cascade resume did, with `selection` for every session (Switch all).
    body: z.object({ inputId: z.string().min(1).max(200).optional(), recovery: chatRecoveryRequestSchema.optional(),
      confirmPendingToolReplay: z.literal(true).optional(), selection: modelSelectionSchema.optional(),
      workerLabel: messageWorkerLabelSchema.optional(), choices: continueChoicesSchema.pick({ group: true, groupSessionIds: true, confirmPendingToolReplay: true }).optional() }).strict(),
    responses: {
      [Status.OK]: z.object({ success: z.boolean(), group: cascadeResumeResultSchema.optional() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, z.object({ error: z.string() })]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Asks the session to compact its context now or at its next settled tool
  // boundary, with optional instructions for the summary: the web app's
  // route, for a person's browser session (r5dctl's is r5dctlSessionCompact).
  // `inputId` makes a retry the same request. A refusal answers 409 with one
  // of COMPACTION_REFUSAL_CODES as its code.
  compactChatSession: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/compact",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ inputId: z.string().min(1).max(200).optional(), instructions: compactionInstructionsSchema }).strict(),
    responses: {
      [Status.OK]: sessionCompactionReceiptSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Mute chat: nothing of the chat and its sub-agents reaches its owner by email or on their phones. In the app only.
  setChatSessionMute: {
    type: "standard",
    method: "PUT",
    path: "/sessions/:sessionId/mute",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ muted: z.boolean() }).strict(),
    responses: {
      [Status.OK]: z.object({ muted: z.boolean(), revision: z.number().int().nonnegative() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Reads one agent notification (`send_notification`) of a conversation owned
  // by the caller, so opening a link from an email or phone push can show the
  // full notification text in a modal over the conversation.
  getSessionAgentNotification: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/notifications/:notificationId",
    params: z.object({
      sessionId: z.string().min(1).max(200),
      notificationId: z.string().min(1).max(200),
    }),
    responses: {
      [Status.OK]: sessionAgentNotificationSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // The tracker items a session works on (shared/work-items.ts), which its
  // header and the session lists show as badges: listed, added by URL (a URL
  // the session has already gets the new attributes, in place) and removed by
  // URL. A session has at most MAX_WORK_ITEMS. The user and their agents
  // change the items of any of the user's sessions.
  listSessionWorkItems: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/work-items",
    params: z.object({ sessionId: z.string() }),
    responses: { [Status.OK]: sessionWorkItemsSchema },
    errorResponses: sessionWorkItemsErrorResponses,
  },
  addSessionWorkItem: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/work-items",
    params: z.object({ sessionId: z.string() }),
    // Without a `label` the item is labelled from its URL by the account's host
    // rules (`labelWorkItem`): a GitLab merge request is `group/repo!12`, `!12`.
    body: workItemInputSchema,
    // `replaced`: the session had an item with this URL, which now has these attributes.
    responses: { [Status.OK]: sessionWorkItemsSchema.extend({ replaced: z.boolean() }) },
    errorResponses: sessionWorkItemsErrorResponses,
  },
  removeSessionWorkItem: {
    type: "standard",
    method: "DELETE",
    path: "/sessions/:sessionId/work-items",
    params: z.object({ sessionId: z.string() }),
    query: z.object({ url: z.string().trim().min(1).max(MAX_WORK_ITEM_URL_CHARS) }),
    // `removed`: false when the session had no item with this URL.
    responses: { [Status.OK]: sessionWorkItemsSchema.extend({ removed: z.boolean() }) },
    errorResponses: sessionWorkItemsErrorResponses,
  },
  // Detaches a subagent from the session that started it: it becomes a
  // top-level conversation, whose turns and questions no longer reach that
  // session, and session lists show it as one. The chat menu's Detach from
  // parent… and `r5dctl session detach`: the user's credentials and their
  // agents' alike. A retry answers `changed: false`; a conversation that
  // was never a subagent is 409 `not_a_subagent`.
  detachChatSession: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/detach",
    params: z.object({ sessionId: z.string() }),
    body: z.object({}).strict(),
    responses: { [Status.OK]: sessionDetachSchema },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // The agent context of a conversation: what the model request `step`
  // (the session's `contextStepId`) was made of, or the first request of the
  // fresh context of the reset `reset` (the session's `contextResetId`), as
  // the reset recorded it.
  getChatSessionContext: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/context",
    params: z.object({ sessionId: z.string() }),
    query: contextTargetQuerySchema,
    responses: {
      [Status.OK]: contextViewSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The text or tool definitions of one part of that request (`step` or `reset`, one of them).
  getChatSessionContextPart: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/context/parts/:partId",
    params: z.object({ sessionId: z.string(), partId: z.string() }),
    query: contextTargetQuerySchema,
    responses: {
      [Status.OK]: contextPartSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // What the first model request of a new conversation in a project's branch,
  // or of a workspace chat (neither given), would hold, for New Chat and
  // the launch dialog. Browser sessions only.
  getContextPreview: {
    type: "standard",
    method: "GET",
    path: "/context/preview",
    query: contextPreviewQuerySchema,
    responses: {
      [Status.OK]: contextPreviewSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The text or tool definitions of one part of that preview.
  getContextPreviewPart: {
    type: "standard",
    method: "GET",
    path: "/context/preview/parts/:partId",
    params: z.object({ partId: z.string() }),
    query: contextPreviewQuerySchema,
    responses: {
      [Status.OK]: contextPartSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  deleteQueuedChatMessage: {
    type: "standard",
    method: "DELETE",
    path: "/sessions/:sessionId/queue/:queueId",
    params: z.object({ sessionId: z.string(), queueId: z.string() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  editQueuedChatMessage: {
    type: "standard",
    method: "PATCH",
    path: "/sessions/:sessionId/queue/:queueId",
    params: z.object({ sessionId: z.string(), queueId: z.string() }),
    body: z
      .object({ message: z.string().optional(), delivery: messageDeliverySchema.optional() })
      .refine((update) => update.message !== undefined || update.delivery !== undefined, "Provide message text or delivery"),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  sendQueuedChatMessageNow: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/queue/:queueId/send-now",
    params: z.object({ sessionId: z.string(), queueId: z.string() }),
    // Sent now, it continues a stopped chat: whether the sessions stopped together with it continue too.
    body: z.object({ choices: continueChoicesSchema.pick({ group: true, groupSessionIds: true, confirmPendingToolReplay: true }).optional() }).strict(),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Hold a queued message while its editor is open, or renew the hold (shared/queued-message-hold.ts): the agent
  // receives neither it nor the Queue and Steer messages queued after it until the hold is released or lapses.
  holdQueuedChatMessage: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/queue/:queueId/hold",
    params: z.object({ sessionId: z.string(), queueId: z.string() }),
    responses: {
      [Status.OK]: z.object({ heldUntil: z.string().datetime(), expiresInMs: z.number().int().positive() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // Release that hold (the editor closed without saving); nothing to release is a success.
  releaseQueuedChatMessage: {
    type: "standard",
    method: "DELETE",
    path: "/sessions/:sessionId/queue/:queueId/hold",
    params: z.object({ sessionId: z.string(), queueId: z.string() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Move a queued message right before another queued message, or last (`before: null`): its place in the delivery
  // order. Answers with the session, as an edit does.
  moveQueuedChatMessage: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/queue/:queueId/move",
    params: z.object({ sessionId: z.string(), queueId: z.string() }),
    body: queuedMessageMoveSchema,
    responses: {
      [Status.OK]: chatSessionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },

  // Project chat sessions
  // Recent conversations, Latest in the sidebar: `limit` counts main
  // sessions, ordered by the newest agent activity in their subagent family
  // (created, a message accepted or a run ended). Each is followed by all of
  // its visible subagents (any depth), so a family is never split across
  // pages. `filter` keeps the conversations whose main chat matches it, in
  // the language of shared/chat-filter.ts (text in the title,
  // unseen/seen, draft, asking, running, waiting, stopped, the branch's pull
  // request, the project, the branch, when it was active or created, not, and,
  // or, parentheses); an invalid one is a 400. `today`, an ISO time, is when
  // the user's day began, for the filter's `today`; by default the day in UTC.
  // `keep`, a chat ID, lists that
  // chat's conversation even when it no longer matches, so the chat open on
  // screen stays in a list filtered by what the user has seen, by drafts or
  // by what the agents do.
  getRecentChats: {
    type: "standard",
    method: "GET",
    path: "/chats/recent",
    query: z.object({
      limit: z.coerce.number().int().min(1).max(1000).default(50),
      filter: z.string().max(CHAT_FILTER_MAX_LENGTH).optional(),
      today: z.string().datetime({ offset: true }).optional(),
      keep: z.string().min(1).max(100).optional(),
    }),
    responses: { [Status.OK]: z.array(chatSessionSummarySchema) },
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }) },
  },
  // The sidebar's list: the user's
  // conversations and their teammates' shared ones on the same repositories,
  // by latest activity (`order=activity`, Latest's order), creation or name,
  // and by status first for the grouping by status (`statusFirst`).
  //
  // - `open` pages per group: `<group>:<n>` with the group's key
  //   (`groups[].key`: a project's ID, `workspace` for the workspace chats,
  //   `repo:<repository key>` for a team project, `folder:<folder ID>` for a
  //   folder of the user's sidebar, `section:<section ID>` for a section of
  //   the request) URI-encoded, `*` for every group not
  //   named, comma-separated; each group lists its first n conversations
  //   (`groups[].roots`).
  // - `byBranch=true` (the grouping by branch) pages a project, and a team
  //   project, by branch: its first `branches` branches (`<group>:<n>`, `*`
  //   for every group not named), the most recently active first, each with
  //   its first n conversations, n being the group's `open` count or the
  //   branch's own in `branchOpen` (`<group>:<n>:<branch>`, the branch's name
  //   URI-encoded too); `groups[].branches` says which, with their totals.
  //   The workspace chats, which have no branches, and a folder's chats page
  //   as `open` says.
  // - `limit` pages the whole list (`roots`), for the groupings without
  //   project rows. Both may be given.
  // - `whose`: `all` (the default), `mine`, or `team:<slug>`, that team's
  //   other members' sessions shared with it. `all` leaves out what the user
  //   reads only through teams they hid its project for (getTeamSidebar);
  //   `team:<slug>` shows all of that team's projects.
  // - `filter`: Latest's filter language (shared/chat-filter.ts). A
  //   teammate's session matches by what the list shows of it, `project:` by
  //   the name of the project it is listed in, a team project's also by its
  //   repository (`acme/api`, `github.com/acme/api`); never `unseen` or
  //   `draft`, which are the owner's. `today`, an ISO time: when the user's day began,
  //   for `today` in the filter and in the sections' rules; by default the
  //   day in UTC.
  // - `search`: words, at most eight, each of which must be found, ignoring
  //   case, in a conversation's names in the list: its main chat's, its
  //   project's or that one's repository's, and those of the folder it is in
  //   and of what the folder is in. It narrows the list with `filter`. A
  //   folder or a project the words find by its own names, or by those of what
  //   it is in, is `groups[].found`: it lists its first five conversations
  //   unless `open` names it, and is among the groups without a conversation
  //   too. In every group the conversations whose main chat's name has all of
  //   the words come first.
  // - `sections`: the sections the list is laid out in, as JSON
  //   (`formatSections`, shared/sidebar-sections.ts):
  //   `{"sections": [{"id", "rule"}], "rest": "project" | "time" | null}`, at
  //   most 12, each with an ID of its own and a rule in the filter's language.
  //   A conversation is in the first section whose rule it fits, evaluated for
  //   all of it as the filter is, and in no other group. One that fits none
  //   stays in its folder or project (`rest` `project`), is in one list with
  //   the others (`time`), or isn't in the list (null; a pinned one,
  //   `include`, is returned all the same). Everything else goes by these
  //   groups; `filter`, `whose`, `within` and `order` work as without them.
  //   Sections that don't read are a 400 that says which and why, and so are
  //   sections with `byBranch`.
  // - `kept`: the section the open chat, `keep`'s first, was in: it stays
  //   there, and counts there, also once it no longer fits, or fits one before
  //   it. `rest`: with the conversations no rule fits. Without it, or where
  //   the request has no such section, the chat goes where it fits. With it
  //   `keep`'s first may be a teammate's. `~done`: with those that are done.
  // - `done=true`: the conversations that are done are a group of their own,
  //   `done`, the last one, and in no other: whatever section, folder or
  //   project they would be in. The open chat, `keep`'s first, is in it only
  //   with `kept` `~done`; without, it stays where it would be otherwise.
  // - `keep`: sessions whose conversations stay listed in their groups beyond
  //   the page (comma-separated, at most two: the open chat and the one open
  //   before it), as for `getRecentChats`; `moved`: the conversations put in
  //   another group lately (comma-separated, at most 100), which stay listed
  //   there beyond the page; `include`: session IDs
  //   (comma-separated, the pins) whose conversations are returned in
  //   `sessions` whatever the paging.
  // - `within`: only what a folder of the user's sidebar holds, with the
  //   folders and the projects in it. The counts stay those of everything.
  getSessionList: {
    type: "standard",
    method: "GET",
    path: "/chats/list",
    query: z.object({
      open: z.string().max(20_000).optional(),
      byBranch: z.enum(["true", "false"]).optional(),
      branches: z.string().max(20_000).optional(),
      branchOpen: z.string().max(20_000).optional(),
      limit: z.coerce.number().int().min(0).max(1000).optional(),
      order: z.enum(["activity", "created", "name"]).default("activity"),
      statusFirst: z.enum(["true", "false"]).optional(),
      whose: z.string().max(200).optional(),
      filter: z.string().max(CHAT_FILTER_MAX_LENGTH).optional(),
      today: z.string().datetime({ offset: true }).optional(),
      search: z.string().max(SESSION_TABLE_SEARCH_MAX_LENGTH).optional(),
      sections: z.string().max(SECTIONS_MAX_LENGTH).optional(),
      kept: z.string().max(SECTION_ID_MAX_LENGTH).optional(),
      done: z.enum(["true", "false"]).optional(),
      keep: z.string().min(1).max(200).optional(),
      moved: z.string().max(10_000).optional(),
      include: z.string().max(20_000).optional(),
      within: z.string().max(100).optional(),
    }),
    responses: { [Status.OK]: sessionListSchema },
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }) },
  },
  // Archiving sessions. Each names sessions (a sub-agent stands for its conversation),
  // at most 100, and answers for each one asked about. What archiving would do, changing nothing:
  previewSessionArchives: {
    type: "standard",
    method: "POST",
    path: "/chats/archives/preview",
    body: sessionArchiveRequestSchema,
    responses: { [Status.OK]: z.object({ previews: z.array(sessionArchivePreviewSchema) }) },
    errorResponses: sessionArchiveErrorResponses,
  },
  // Archives the conversations at rest at once; one at work only with `stop` ("Stop and archive"), else its answer
  // is its preview and nothing changes. An agent never archives its own conversation.
  archiveSessions: {
    type: "standard",
    method: "POST",
    path: "/chats/archives",
    body: sessionArchiveRequestSchema.extend({ stop: z.boolean().optional() }),
    responses: { [Status.OK]: z.object({ results: z.array(sessionArchiveResultSchema) }) },
    errorResponses: sessionArchiveErrorResponses,
  },
  unarchiveSessions: {
    type: "standard",
    method: "POST",
    path: "/chats/archives/restore",
    body: sessionArchiveRequestSchema,
    responses: { [Status.OK]: z.object({ results: z.array(sessionUnarchiveResultSchema) }) },
    errorResponses: sessionArchiveErrorResponses,
  },
  // The Archived page's Sessions: the user's archived conversations, the newest archive first (at most 1,000;
  // `total` counts them all), a project's with `project`, and the suggestions; `teammates`, teammates' conversations
  // archived for the user, by their own choice or by their teams (a project's with
  // `project`, by the user's project for their repository). The user's own sessions a team archived are never there:
  // they never left the user's lists.
  getArchivedSessions: {
    type: "standard",
    method: "GET",
    path: "/chats/archives",
    query: z.object({ project: z.string().min(1).max(100).optional() }),
    responses: {
      [Status.OK]: z.object({
        sessions: z.array(archivedSessionSchema), total: z.number().int().nonnegative(), suggestions: archiveSuggestionsSchema,
        teammates: z.array(archivedTeammateSessionSchema),
      }),
    },
    errorResponses: sessionArchiveErrorResponses,
  },
  // The session table (shared/session-table.ts): the user's sessions
  // and their teammates' shared ones on the user's repositories, filed under
  // each session's own project, as a tree (a session's row under its
  // parent's where that is in the table's scope), a page of top-level rows
  // at a time in the order of one column; each group's rows in the same
  // order.
  //
  // - `project`: a project's sessions (its Sessions page); without it every
  //   live project's and the workspace chats (All sessions).
  // - `kind`: `all` (the default, the tree) or `sub` (every sub-agent, a
  //   flat list); `whose` as for `getSessionList`.
  // - `search`: words each found in a session's name, its branch
  //   or, without `project`, its project's name or slug.
  // - `filter`: the filter's JSON (`formatSessionTableFilter`): conditions
  //   all or any of which match; an invalid one is a 400. A teammate's
  //   session never matches unseen or a draft, which are its owner's.
  //   `parent` (a sub-agent at any depth of one of the sessions) and
  //   `family` (one of the sessions or such a sub-agent) name sessions by
  //   ID; `named` answers what those are called. The page's address takes
  //   the same parameters (the table's links, src/app/sessions/table-link.ts).
  //   While a search or a filter is on, the tree holds the matches and the
  //   sessions above them, and every group with matches is open.
  // - `sort` (`activity`, `created`, `name`, `status`, `project`, `branch`)
  //   and `direction` (by default the latest first for times, else from A);
  //   `activity` is a row's subtree's latest; `limit`, the page's size in
  //   top-level rows.
  // - `open`: the open groups, by the first characters of their session's
  //   ID, `<prefix>` or `<prefix>:<count>` (how many rows the group lists, by
  //   default its first page), comma-separated (`formatSessionTableOpen`);
  //   `deep`: every group open, at any depth (Expand all).
  getSessionTable: {
    type: "standard",
    method: "GET",
    path: "/chats/table",
    query: z.object({
      project: z.string().min(1).max(100).optional(),
      kind: z.enum(SESSION_TABLE_KINDS).default("all"),
      whose: z.string().max(200).optional(),
      search: z.string().max(SESSION_TABLE_SEARCH_MAX_LENGTH).optional(),
      filter: z.string().max(SESSION_TABLE_FILTER_MAX_LENGTH).optional(),
      sort: z.enum(SESSION_TABLE_SORTS).default("activity"),
      direction: z.enum(["asc", "desc"]).optional(),
      limit: z.coerce.number().int().min(1).max(1000).default(50),
      open: z.string().max(SESSION_TABLE_OPEN_MAX_LENGTH).optional(),
      deep: z.enum(["true", "false"]).optional(),
    }),
    responses: { [Status.OK]: sessionTableSchema },
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }) },
  },
  // One group of the session table, as the page opens it (or lists more of
  // it): `group` the row (`own:<session>` or `teammate:<session>`), `count`
  // how many of its rows (by default its first page), the table's other
  // parameters as for `getSessionTable` (`deep`: every level under it). It
  // reads only the group's sessions.
  getSessionTableGroup: {
    type: "standard",
    method: "GET",
    path: "/chats/table/group",
    query: z.object({
      project: z.string().min(1).max(100).optional(),
      whose: z.string().max(200).optional(),
      search: z.string().max(SESSION_TABLE_SEARCH_MAX_LENGTH).optional(),
      filter: z.string().max(SESSION_TABLE_FILTER_MAX_LENGTH).optional(),
      sort: z.enum(SESSION_TABLE_SORTS).default("activity"),
      direction: z.enum(["asc", "desc"]).optional(),
      open: z.string().max(SESSION_TABLE_OPEN_MAX_LENGTH).optional(),
      deep: z.enum(["true", "false"]).optional(),
      group: z.string().min(1).max(120),
      count: z.coerce.number().int().min(1).max(1000).optional(),
    }),
    responses: { [Status.OK]: sessionTableGroupSchema },
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }) },
  },
  // The session table's timeline: the runs of every session under the
  // top-level rows `roots` names (`own:<session>` or `teammate:<session>`,
  // comma-separated, at most 60) in the table's scope (`project`), down to
  // `depth` levels under them (every level without it; 0 for the sessions
  // named alone, as the timeline in a chat's Details asks for the sessions it
  // draws), those in the range from `from` to `to` (epoch milliseconds), how
  // many runs each made and for how long, and when its latest run started or
  // ended. With `team` (a team the caller reads, by slug or ID; `depth` 0), a
  // teammate's sessions are read through that team, as its pages read them (a
  // share of the team covers each), wherever their repository is; one no share
  // of it covers is left out.
  getSessionTableRuns: {
    type: "standard",
    method: "GET",
    path: "/chats/table/runs",
    query: z.object({
      project: z.string().min(1).max(100).optional(),
      roots: z.string().min(1).max(8000),
      from: z.coerce.number().int().nonnegative(),
      to: z.coerce.number().int().nonnegative(),
      depth: z.coerce.number().int().min(0).max(32).optional(),
      team: z.string().min(1).max(100).optional(),
    }),
    responses: { [Status.OK]: sessionTableRunsSchema },
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }) },
  },
  // What pointing at a run of the timeline shows: the runs of one session
  // (`session`, `own:<session>` or `teammate:<session>`, a teammate's read
  // where a share of one of the caller's teams covers it) that started from
  // `from` to `to` (epoch milliseconds; `to` absent: now), the earliest
  // first, at most SESSION_TIMELINE_EVENT_RUNS_MAX, each with the inputs it
  // took (at most SESSION_TIMELINE_RUN_EVENTS_MAX): the prompt, message,
  // answer or notice that started it, then what reached it while it ran.
  getSessionTableRunEvents: {
    type: "standard",
    method: "GET",
    path: "/chats/table/runs/events",
    query: z.object({
      session: z.string().min(1).max(120),
      from: z.coerce.number().int().nonnegative(),
      to: z.coerce.number().int().nonnegative().optional(),
    }),
    responses: { [Status.OK]: sessionTableRunEventsSchema },
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }), [Status.NotFound]: z.object({ error: z.string() }) },
  },
  // What pointing at a wait of the timeline shows: the wait of one session
  // (`session`, as for getSessionTableRunEvents) that started at `at` (epoch
  // milliseconds: the end of the run that ended waiting), the `wait` call
  // that ended that run, and the run that ended the wait, with what started
  // it.
  getSessionTableWait: {
    type: "standard",
    method: "GET",
    path: "/chats/table/runs/wait",
    query: z.object({
      session: z.string().min(1).max(120),
      at: z.coerce.number().int().nonnegative(),
    }),
    responses: { [Status.OK]: sessionTableWaitSchema },
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }), [Status.NotFound]: z.object({ error: z.string() }) },
  },
  // The user's unseen main chats, newest first: since they saw them, their
  // latest run failed, or finished an answer to a person or what its agent
  // marked as news; or they marked them unread. Not those they moved to Done.
  // `count` counts all of them; `sessions` lists at most 500, each with
  // its project (null: a workspace chat).
  getUnseenChats: {
    type: "standard",
    method: "GET",
    path: "/chats/unseen",
    responses: {
      [Status.OK]: z.object({
        count: z.number().int().nonnegative(),
        sessions: z.array(z.object({ id: z.string(), at: z.string().nullable(), projectId: z.string().nullable() })),
      }),
    },
  },
  // The chats the user started in the app, newest first: New Chat's list, the
  // same on each of their devices. Those from New Chat or a launch link (and
  // the setup checklist, which once started a first task), archived ones among
  // them, their own and those they started in a team's own account; not what
  // agents, schedules or `otti` started. `more`: there are more than `limit`.
  getStartedChats: {
    type: "standard",
    method: "GET",
    path: "/chats/started",
    query: z.object({ limit: z.coerce.number().int().min(1).max(STARTED_CHATS_MAX).default(STARTED_CHATS_SHOWN) }),
    responses: { [Status.OK]: z.object({ chats: z.array(startedChatSchema), more: z.boolean() }) },
  },
  // Dismiss chats from New Chat's list, on every device. The chats stay as
  // they are.
  dismissStartedChats: {
    type: "standard",
    method: "POST",
    path: "/chats/started/dismiss",
    body: z.object({ sessionIds: z.array(z.string().min(1)).min(1).max(100) }),
    responses: { [Status.OK]: z.object({ success: z.boolean() }) },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }) },
  },
  // Mark chats seen (opened, Mark as read) or unread (Mark as unread), one or
  // a selection of them.
  updateChatsSeen: {
    type: "standard",
    method: "POST",
    path: "/chats/seen",
    body: z.object({ sessionIds: z.array(z.string().min(1)).min(1).max(1000), seen: z.boolean() }),
    responses: { [Status.OK]: z.object({ success: z.boolean() }) },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }) },
  },
  // Mark all as seen: every chat of the user's that is unseen now, or
  // every one of a project's (`projectId`, its ID or slug), is seen; `count`
  // says how many. A chat whose run ends afterwards is unseen again.
  markAllChatsSeen: {
    type: "standard",
    method: "POST",
    path: "/chats/seen/all",
    body: z.object({ projectId: z.string().min(1).max(200).optional() }),
    responses: { [Status.OK]: z.object({ success: z.boolean(), count: z.number().int().nonnegative() }) },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // What the user has to do, everywhere: the entries that are due, the latest place first (the newest, where no agent ordered
  // them), then the snoozed ones, the next to come back first. `count`: how many are due, also beyond what `entries` lists.
  // `plain`: their words without their Markdown, for what shows plain text, such as the desktop app's menu.
  getTodos: {
    type: "standard",
    method: "GET",
    path: "/todos",
    query: z.object({ plain: z.literal("true").optional() }),
    responses: { [Status.OK]: z.object({ entries: z.array(todoEntrySchema), count: z.number().int().nonnegative() }) },
  },
  // Tick entries off. Where an agent waits to go on after a to-do, it is told in the user's name, unless `tell` is false; where
  // it can't be, the to-do stays (`refused`). A chat's own entry is only put aside: what it asks stays open in the chat.
  finishTodos: {
    type: "standard",
    method: "POST",
    path: "/todos/done",
    body: z.object({ ids: todoIds, tell: z.boolean().optional() }),
    responses: todoOutcomes,
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // Delete to-dos: they leave the list without being done, and nothing is sent to their agents. An agent hears of it with the
  // user's next message, or when it looks at the list itself. What a chat asks by itself is no to-do (`gone`).
  deleteTodos: {
    type: "standard",
    method: "POST",
    path: "/todos/delete",
    body: z.object({ ids: todoIds }),
    responses: todoOutcomes,
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // Put entries back that were ticked off or deleted. What the agent was told of a tick is taken back too, as long as it hasn't
  // read it.
  reopenTodos: {
    type: "standard",
    method: "POST",
    path: "/todos/undo",
    body: z.object({ ids: todoIds }),
    responses: todoOutcomes,
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // Reply to a to-do: its agent gets the message in the user's name, with the to-do quoted, and works on it at once. The to-do
  // stays on the list. `requestId`: the same one again is the same message.
  replyToTodo: {
    type: "standard",
    method: "POST",
    path: "/todos/reply",
    body: z.object({ id: z.string().min(1).max(300), message: z.string().trim().min(1), requestId: z.string().uuid() }),
    responses: { [Status.OK]: z.object({ result: todoOutcomeSchema }) },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // Snooze entries until a time in the next year, or bring snoozed ones back now (null).
  snoozeTodos: {
    type: "standard",
    method: "POST",
    path: "/todos/snooze",
    body: z.object({ ids: todoIds, until: z.string().datetime({ offset: true }).nullable() }),
    responses: todoOutcomes,
    errorResponses: { [Status.BadRequest]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // Move chats to Done, which ticks off what is left to do in them, or bring them back: one that is done stands with the others
  // at the foot of the sidebar's list until something new reaches it. `listed` brings one back, and nothing but that moves it
  // again; `undo` takes the last such choice back. It stops nothing: one at work isn't moved (`at_work`).
  moveChats: {
    type: "standard",
    method: "POST",
    path: "/chats/done",
    body: z.object({ sessionIds: z.array(z.string().min(1)).min(1).max(1000), to: z.enum(["done", "listed", "undo"]) }),
    responses: { [Status.OK]: z.object({ results: z.array(chatMoveOutcomeSchema) }) },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // The account's phone app devices, for Settings → Notifications: each with its
  // switches and whether it gets pushes now (`silence`), and whether this installation sends pushes at all.
  listPushDevices: {
    type: "standard",
    method: "GET",
    path: "/push/devices",
    responses: { [Status.OK]: z.object({ devices: z.array(pushDeviceSchema), push: z.object({ available: z.boolean() }) }) },
  },
  // Change a device's switches; those not named keep their values. In the browser only.
  updatePushDevice: {
    type: "standard",
    method: "PATCH",
    path: "/push/devices/:deviceId",
    params: z.object({ deviceId: z.string() }),
    body: z.object({ settings: pushDeviceSettingsSchema.partial() }).strict(),
    responses: { [Status.OK]: z.object({ device: pushDeviceSchema }) },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // Remove a device: its app is signed out (the credential it signed in with is revoked) and gets nothing more. In
  // the browser only.
  deletePushDevice: {
    type: "standard",
    method: "DELETE",
    path: "/push/devices/:deviceId",
    params: z.object({ deviceId: z.string() }),
    responses: { [Status.OK]: z.object({ success: z.boolean() }) },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }) },
  },
  // The project's chats, followed by the chats in other projects that its
  // conversations reach: the direct subagents of its chats, and the
  // chats that started its chats. Their `target` names their own project;
  // `activeAt` is each one's own latest activity (Latest's order: its
  // creation, its latest run's start or end, its latest message).
  getProjectChats: {
    type: "standard",
    method: "GET",
    path: "/projects/:id/chats",
    params: z.object({ id: z.string() }),
    responses: {
      // `done`: a main chat of the user's that is done, as the sidebar's list says it.
      [Status.OK]: z.array(chatSessionSummarySchema.extend({ branchId: z.string().nullable(), activeAt: z.string(), teamChat: teamChatRowSchema.optional(), done: z.literal(true).optional() })),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  getWorkspaceSessions: {
    type: "standard",
    method: "GET",
    path: "/workspace/sessions",
    responses: {
      [Status.OK]: z.array(chatSessionSummarySchema),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The maintenance pause affecting the signed-in account,
  // for the app-wide banner; null when there is none for this account.
  // `restore`: the latest restore that discarded work of the account,
  // shown for 7 days
  // unless it is dismissed; null when there is none.
  getMaintenanceStatus: {
    type: "standard",
    method: "GET",
    path: "/maintenance",
    responses: {
      [Status.OK]: z.object({ maintenance: maintenanceViewSchema.nullable(), restore: restoreNoticeViewSchema.nullable() }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // Dismisses the signed-in account's restore notice: the banner no longer
  // shows it. Dismissing it again changes nothing.
  dismissRestoreNotice: {
    type: "standard",
    method: "POST",
    path: "/maintenance/restores/:restoreId/dismiss",
    params: z.object({ restoreId: z.string().min(1).max(200) }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ dismissed: z.literal(true) }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // The account's active workspace remediations, newest first.
  getWorkspaceRemediationStatus: {
    type: "standard",
    method: "GET",
    path: "/workspace/remediation",
    responses: {
      [Status.OK]: z.object({ incidents: z.array(workspaceIncidentSchema) }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // A workspace chat: a conversation in the account's workspace, in no project. New Chat's queue creates one under
  // its entry's id (`id`: repeating the request finds the same chat), with the worker and browser chosen for it, as
  // createProjectSession does for a project's.
  createWorkspaceSession: {
    type: "standard",
    method: "POST",
    path: "/workspace/sessions",
    body: z.object({
      id: z.string().uuid().optional(),
      name: z.string().trim().min(1).optional(),
      workerLabel: z.string().trim().min(1).optional(),
      // The browser the chat uses, by id or label; without it, the account's default.
      browserId: z.string().min(1).max(200).optional(),
      // The folder of the user's sidebar the chat starts in. One gone meanwhile is left out.
      folderId: z.string().max(100).optional(),
      // The message the chat is created for: its draft from the start, sent at once when it has no files to upload.
      first: firstMessageSchema.optional(),
    }),
    responses: {
      [Status.Created]: z.object({
        id: z.string(),
        name: z.string().nullable(),
        target: sessionTargetSchema,
        execution: sessionExecutionSchema.optional(),
        createdAt: z.string(),
        updatedAt: z.string(),
        // What became of `first`.
        first: firstMessageOutcomeSchema.optional(),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  createProjectSession: {
    type: "standard",
    method: "POST",
    path: "/projects/:id/sessions",
    params: z.object({ id: z.string() }),
    body: z.object({
      id: z.string().uuid().optional(),
      workerLabel: z.string().trim().min(1).optional(),
      // The browser the chat uses, by id or label; without it, the account's default.
      browserId: z.string().min(1).max(200).optional(),
      name: z.string().optional(),
      branchName: z.string(), // Git branch for this session (default: "main")
      // The folder of the user's sidebar the chat starts in. One gone meanwhile, or in another project, is left out.
      folderId: z.string().max(100).optional(),
      // The message the chat is created for: its draft from the start, sent at once when it has no files to upload.
      first: firstMessageSchema.optional(),
      // A session started from a launch link: the tracker items it works on, by what
      // identifies them (a snapshot stays in the dialog), and a read-only share with one of the caller's teams,
      // added with the session. A session with work items and no name is named after them.
      launch: z.object({
        workItems: z.array(workItemSchema).max(MAX_WORK_ITEMS),
        share: z.object({ team: z.string().min(1).max(100), scope: shareScopeSchema }).optional(),
      }).optional(),
    }),
    responses: {
      [Status.Created]: z.object({
        id: z.string(),
        name: z.string().nullable(),
        target: sessionTargetSchema,
        branchName: z.string(), // Git branch this session operates on
        execution: sessionExecutionSchema.optional(),
        createdAt: z.string(),
        updatedAt: z.string(),
        // What became of `first`.
        first: firstMessageOutcomeSchema.optional(),
        // The launch's share wasn't added: its team shares as many sessions as it can without the Team plan. The line
        // that tells the user.
        notShared: z.string().optional(),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      // A launch's share that a credential asks waits for the account's owner (`approval`).
      [Status.Forbidden]: teamErrorSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  startBranchChatSession: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/branches/:branchName/sessions/start",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    body: z.object({
      prompt: z.string().trim().min(1),
      requestId: z.string().uuid().optional(),
      workerLabel: z.string().trim().min(1),
    }),
    responses: {
      [Status.Created]: z.object({
        sessionId: z.string(),
        session: chatSessionSchema,
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  deleteProjectSession: {
    type: "standard",
    method: "DELETE",
    path: "/sessions/:sessionId",
    params: z.object({ sessionId: z.string() }),
    // New Chat takes back a message on its way (`unsent`), and the chat it was for with it: only while the chat holds
    // nothing else. Without it a chat stays as long as its first message is on its way.
    query: z.object({ unsent: z.literal("true").optional() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // Device authorization + r5dctl platform APIs. An account credential's
  // scopes say what it may do: packages/r5d-api/src/credential-scopes.ts.
  authDeviceStart: {
    type: "standard",
    method: "POST",
    path: "/auth/device/start",
    body: z.object({
      deviceName: z.string().min(1).max(80),
      // The signing-in client and what it asks for; the person approving may
      // change it. A client that holds a credential of this environment sends
      // it as the bearer: approval then adds to it in place.
      client: credentialClientSchema.optional(),
      scopes: credentialScopesSchema.optional(),
      // `--pair`: the token of the page that showed the command. The
      // server refuses unknown fields, so it ships before clients send this.
      pairing: z.string().min(1).max(200).optional(),
    }),
    responses: {
      [Status.Created]: z.object({
        requestId: z.string(),
        deviceCode: z.string(),
        userCode: z.string(),
        verificationUri: z.string(),
        verificationUriComplete: z.string(),
        expiresAt: z.string(),
        intervalMs: z.number(),
        // A paired sign-in: only the page's account sees and decides it.
        paired: z.literal(true).optional(),
      }),
    },
    errorResponses: {
      // A pairing that expired, was never issued, or names other access.
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      // A pairing that already ran, a machine signed in to another account, or
      // access this server doesn't grant yet (`credential_scope_unavailable`:
      // Remote with secrets or Agent host before its contract step).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  authDevicePoll: {
    type: "standard",
    method: "POST",
    path: "/auth/device/poll/:requestId",
    params: z.object({ requestId: z.string() }),
    body: z.object({ deviceCode: z.string() }),
    responses: {
      [Status.OK]: z.discriminatedUnion("status", [
        z.object({
          status: z.literal("pending"),
          expiresAt: z.string(),
          intervalMs: z.number(),
        }),
        z.object({
          status: z.literal("approved"),
          // Absent for an upgrade in place: the machine keeps its credential.
          token: z.string().optional(),
          credentialId: z.string(),
          scopes: credentialScopesSchema.optional(),
          upgraded: z.literal(true).optional(),
        }),
        z.object({ status: z.literal("denied") }),
        z.object({ status: z.literal("expired") }),
        z.object({ status: z.literal("consumed") }),
      ]),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      // Granted access the database doesn't take yet (`credential_scope_unavailable`).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.TooManyRequests]: z.object({ error: z.string(), intervalMs: z.number() }),
    },
  },
  authDeviceVerify: {
    type: "standard",
    method: "POST",
    path: "/auth/device/verify",
    body: z.object({ userCode: z.string() }),
    responses: {
      [Status.OK]: z.object({
        requestId: z.string(),
        userCode: z.string(),
        deviceName: z.string(),
        expiresAt: z.string(),
        // Null from a client that predates scopes.
        client: credentialClientSchema.nullable(),
        requestedScopes: credentialScopesSchema.nullable(),
        // The machine's credential of yours this sign-in adds to.
        upgrade: credentialSummarySchema.nullable(),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  authDeviceApprove: {
    type: "standard",
    method: "POST",
    path: "/auth/device/approve",
    // The scopes the person approving grants.
    body: z.object({ userCode: z.string(), scopes: credentialScopesSchema.optional() }),
    responses: {
      [Status.OK]: z.object({ approved: z.literal(true) }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: guardedErrorSchema,
      // Access this server doesn't grant yet (`credential_scope_unavailable`).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  authDeviceDeny: {
    type: "standard",
    method: "POST",
    path: "/auth/device/deny",
    body: z.object({ userCode: z.string() }),
    responses: {
      [Status.OK]: z.object({ denied: z.literal(true) }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  // The desktop app's sign-in: one question in the browser on its computer,
  // and no code. `callback` is where the app waits for the answer, an address
  // on 127.0.0.1: the browser of whoever authorizes it takes half of the
  // device code there, so nobody else can collect the sign-in. The app polls
  // `authDevicePoll` with both halves (`<deviceCode>.<code>`). It gets Full
  // access; with `agents`, the coding agents on that computer get a sign-in of
  // their own along with it. The sign-in that the computer has already is
  // sent as the bearer and added to in place.
  authDesktopSignInStart: {
    type: "standard",
    method: "POST",
    path: "/auth/device/desktop",
    body: z.object({ deviceName: z.string().min(1).max(80), callback: z.string(), agents: z.boolean().optional() }),
    responses: {
      [Status.Created]: z.object({
        requestId: z.string(),
        deviceCode: z.string(),
        // The page that asks, which the app opens in the browser.
        url: z.string(),
        expiresAt: z.string(),
        // Absent where the server connects no agents yet.
        agents: z.object({ requestId: z.string(), deviceCode: z.string() }).optional(),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  // What its page shows, for a signed-in browser only: to any account while it
  // waits, then to the one that decided it.
  authDesktopSignInGet: {
    type: "standard",
    method: "GET",
    path: "/auth/device/desktop/:requestId",
    params: z.object({ requestId: z.string() }),
    responses: {
      [Status.OK]: z.object({
        requestId: z.string(),
        deviceName: z.string(),
        // Whether it signs in the coding agents on that computer too.
        agents: z.boolean(),
        // `approved`: the app has yet to collect it; `consumed`: it signed in.
        status: z.enum(["pending", "approved", "denied", "expired", "consumed"]),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Authorizes it: the browser then goes to `redirectTo`, the app's address
  // with the half of the code that completes the sign-in.
  authDesktopSignInApprove: {
    type: "standard",
    method: "POST",
    path: "/auth/device/desktop/:requestId/approve",
    params: z.object({ requestId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ redirectTo: z.string() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      // `recent_sign_in_required`: the browser session signs in again first.
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  authDesktopSignInDeny: {
    type: "standard",
    method: "POST",
    path: "/auth/device/desktop/:requestId/deny",
    params: z.object({ requestId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ redirectTo: z.string() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // A page's pairing: the one-time `--pair` token of the `auth`
  // command it shows, bound to the signed-in account and to the client and
  // access that command asks for (`remote`: `r5d-worker auth --remote`;
  // `secrets` too: `--remote --secrets`, Remote with secrets).
  authDevicePairingCreate: {
    type: "standard",
    method: "POST",
    path: "/auth/device/pairings",
    body: z.object({ client: pairableClientSchema, remote: z.boolean().optional(), secrets: z.boolean().optional() }),
    responses: {
      [Status.Created]: z.object({
        pairingId: z.string(),
        token: z.string(),
        client: pairableClientSchema,
        scopes: credentialScopesSchema,
        expiresAt: z.string(),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      // Access this server doesn't grant yet (`credential_scope_unavailable`).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  // The pairing as its page shows it: whether its command ran, and the
  // sign-in it started, whose code is among `choices` while it waits.
  authDevicePairingGet: {
    type: "standard",
    method: "GET",
    path: "/auth/device/pairings/:pairingId",
    params: z.object({ pairingId: z.string() }),
    responses: {
      [Status.OK]: z.object({
        pairingId: z.string(),
        client: pairableClientSchema,
        scopes: credentialScopesSchema,
        expiresAt: z.string(),
        // `reused`: the command ran twice, and both sign-ins were refused.
        state: z.enum(["waiting", "started", "reused"]),
        signIn: z
          .object({
            deviceName: z.string(),
            client: credentialClientSchema.nullable(),
            requestedScopes: credentialScopesSchema.nullable(),
            upgrade: credentialSummarySchema.nullable(),
            // `approved`: the machine has yet to collect it; `consumed`: it signed in.
            status: z.enum(["pending", "approved", "denied", "expired", "consumed"]),
            grantedScopes: credentialScopesSchema.nullable(),
            expiresAt: z.string(),
            choices: z.array(z.string()).nullable(),
          })
          .nullable(),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Approve the pairing's sign-in with the code the person picked: any but
  // the machine's refuses it (409 `code_mismatch`), and so does access this
  // server doesn't grant yet (409 `credential_scope_unavailable`).
  authDevicePairingApprove: {
    type: "standard",
    method: "POST",
    path: "/auth/device/pairings/:pairingId/approve",
    params: z.object({ pairingId: z.string() }),
    body: z.object({ code: z.string(), scopes: credentialScopesSchema.optional() }),
    responses: {
      [Status.OK]: z.object({ approved: z.literal(true) }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: guardedErrorSchema,
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  authDevicePairingDeny: {
    type: "standard",
    method: "POST",
    path: "/auth/device/pairings/:pairingId/deny",
    params: z.object({ pairingId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ denied: z.literal(true) }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  // `r5d-worker auth --enroll`: a one-time enrollment token for a
  // credential bound to its worker label, with no approval. The machine's
  // saved sign-in, sent as the bearer, makes a machine enrolled for that
  // label already `current`, and refuses one signed in otherwise.
  authDeviceEnroll: {
    type: "standard",
    method: "POST",
    path: "/auth/device/enroll",
    body: z.object({ token: z.string().min(1).max(200), deviceName: z.string().min(1).max(80) }),
    responses: {
      [Status.Created]: z.object({
        status: z.literal("enrolled"),
        token: z.string(),
        credentialId: z.string(),
        scopes: credentialScopesSchema,
        workerLabel: z.string(),
        access: workerEnrollmentAccessSchema,
      }),
      // Enrolled for that label already: nothing changed, the token stays unused.
      [Status.OK]: z.object({
        status: z.literal("current"),
        credentialId: z.string(),
        scopes: credentialScopesSchema,
        workerLabel: z.string(),
        access: workerEnrollmentAccessSchema,
        tokenState: z.enum(["open", "used", "revoked", "expired"]),
        expiresAt: z.string(),
      }),
    },
    errorResponses: {
      // Not a token of this r5d (`enrollment_invalid`), or another r5d's.
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      // Used, revoked or expired; a machine signed in already; or access the
      // database doesn't take yet (`credential_scope_unavailable`).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  // Enrollment tokens, for a signed-in browser only: any bearer
  // credential is refused.
  authDeviceEnrollmentList: {
    type: "standard",
    method: "GET",
    path: "/auth/device/enrollments",
    responses: {
      // Open tokens, and those used, revoked or expired in the last day.
      [Status.OK]: z.object({ enrollments: z.array(workerEnrollmentSchema) }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // The token is in this answer only: it is stored as its hash.
  authDeviceEnrollmentCreate: {
    type: "standard",
    method: "POST",
    path: "/auth/device/enrollments",
    body: z.object({ workerLabel: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/), access: workerEnrollmentAccessSchema }),
    responses: {
      [Status.Created]: workerEnrollmentSchema.extend({ token: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: guardedErrorSchema,
      // Access this server doesn't grant yet (`credential_scope_unavailable`).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.TooManyRequests]: z.object({ error: z.string() }),
    },
  },
  // An open token only; a used one's credential is revoked under Authorized devices.
  authDeviceEnrollmentRevoke: {
    type: "standard",
    method: "POST",
    path: "/auth/device/enrollments/:id/revoke",
    params: z.object({ id: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({ revoked: z.literal(true), enrollment: workerEnrollmentSchema }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional(), enrollment: workerEnrollmentSchema.optional() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  authDeviceList: {
    type: "standard",
    method: "GET",
    path: "/auth/devices",
    responses: {
      [Status.OK]: z.object({
        devices: z.array(
          z.object({
            id: z.string(),
            deviceName: z.string(),
            createdAt: z.string(),
            lastUsedAt: z.string().nullable(),
            // An enrollment's sign-in connects only this worker label.
            workerLabel: z.string().nullable(),
            // The clients whose sign-ins issued or added to it (the desktop app's: "Desktop app on <device>").
            clients: z.array(credentialClientSchema),
            // Its token still has its earlier format while the server issues the current one: its clients swap it.
            earlierFormat: z.boolean(),
            ...credentialAccessShape,
          }),
        ),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  authDeviceRevoke: {
    type: "standard",
    method: "DELETE",
    path: "/auth/devices/:id",
    params: z.object({ id: z.string() }),
    responses: {
      [Status.OK]: z.object({ success: z.literal(true) }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  r5dctlAuthStatus: {
    type: "standard",
    method: "GET",
    path: "/otti/auth/status",
    responses: {
      [Status.OK]: z.object({
        authenticated: z.boolean(),
        source: z.enum(["session", "device", "api_key"]),
        credentialId: z.string().nullable(),
        credentialType: z.enum(["device", "api_key"]).nullable(),
        // What the credential may do; a browser session has Full access.
        scopes: credentialScopesSchema,
        // The one worker label an enrollment's credential connects.
        workerLabel: z.string().nullable(),
        user: z.object({
          id: z.string(),
          email: z.string(),
          name: z.string().nullable(),
        }),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  r5dctlAuthLogout: {
    type: "standard",
    method: "POST",
    path: "/otti/auth/logout",
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({
        success: z.boolean(),
        revokedCredential: z.boolean(),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // A client swaps its saved sign-in of the earlier format (`r5d_…`) for a secret of the same credential in the
  // current one (`otti_…`), once the server issues it (`swapEarlierFormatCredential` in packages/r5d-api).
  r5dctlAuthRekey: {
    type: "standard",
    method: "POST",
    path: "/otti/auth/rekey",
    body: z.object({}),
    responses: {
      [Status.OK]: z.object({
        token: z.string(),
        credentialId: z.string(),
        tokenFormat: z.literal("otti"),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      // credential_rekey_unavailable (the server still issues the earlier format), credential_current, or
      // credential_swapped_elsewhere (another client swapped it and uses the new secret).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string() }),
    },
  },
  r5dctlAuthApiKeyCreate: {
    type: "standard",
    method: "POST",
    path: "/otti/auth/api-keys",
    body: z.object({
      name: z.string().min(1).max(100),
      // What the key may do; r5dctl (read and write) when omitted.
      scopes: credentialScopesSchema.optional(),
    }),
    responses: {
      [Status.Created]: z.object({
        id: z.string(),
        apiKey: z.string(),
        name: z.string(),
        createdAt: z.string(),
        scopes: credentialScopesSchema,
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: guardedErrorSchema,
      // Access this server doesn't grant yet (`credential_scope_unavailable`).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlAuthApiKeyList: {
    type: "standard",
    method: "GET",
    path: "/otti/auth/api-keys",
    responses: {
      [Status.OK]: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          // The key's public part, `<prefix><publicId>_…`: tells same-named keys apart.
          publicId: z.string(),
          // Its token's format: `otti` (`otti_…`), or `r5d` (`r5d_…`) for a key made before the current format.
          tokenFormat: z.enum(["otti", "r5d"]),
          // It still has its earlier format while the server issues the current one: make a new key for its script.
          earlierFormat: z.boolean(),
          createdAt: z.string(),
          lastUsedAt: z.string().nullable(),
          ...credentialAccessShape,
        }),
      ),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // Settings narrows a device sign-in or an API key: it may only take
  // scopes away. Adding one is a sign-in on the machine that holds it.
  r5dctlAuthCredentialUpdate: {
    type: "standard",
    method: "PATCH",
    path: "/otti/auth/credentials/:id",
    params: z.object({ id: z.string() }),
    body: z.object({ scopes: credentialScopesSchema }),
    responses: {
      [Status.OK]: z.object({ id: z.string(), scopes: credentialScopesSchema }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      // Full access narrowed to Remote with secrets where the database doesn't
      // take that yet (`credential_scope_unavailable`).
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlAuthApiKeyRevoke: {
    type: "standard",
    method: "DELETE",
    path: "/otti/auth/api-keys/:id",
    params: z.object({ id: z.string() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  r5dctlWorkspaceStatus: {
    type: "standard",
    method: "GET",
    path: "/otti/workspace",
    responses: {
      [Status.OK]: z.object({
        // The account workspace's current snapshot (0 before its first
        // write) and when it was made: every worker publishes to and applies
        // from it. `checkoutProblems`: live branches the server could not
        // give their checkout in it (an account whose branches existed
        // before its checkouts, such as a seeded one), with the reason as the
        // server logs it, what it needs, and since when. `files` and `bytes`:
        // what the account's workspace limits count of the snapshot (each file
        // once once storage has measured the account, `measured`; by
        // path before), and `byPath` the snapshot by path, against `limits`,
        // the account's workspace limits as storage applies them:
        // from `account_limits` (`source` plan or admin)
        // once storage takes them, else the installation's defaults.
        accountWorkspace: z.object({
          sequence: z.number().int().nonnegative(),
          publishedAt: z.string().nullable(),
          checkoutProblems: z.array(z.object({ directory: z.string(), reason: z.string(), message: z.string(), since: z.string() })),
          files: z.number().int().nonnegative(),
          bytes: z.number().int().nonnegative(),
          measured: z.boolean().optional(),
          byPath: z.object({ files: z.number().int().nonnegative(), bytes: z.number().int().nonnegative() }).optional(),
          limits: z.object({
            files: z.number().int().nonnegative(),
            bytes: z.number().int().nonnegative(),
            source: z.object({ files: z.enum(["plan", "admin", "default"]), bytes: z.enum(["plan", "admin", "default"]) }),
          }),
        }),
        // The account's archived branches: what counts
        // toward the archive quota (`quotaBytes`) and toward no workspace
        // limit: the files only they keep, each once, once storage has measured
        // the account; else their files by path (`byPath`).
        archive: z.object({ branches: z.number().int().nonnegative(), files: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(), quotaBytes: z.number().int().nonnegative(),
          byPath: z.object({ files: z.number().int().nonnegative(), bytes: z.number().int().nonnegative() }).optional() }).optional(),
        // What the account's live conversations hold: their
        // transcripts and stored media, uncompressed, wherever their history
        // is; `pending` conversations are not measured yet.
        conversations: z.object({ conversations: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(), pending: z.number().int().nonnegative() }).optional(),
        // What counts toward the account's storage: its workspace
        // and, where they share it (`shared`), its conversations, against the workspace's bytes limit.
        storage: storageViewSchema.optional(),
        workers: z.array(
          z.object({
            workerLabel: z.string(),
            connection: z.enum(["connected", "stale", "disconnected"]),
            // Connected but taking no work: since when and why (the workers
            // list's `notTakingWork`); null while it takes work (expand-only).
            notTakingWork: workerNotTakingWorkSchema.nullable().optional(),
            // Not synchronizing everything yet after its start (the workers list's `notSyncingYet`, expand-only).
            notSyncingYet: workerNotSyncingYetSchema.nullable().optional(),
            // A remote holds no workspace.
            remote: z.boolean(),
            observedAt: z.string().nullable(),
            stale: z.boolean(),
            // Null when it cannot be known: disconnected, or no reported inventory.
            needsAction: z.boolean().nullable(),
            // Checkout records by what they need. `retired` belong to deleted
            // branches; `unused` are placeholders that were never set up.
            checkouts: z.object({
              ready: z.number().int().nonnegative(),
              pending: z.number().int().nonnegative(),
              blocked: z.number().int().nonnegative(),
              retired: z.number().int().nonnegative(),
              unused: z.number().int().nonnegative(),
            }),
            // Branches with no checkout set up on this worker yet: every live
            // branch on a worker that keeps every checkout, which sets
            // them up in the background; else those with a conversation here,
            // set up on first use. `sessionId` is the branch's latest
            // conversation on this worker, null when none runs there.
            pendingCheckouts: z.array(z.object({ projectId: z.string(), projectPath: z.string(), branchName: z.string(), sessionId: z.string().nullable() })),
            // Every blocked checkout of a current branch, with its actual block.
            // Only an interrupted hydration offers recovery.
            blockedWorkbenches: z.array(z.object({
              projectId: z.string(), projectPath: z.string(), branchName: z.string(), path: z.string(), code: z.string(), message: z.string(),
              operationId: z.string().optional(), hydrationRecovery: z.boolean(), transactionId: z.string().uuid().optional(),
            })),
            // What the worker's workspace cycles and history steps keep refusing; null for a remote.
            publication: workerPublicationStatusSchema.nullable(),
            // The worker's most recent finished workspace sync.
            latestSync: workspaceSyncSummarySchema.nullable(),
            // The worker's own report of its copy of the workspace,
            // null before it sent one, with what each checkout kept for
            // a restore and moved aside says to do.
            workspaceSync: WorkerWorkspaceReport.extend({ keptAside: z.array(KeptAsideReport.extend({ message: z.string() })).max(50).optional() }).nullable(),
            // This worker's release cannot take part in the workspace sync
            // engine: it takes no new work until it updates.
            workspaceUpdateRequired: z.boolean(),
          }),
        ),
        // Every active remediation, newest first; `incident` is the first of
        // them, for clients that know one.
        incident: workspaceIncidentSchema.nullable(),
        incidents: z.array(workspaceIncidentSchema),
        // Active worker operations.
        operations: z.array(workerOperationSchema),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  r5dctlWorkspaceSync: {
    type: "standard",
    method: "POST",
    path: "/otti/workspace/sync",
    body: z.object({ worker: z.string().optional() }),
    responses: {
      [Status.OK]: workspaceSyncResultSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  r5dctlWorkspaceRecoverHydration: {
    type: "standard",
    method: "POST",
    path: "/otti/workspace/recover-hydration",
    body: z.object({ worker: z.string().min(1), transactionId: z.string().uuid(), confirmed: z.literal(true) }),
    responses: { [Status.OK]: workspaceSyncResultSchema },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  r5dctlWorkspaceReset: {
    type: "standard",
    method: "POST",
    path: "/otti/workspace/reset",
    body: z.object({ worker: z.string().optional(), confirmed: z.literal(true) }),
    responses: {
      [Status.OK]: workspaceSyncResultSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Starts a durable workspace operation and answers 202; follow it with
  // r5dctlWorkspaceOperation. The synchronous routes above remain for older clients.
  r5dctlWorkspaceOperationStart: {
    type: "standard",
    method: "POST",
    path: "/otti/workspace/operations",
    body: z.discriminatedUnion("action", [
      z.object({ action: z.literal("sync"), requestId: z.string().uuid(), worker: z.string().optional() }),
      z.object({ action: z.literal("reset"), requestId: z.string().uuid(), worker: z.string().optional(), confirmed: z.literal(true) }),
      z.object({
        action: z.literal("recover-hydration"),
        requestId: z.string().uuid(),
        worker: z.string().min(1),
        transactionId: z.string().uuid(),
        confirmed: z.literal(true),
      }),
    ]),
    responses: {
      [Status.Accepted]: workerOperationAcceptedSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workerOperationRefusalSchema,
    },
  },
  r5dctlWorkspaceOperation: {
    type: "standard",
    method: "GET",
    path: "/otti/workspace/operations/:operationId",
    params: z.object({ operationId: z.string() }),
    responses: {
      [Status.OK]: z.object({ operation: workerOperationSchema }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  r5dctlProcessesList: {
    type: "standard",
    method: "GET",
    path: "/otti/processes",
    query: z.object({
      project: z.string().optional(),
      branch: z.string().optional(),
      session: z.string().optional(),
      // With session: its subagents' processes too.
      subagents: z.enum(["true", "false"]).optional(),
      worker: z.string().optional(),
      // A list that lacks a worker's report is refused (409). With this it is answered: the worker's runs as it last
      // reported them (`stale`), and the workers that aren't reporting in `unavailableWorkers`.
      includeUnavailable: z.enum(["true", "false"]).optional(),
    }),
    responses: {
      [Status.OK]: z.union([z.array(r5dctlProcessRunSchema), z.object({ processes: z.array(r5dctlProcessRunSchema), unavailableWorkers: z.array(processInventoryUnavailableWorkerSchema), complete: z.boolean(), transfers: z.array(TransferProgress).optional() })]),
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProcessesHistory: {
    type: "standard",
    method: "GET",
    path: "/otti/processes/history",
    query: z.object({
      project: z.string().optional(),
      branch: z.string().optional(),
      session: z.string().optional(),
      worker: z.string().optional(),
      includeUnavailable: z.enum(["true", "false"]).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    }),
    responses: {
      [Status.OK]: z.union([z.array(r5dctlProcessRunSchema), z.object({ processes: z.array(r5dctlProcessRunSchema), unavailableWorkers: z.array(processInventoryUnavailableWorkerSchema), complete: z.boolean() })]),
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProcessInspect: {
    type: "standard",
    method: "GET",
    path: "/otti/processes/:runId",
    params: z.object({ runId: z.string() }),
    // A run whose worker can't be asked about it now is refused. With `includeUnavailable` it is answered as that worker
    // last reported it, with why its output could not be read (`outputError`).
    query: z.object({ includeUnavailable: z.enum(["true", "false"]).optional() }),
    responses: {
      [Status.OK]: r5dctlProcessInspectionSchema,
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProcessLog: {
    type: "standard",
    method: "GET",
    path: "/otti/processes/:runId/log",
    params: z.object({ runId: z.string() }),
    query: z.object({
      tail: z.coerce.number().int().min(1).max(10_000).optional(),
      grep: z.string().min(1).max(512).optional(),
    }),
    responses: {
      [Status.OK]: r5dctlProcessLogSchema,
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProcessStop: {
    type: "standard",
    method: "POST",
    path: "/otti/processes/:runId/stop",
    params: z.object({ runId: z.string() }),
    body: z.object({}),
    responses: {
      [Status.OK]: r5dctlProcessRunSchema,
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Releases a process whose worker could not confirm that its processes
  // stopped: the worker stops tracking and signalling them, which may
  // still run, and frees its slot. `confirm` must be true. `released` is
  // false for one that had ended already; one that still runs is refused.
  r5dctlProcessRelease: {
    type: "standard",
    method: "POST",
    path: "/otti/processes/:runId/release",
    params: z.object({ runId: z.string() }),
    body: z.object({ confirm: z.literal(true) }),
    responses: {
      [Status.OK]: r5dctlProcessRunSchema.extend({ released: z.boolean() }),
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Stops every running process of a conversation, and of its subagents
  // with `subagents`: what Stop is for agents. Each process gets its
  // stop signal (`stopped`, still within its shutdown grace period); one on a
  // worker that is not connected is `unreachable`.
  r5dctlSessionProcessesStop: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/processes/stop",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ subagents: z.boolean().optional() }),
    responses: {
      [Status.OK]: z.object({
        stopped: z.array(r5dctlProcessRunSchema),
        failed: z.array(z.object({ runId: z.string(), error: z.string() })),
        unreachable: z.array(z.object({ runId: z.string(), workerLabel: z.string() })),
        unavailableWorkers: z.array(processInventoryUnavailableWorkerSchema),
      }),
    },
    errorResponses: {
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectsList: {
    type: "standard",
    method: "GET",
    path: "/otti/projects",
    responses: {
      [Status.OK]: z.array(r5dctlProjectSchema),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectDescribe: {
    type: "standard",
    method: "GET",
    path: "/otti/projects/:projectRef",
    params: z.object({ projectRef: z.string() }),
    responses: {
      [Status.OK]: r5dctlProjectDescriptionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectUpdate: {
    type: "standard",
    method: "PUT",
    path: "/otti/projects/:projectRef",
    params: z.object({ projectRef: z.string() }),
    body: z.object({
      // `otti -p <project> git-identity set|reset`: the project's own Git identity and co-author credit; null goes
      // back to the account's.
      gitIdentity: gitIdentityInputSchema.nullable().optional(),
      gitCoAuthorEnabled: z.boolean().nullable().optional(),
      // `otti -p <project> icon set|reset`: its icon, all of it, as `updateProject` takes it.
      icon: projectIconInputSchema.nullable().optional(),
    }),
    responses: {
      [Status.OK]: r5dctlProjectDescriptionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
    },
  },
  r5dctlProjectRename: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/rename",
    params: z.object({ projectRef: z.string() }),
    body: z.object({
      slug: z.string().trim().min(1).max(100),
      wait: operationWaitSchema,
    }),
    responses: {
      [Status.OK]: r5dctlProjectDescriptionSchema,
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlProjectDelete: {
    type: "standard",
    method: "DELETE",
    path: "/otti/projects/:projectRef",
    params: z.object({ projectRef: z.string() }),
    query: operationWaitQuerySchema,
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
      // A step did not finish (`code`, such as operation_continues once the
      // deletion is recorded); repeating the request resumes it.
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlProjectBranchesList: {
    type: "standard",
    method: "GET",
    path: "/otti/projects/:projectRef/branches",
    params: z.object({ projectRef: z.string() }),
    // Archived branches are left out unless asked for.
    query: z.object({ archived: z.enum(["exclude", "include", "only"]).optional() }),
    responses: {
      [Status.OK]: z.array(r5dctlBranchSchema),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectBranchDescribe: {
    type: "standard",
    method: "GET",
    path: "/otti/projects/:projectRef/branches/:branchName",
    params: z.object({ projectRef: z.string(), branchName: z.string() }),
    responses: {
      [Status.OK]: z.object({
        project: r5dctlProjectSchema,
        branchName: z.string(),
        // The managed branch incarnation; null for a name that only has chats (no managed branch).
        branchId: z.string().nullable(),
        // Who asked for the branch: an agent
        // session's ID, `user:<id>` or `launch:<session id>`; null when its
        // creation recorded none (an older branch, or a branch r5d made itself).
        createdBy: z.string().nullable().optional(),
        deletion: projectBranchDeletionStateSchema.nullable(),
        // Set when the branch is archived; `branchId` is then the archived incarnation's.
        archived: archivedBranchSchema.nullable().optional(),
        sessions: z.array(r5dctlSessionSummarySchema),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectBranchCreate: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/branches",
    params: z.object({ projectRef: z.string() }),
    body: z.object({
      requestId: z.string().uuid(),
      branchName: z.string().min(1),
      source: worktreeSourceSchema,
      workingTree: projectWorktreeWorkingTreeModeSchema,
      wait: operationWaitSchema,
    }),
    responses: {
      [Status.OK]: r5dctlBranchOperationSchema,
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlProjectBranchesDelete: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/branches/deletions",
    params: z.object({ projectRef: z.string() }),
    body: projectBranchDeletionsRequestSchema,
    responses: {
      [Status.OK]: projectBranchDeletionsResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([workspaceMutationConflictSchema, z.object({ error: z.string() })]),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectBranchDeletionDescribe: {
    type: "standard",
    method: "GET",
    path: "/otti/projects/:projectRef/branches/deletions/:branchId",
    params: z.object({ projectRef: z.string(), branchId: z.string() }),
    responses: {
      [Status.OK]: projectBranchDeletionStatusSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // r5dctl's archive routes: those of the web app.
  r5dctlProjectBranchesArchive: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/branches/archives",
    params: z.object({ projectRef: z.string() }),
    body: projectBranchArchivesRequestSchema,
    responses: {
      [Status.OK]: projectBranchArchivesResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectBranchesArchivePreview: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/branches/archives/preview",
    params: z.object({ projectRef: z.string() }),
    body: projectBranchArchivesRequestSchema,
    responses: {
      [Status.OK]: projectBranchArchivePreviewSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectBranchesUnarchive: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/branches/archives/restore",
    params: z.object({ projectRef: z.string() }),
    body: projectBranchRestoresRequestSchema,
    responses: {
      [Status.OK]: projectBranchRestoresResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectArchive: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/archive",
    params: z.object({ projectRef: z.string() }),
    body: z.object({ wait: operationWaitSchema }),
    responses: {
      [Status.OK]: projectArchiveResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectUnarchive: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/unarchive",
    params: z.object({ projectRef: z.string() }),
    body: projectUnarchiveRequestSchema,
    responses: {
      [Status.OK]: projectUnarchiveResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: projectBranchDeletionsBusySchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlProjectBranchFiles: {
    type: "standard",
    method: "GET",
    path: "/otti/projects/:projectRef/branches/:branchName/files",
    params: z.object({ projectRef: z.string(), branchName: z.string() }),
    query: z.object({ path: z.string().max(4096).optional(), after: z.string().max(8192).optional() }),
    responses: {
      [Status.OK]: branchFilesListSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlProjectBranchFileContent: {
    type: "standard",
    method: "GET",
    path: "/otti/projects/:projectRef/branches/:branchName/files/content",
    params: z.object({ projectRef: z.string(), branchName: z.string() }),
    query: z.object({ path: z.string().min(1).max(4096) }),
    responses: {
      [Status.OK]: branchFileContentSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // An operation an earlier request answered `queued` for: waits
  // up to waitMs for it to settle. A completed or failed outcome is handed
  // over once; an agent's wake keeps it too.
  r5dctlOperationWait: {
    type: "standard",
    method: "GET",
    path: "/otti/operations/:operationId",
    params: z.object({ operationId: z.string().min(1).max(200) }),
    query: z.object({ waitMs: z.coerce.number().int().min(0).max(60_000).optional() }),
    responses: {
      [Status.OK]: operationWaiterStatusSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Cancels an operation that waits for its condition: none of it ran.
  r5dctlOperationCancel: {
    type: "standard",
    method: "DELETE",
    path: "/otti/operations/:operationId",
    params: z.object({ operationId: z.string().min(1).max(200) }),
    responses: {
      [Status.OK]: z.object({ cancelled: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlProjectSessionsList: {
    type: "standard",
    method: "GET",
    path: "/otti/projects/:projectRef/sessions",
    params: z.object({ projectRef: z.string() }),
    // Teammates' top-level sessions on the project's repository come with
    // the caller's own, unless `mine`.
    query: z.object({ branch: z.string().optional(), mine: z.enum(["true", "false"]).optional() }),
    responses: {
      [Status.OK]: z.array(r5dctlSessionListEntrySchema),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The caller's own sessions, the latest active first. `subagents=false`: each chat once, by its main session, as active
  // as the latest of its sessions; `folder=none` (which leaves sub-agents out too): the chats that are in no folder of the
  // caller's sidebar. `project` takes an ID or a slug, `since` and `until` an ISO time or a duration back from now, as
  // the search's.
  r5dctlSessionsRecent: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/recent",
    query: z.object({
      limit: z.coerce.number().int().min(1).max(1000).optional(),
      worker: z.string().trim().min(1).max(128).optional(),
      project: z.string().min(1).max(200).optional(),
      since: z.string().min(1).max(64).optional(),
      until: z.string().min(1).max(64).optional(),
      subagents: z.enum(["true", "false"]).optional(),
      folder: z.literal("none").optional(),
    }),
    responses: {
      [Status.OK]: z.array(r5dctlSessionDescriptionSchema),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // Conversation search: messages, tool calls and errors of every
  // conversation the caller reads, newest first, with a keyset cursor.
  // `from=me`: only the caller's own messages; `subagents=false` leaves
  // sub-agents out, as the search page's filters do.
  r5dctlConversationSearch: {
    type: "standard",
    method: "GET",
    path: "/otti/search",
    query: z.object({
      q: z.string().min(1).max(CONVERSATION_SEARCH_MAX_QUERY_LENGTH),
      project: z.string().min(1).max(200).optional(),
      branch: z.string().min(1).max(255).optional(),
      session: z.string().min(1).max(200).optional(),
      since: z.string().min(1).max(64).optional(),
      until: z.string().min(1).max(64).optional(),
      kind: z.string().min(1).max(64).optional(),
      mine: z.enum(["true", "false"]).optional(),
      from: z.enum(SEARCH_FROM).optional(),
      subagents: z.enum(["true", "false"]).optional(),
      limit: z.coerce.number().int().min(1).max(CONVERSATION_SEARCH_MAX_LIMIT).optional(),
      cursor: z.string().min(1).max(2048).regex(/^[A-Za-z0-9_-]+$/).optional(),
    }),
    responses: {
      [Status.OK]: conversationSearchPageSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // The search page (`/search`):
  // the matches of `r5dctlConversationSearch`, one result per session with its
  // best ones, `sort` best (the default) or newest, a numbered `page` of
  // SESSION_SEARCH_PAGE_SIZE. Its own conversations and, unless `mine`, those
  // teammates share with the caller; `kind` comma-separated; `from=me` only
  // the caller's own messages; `subagents=false` leaves sub-agents out;
  // `since` and `until` an ISO time or a duration back from now (30m, 12h,
  // 7d, 2w).
  searchSessions: {
    type: "standard",
    method: "GET",
    path: "/search/sessions",
    query: z.object({
      q: z.string().min(1).max(CONVERSATION_SEARCH_MAX_QUERY_LENGTH),
      project: z.string().min(1).max(200).optional(),
      since: z.string().min(1).max(64).optional(),
      until: z.string().min(1).max(64).optional(),
      kind: z.string().min(1).max(64).optional(),
      mine: z.enum(["true", "false"]).optional(),
      from: z.enum(SEARCH_FROM).optional(),
      subagents: z.enum(["true", "false"]).optional(),
      sort: z.enum(SESSION_SEARCH_SORTS).optional(),
      page: z.coerce.number().int().min(1).max(SESSION_SEARCH_MAX_PAGE).optional(),
    }),
    responses: {
      [Status.OK]: sessionSearchPageSchema,
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // The models the account's enabled providers offer: the --model,
  // --effort, --speed, --daybreak and --provider values of session start,
  // prompt and schedules.
  // With a project (and branch), `default` is the model a session there runs
  // on without --model, at its default effort.
  r5dctlModelsList: {
    type: "standard",
    method: "GET",
    path: "/otti/models",
    query: z.object({ project: z.string().min(1).optional(), branch: z.string().min(1).optional() }),
    responses: {
      [Status.OK]: z.object({
        default: z.object({ provider: z.string(), model: z.string(), effort: modelEffortSchema.optional() }).nullable(),
        models: z.array(
          z.object({
            model: z.string(),
            provider: z.string(),
            providerType: aiProviderSchema,
            connectionId: z.string(),
            displayName: z.string().optional(),
            description: z.string().optional(),
            efforts: z.array(modelEffortSchema),
            defaultEffort: modelEffortSchema.optional(),
            // The speeds it runs at beside Standard, and OpenAI's Daybreak: a session's choice, or always on.
            speeds: z.array(modelSpeedSchema).optional(),
            daybreak: z.enum(["choice", "always"]).optional(),
            contextWindow: z.number(),
            // The scope's default model, and whether the scope's default provider offers it.
            default: z.boolean(),
            defaultProvider: z.boolean(),
          }),
        ),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // The skills a conversation can use, which agents look up with
  // `r5dctl get skills` instead of reading an index in their system prompt:
  // the account's and its project branch's, project skills first. `session`
  // names the conversation; else `project` (and `branch`, else its primary
  // branch) a branch a conversation would work on; neither, the account's
  // skills alone. A skill's path is its SKILL.md under `$OTTI_ROOT/`.
  // `projectUnreadable`: the project's skills could not be read, so only the
  // account's are listed.
  r5dctlSkillsList: {
    type: "standard",
    method: "GET",
    path: "/otti/skills",
    query: z.object({ session: z.string().min(1).optional(), project: z.string().min(1).optional(), branch: z.string().min(1).max(BRANCH_NAME_MAX_BYTES).optional() }),
    responses: {
      [Status.OK]: z.object({
        project: z.object({ id: z.string(), slug: z.string() }).nullable(),
        branch: z.string().nullable(),
        skills: z.array(
          z.object({
            scope: z.enum(["account", "project"]),
            name: z.string(),
            description: z.string(),
            path: z.string(),
            valid: z.boolean(),
            // Why the front matter is invalid: such a skill is not listed for use.
            error: z.string().optional(),
          }),
        ),
        projectUnreadable: z.boolean(),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // The MCP servers a conversation's MCP tools reach, as
  // `lookup_mcp` lists them, for people and an agent's shell: each server's
  // name (its slug, which call_mcp takes), status as last checked, the tools
  // it offers and its bounded instructions (third-party text). `session`
  // names the conversation; else `project` a project's conversations;
  // neither, account workspace conversations. From the servers' cached tool
  // lists: no request reaches a server.
  r5dctlMcpServersList: {
    type: "standard",
    method: "GET",
    path: "/otti/mcp-servers",
    query: z.object({ session: z.string().min(1).optional(), project: z.string().min(1).optional() }),
    responses: {
      [Status.OK]: z.object({
        project: z.object({ id: z.string(), slug: z.string() }).nullable(),
        servers: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            slug: z.string(),
            status: z.enum(["ok", "auth_required", "error", "unknown"]),
            detail: z.string().nullable(),
            // Its tools are the last list a failed refresh kept.
            stale: z.boolean(),
            // The names of the tools it offers.
            tools: z.array(z.string()),
            // Left out by the run's tool bound.
            omitted: z.array(z.string()),
            unavailable: z.array(z.object({ name: z.string(), reason: z.string() })),
            // The server's own instructions, bounded; null without any.
            instructions: z.string().nullable(),
          }),
        ),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlProjectSessionCreate: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/sessions",
    params: z.object({ projectRef: z.string() }),
    body: z.object({
      name: z.string().optional(),
      branchName: z.string(),
    }),
    responses: {
      [Status.Created]: r5dctlSessionDescriptionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionChildrenList: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/children",
    params: z.object({ sessionId: z.string() }),
    responses: { [Status.OK]: z.array(r5dctlSessionListEntrySchema) },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionDescribe: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: r5dctlSessionDescriptionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionUpdate: {
    type: "standard",
    method: "PUT",
    path: "/otti/sessions/:sessionId",
    params: z.object({ sessionId: z.string() }),
    body: z.object({
      name: z.string().nullable(),
    }),
    responses: {
      [Status.OK]: r5dctlSessionDescriptionSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionDelete: {
    type: "standard",
    method: "DELETE",
    path: "/otti/sessions/:sessionId",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // `otti archive session`: the caller's own session's conversation is
  // archived (frozen); one at work only with `confirm` (it stops it first), else the answer is what would stop and
  // nothing changes. An agent never archives its own conversation. Anyone else's, read through a team, is archived for
  // the caller (`archived_for_you`, Archive for me); with `team`, for that team (`archived_for_team`: its admins and
  // the conversation's owner).
  r5dctlSessionArchive: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/archive",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ confirm: z.boolean().optional(), team: z.string().min(1).max(100).optional() }),
    responses: {
      [Status.OK]: z.union([
        sessionArchiveResultSchema,
        z.object({ sessionId: z.string(), conversationId: z.string(), status: z.literal("archived_for_you"), name: z.string().nullable(), owner: teamPersonSchema }),
        z.object({
          sessionId: z.string(), conversationId: z.string(), status: z.literal("archived_for_team"), name: z.string().nullable(),
          team: readingTeamSchema, created: z.boolean(), teamArchive: teamSessionArchiveSchema,
        }),
      ]),
    },
    errorResponses: sessionArchiveErrorResponses,
  },
  // `otti unarchive session`: the caller's own comes back; anyone else's comes back to the caller's lists
  // (`unarchived_for_you`: the caller's own archive of it goes, or they keep it against a team archive, `kept`); with
  // `team`, it comes back for that team (`unarchived_for_team`).
  r5dctlSessionUnarchive: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/unarchive",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ team: z.string().min(1).max(100).optional() }),
    responses: {
      [Status.OK]: z.union([
        sessionUnarchiveResultSchema,
        z.object({
          sessionId: z.string(), conversationId: z.string(), status: z.literal("unarchived_for_you"), name: z.string().nullable(), owner: teamPersonSchema,
          choice: z.enum(["archived", "kept"]).nullable(),
        }),
        z.object({ sessionId: z.string(), conversationId: z.string(), status: z.literal("unarchived_for_team"), name: z.string().nullable(), team: readingTeamSchema, unarchived: z.boolean() }),
      ]),
    },
    errorResponses: sessionArchiveErrorResponses,
  },
  // `otti get sessions --archived`: the archived conversations, a project's with `project`: the caller's own (by
  // them, `sessions`) and teammates' archived for them (by their own choice, or by their teams: `teammates`).
  r5dctlSessionsArchived: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/archived",
    query: z.object({ project: z.string().min(1).max(100).optional() }),
    responses: {
      [Status.OK]: z.object({ sessions: z.array(archivedSessionSchema), total: z.number().int().nonnegative(), teammates: z.array(archivedTeammateSessionSchema) }),
    },
    errorResponses: sessionArchiveErrorResponses,
  },
  r5dctlSessionConversation: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/conversation",
    params: z.object({ sessionId: z.string() }),
    query: r5dctlConversationQuerySchema,
    responses: {
      [Status.OK]: r5dctlConversationResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionConversationOverview: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/conversation/overview",
    params: z.object({ sessionId: z.string() }),
    query: z.object({
      view: r5dctlConversationOverviewViewSchema.optional(),
      tail: z.coerce.number().int().min(1).max(200).optional(),
    }),
    responses: {
      [Status.OK]: r5dctlConversationOverviewResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionConversationLastMessage: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/conversation/last",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: r5dctlConversationLastMessageResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionConversationNode: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/conversation/nodes/:nodeId",
    params: z.object({ sessionId: z.string(), nodeId: z.string() }),
    responses: {
      [Status.OK]: r5dctlConversationNodeResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionConversationWork: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/conversation/work/:workId",
    params: z.object({ sessionId: z.string(), workId: z.string() }),
    query: z.object({
      detail: r5dctlConversationWorkDetailSchema.optional(),
      calls: r5dctlConversationWorkCallsSchema.optional(),
      polls: r5dctlConversationWorkPollsSchema.optional(),
    }),
    responses: {
      [Status.OK]: r5dctlConversationWorkResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionConversationHead: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/conversation/head",
    params: z.object({ sessionId: z.string() }),
    // What becomes of the subagents started after the node (--subagents) and whether the conversation switches back to
    // the branch it was on there (--switch-branch, --stay-on-branch), where those are choices.
    body: z.object({ nodeId: z.string().min(1), subagents: subagentChoiceSchema.optional(), branch: branchChoiceSchema.optional() }).strict(),
    responses: {
      [Status.OK]: r5dctlConversationHeadResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, z.object({ error: z.string() })]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionConversationFork: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/conversation/fork",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ nodeId: z.string().min(1), name: z.string().trim().min(1).optional() }),
    responses: {
      [Status.Created]: r5dctlConversationForkResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionPrompt: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/prompt",
    params: z.object({ sessionId: z.string() }),
    body: z.object({
      prompt: z.string().trim().min(1),
      // A display title, never an identity, of at most MESSAGE_SENDER_MAX_LENGTH
      // characters. r5dctl defaults it to the sending session's name, so
      // a refusal says where a title may have come from.
      sender: messageSenderSchema("A sender title (otti's --sender, by default the sending session's name)").optional(),
      // What the message asks of its recipient (r5dctl's --kind). The
      // recipient's header and the chat show it, and a fresh context's digest
      // selects by it what to quote. Absent: the message has no kind.
      kind: z.enum(AGENT_MESSAGE_KINDS).optional(),
      ...r5dctlInputWorkerFields,
      // Input to an existing session: an omitted model keeps the
      // recipient's model and options when the input is delivered; an option
      // alone keeps its model with that option. --provider is needed only
      // when two providers offer the model's ID.
      model: modelIdSchema.optional(),
      ...modelRunOptionFields,
      provider: z.string().trim().min(1).max(200).optional(),
      requestId: z.string().uuid(),
      // Absent means `steer` here (older CLIs): an r5dctl prompt wants to be heard within the current turn.
      delivery: messageDeliverySchema.optional(),
      // Whether the sessions stopped together with it continue too (--group).
      group: groupChoiceSchema.optional(),
    }),
    responses: {
      [Status.OK]: r5dctlSessionPromptResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, workspaceMutationConflictSchema]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionAnswerQuestions: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/answer-questions",
    params: z.object({ sessionId: z.string() }),
    body: z.object({
      answers: z.array(z.string()).min(1),
      ...r5dctlInputWorkerFields,
      model: modelIdSchema.optional(),
      ...modelRunOptionFields,
      provider: z.string().trim().min(1).max(200).optional(),
      requestId: z.string().uuid(),
      group: groupChoiceSchema.optional(),
    }),
    responses: {
      [Status.OK]: r5dctlSessionPromptResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, workspaceMutationConflictSchema]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionAnswerEnvRequest: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/answer-env-request",
    params: z.object({ sessionId: z.string() }),
    body: z
      .object({
        envs: z.array(z.string()).optional(),
        additionalContext: z.string().optional(),
        ...r5dctlInputWorkerFields,
        model: modelIdSchema.optional(),
        ...modelRunOptionFields,
        provider: z.string().trim().min(1).max(200).optional(),
        requestId: z.string().uuid(),
        group: groupChoiceSchema.optional(),
      })
      .refine(
        (body) =>
          Boolean(body.additionalContext?.trim()) ||
          Boolean(
            body.envs?.some((entry) => {
              const equalsIndex = entry.indexOf("=");
              return equalsIndex > 0 && entry.slice(equalsIndex + 1).trim().length > 0;
            }),
          ),
        { message: "Provide at least one environment value or additional context" },
      ),
    responses: {
      [Status.OK]: r5dctlSessionPromptResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, workspaceMutationConflictSchema]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Dismisses a question or an environment request without answering it,
  // as the chat's Dismiss does: the call `toolCallId` names, else the
  // newest open one. The note reaches the asking agent with the dismissal.
  // `quiet` closes it without telling the asking agent: nothing wakes or
  // reaches it, so it takes no note and no choice of a model.
  r5dctlSessionDismissRequest: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/dismiss-request",
    params: z.object({ sessionId: z.string() }),
    body: z.object({
      toolCallId: z.string().trim().min(1).max(200).optional(),
      note: z.string().trim().min(1).optional(),
      quiet: z.boolean().optional(),
      ...r5dctlInputWorkerFields,
      model: modelIdSchema.optional(),
      ...modelRunOptionFields,
      provider: z.string().trim().min(1).max(200).optional(),
      requestId: z.string().uuid(),
      group: groupChoiceSchema.optional(),
    }),
    responses: {
      [Status.OK]: r5dctlSessionDismissResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, workspaceMutationConflictSchema]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // A conversation's drafts: otti lists them, saves one and withdraws one. A draft an agent saves
  // is the agent's until a person changes it, and only a person sends a draft, in the chat: the owner, or a teammate with
  // their prompt access, whose message it then is. A person's own credential does here what the chat does, but send.
  r5dctlSessionDrafts: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/drafts",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: z.object({ session: r5dctlSessionDescriptionSchema, drafts: z.array(sessionDraftSchema) }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionDraftSave: {
    type: "standard",
    method: "PUT",
    path: "/otti/sessions/:sessionId/drafts",
    params: z.object({ sessionId: z.string() }),
    body: r5dctlSessionDraftSaveBodySchema,
    responses: {
      [Status.OK]: z.object({ session: r5dctlSessionDescriptionSchema, draft: sessionDraftSchema, created: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionDraftDiscard: {
    type: "standard",
    method: "DELETE",
    path: "/otti/sessions/:sessionId/drafts/:draftId",
    params: z.object({ sessionId: z.string(), draftId: z.string() }),
    responses: {
      // `discarded` false: the draft was gone already (sent or discarded).
      [Status.OK]: z.object({ session: r5dctlSessionDescriptionSchema, draftId: z.string(), discarded: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlScheduleCreate: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/schedules",
    params: z.object({ projectRef: z.string() }),
    body: z.object({
      requestId: z.string().uuid(), worker: z.string().trim().min(1), worktree: z.string().trim().min(1),
      // Resolved once: omitted, each occurrence runs on the branch's default model.
      model: modelIdSchema.optional(), ...modelRunOptionFields, provider: z.string().trim().min(1).max(200).optional(),
      prompt: z.string().trim().min(1), parentSessionId: z.string().uuid().optional(),
      timing: r5dctlScheduleTimingSchema,
    }).strict(),
    responses: { [Status.Created]: r5dctlScheduleSchema },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }), [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  r5dctlSchedulesList: {
    type: "standard", method: "GET", path: "/otti/schedules",
    query: z.object({ project: z.string().optional(), worker: z.string().optional() }),
    responses: { [Status.OK]: z.object({ schedules: z.array(r5dctlScheduleSchema) }) },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  r5dctlScheduleRemove: {
    type: "standard", method: "DELETE", path: "/otti/schedules/:scheduleId",
    params: z.object({ scheduleId: z.string() }),
    responses: { [Status.OK]: z.object({ id: z.string(), status: z.literal("removed") }) },
    errorResponses: { [Status.NotFound]: z.object({ error: z.string() }), [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  r5dctlQueuesList: {
    type: "standard", method: "GET", path: "/otti/queues",
    // `finished`: how many of each queue's latest finished jobs to show, 0 to 100 (5 by default).
    query: z.object({ queue: z.string().optional(), finished: z.string().regex(/^[0-9]{1,3}$/).optional() }),
    // `sessions`: every session the queues name (a job's, and whoever acted), with where its chat is.
    responses: { [Status.OK]: z.object({
      queues: z.array(workQueueSchema),
      sessions: z.array(z.object({ id: z.string(), name: z.string().nullable(), projectId: z.string().nullable(), branchName: z.string().nullable(), deleted: z.boolean() })),
    }) },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueCreate: {
    type: "standard", method: "POST", path: "/otti/queues",
    body: z.object({ name: workQueueNameSchema, note: z.string().trim().min(1).max(300).optional(), ttlSeconds: workQueueTtlSchema.optional() }).strict(),
    responses: { [Status.Created]: workQueueSchema },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueUpdate: {
    type: "standard", method: "PATCH", path: "/otti/queues/:queue",
    params: z.object({ queue: z.string() }),
    // A null or empty note clears it.
    body: z.object({ note: z.string().max(300).nullable().optional(), ttlSeconds: workQueueTtlSchema.optional() }).strict(),
    responses: { [Status.OK]: workQueueSchema },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueDelete: {
    type: "standard", method: "DELETE", path: "/otti/queues/:queue",
    params: z.object({ queue: z.string() }),
    responses: { [Status.OK]: z.object({ name: z.string(), deleted: z.literal(true), jobsDeleted: z.number().int() }) },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueJobAdd: {
    type: "standard", method: "POST", path: "/otti/queues/:queue/jobs",
    params: z.object({ queue: z.string() }),
    body: z.object({
      requestId: z.string().uuid(),
      note: z.string().trim().min(1).max(300),
      ttlSeconds: workQueueTtlSchema.optional(),
      placement: workQueuePlacementSchema.optional(),
      target: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("wake"), sessionId: z.string().trim().min(1), message: z.string().trim().min(1).optional(), messageKind: z.enum(AGENT_MESSAGE_KINDS).optional() }).strict(),
        z.object({
          kind: z.literal("start"), project: z.string().trim().min(1), worker: z.string().trim().min(1), worktree: z.string().trim().min(1),
          model: modelIdSchema.optional(), ...modelRunOptionFields, provider: z.string().trim().min(1).max(200).optional(),
          parentSessionId: z.string().uuid().optional(), prompt: z.string().trim().min(1),
        }).strict(),
      ]),
    }).strict(),
    responses: { [Status.Created]: z.object({ job: workQueueJobSchema, queue: workQueueSchema }) },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueJobGet: {
    type: "standard", method: "GET", path: "/otti/queues/:queue/jobs/:number",
    params: workQueueJobParams,
    responses: { [Status.OK]: z.object({ job: workQueueJobSchema }) },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueJobDone: {
    type: "standard", method: "POST", path: "/otti/queues/:queue/jobs/:number/done",
    params: workQueueJobParams,
    body: z.object({ note: z.string().max(2000).optional() }).strict(),
    // `next`: the job the queue was handed to, if one could go. `alreadyDone`: the job was done already; nothing changed.
    // `waiting`: how many jobs still wait, so that no next job says whether nothing waits or none can start now.
    responses: { [Status.OK]: z.object({ job: workQueueJobSchema, next: workQueueJobSchema.nullable(), waiting: z.number().int(), alreadyDone: z.boolean() }) },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueJobRenew: {
    type: "standard", method: "POST", path: "/otti/queues/:queue/jobs/:number/renew",
    params: workQueueJobParams,
    body: z.object({ ttlSeconds: workQueueTtlSchema.optional() }).strict(),
    responses: { [Status.OK]: z.object({ job: workQueueJobSchema }) },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueJobMove: {
    type: "standard", method: "POST", path: "/otti/queues/:queue/jobs/:number/move",
    params: workQueueJobParams,
    body: z.object({ placement: workQueuePlacementSchema }).strict(),
    responses: { [Status.OK]: z.object({ job: workQueueJobSchema, queue: workQueueSchema }) },
    errorResponses: workQueueErrors,
  },
  r5dctlQueueJobRemove: {
    type: "standard", method: "POST", path: "/otti/queues/:queue/jobs/:number/remove",
    params: workQueueJobParams,
    body: z.object({ reason: z.string().max(2000).optional() }).strict(),
    responses: { [Status.OK]: z.object({ job: workQueueJobSchema }) },
    errorResponses: workQueueErrors,
  },
  // The sections of the user's own sidebar (shared/sidebar-sections.ts), as they are in its settings: null until there are
  // some, while the layout My own shows the `initial` ones. `before`: what they were before the last change, for taking it
  // back. `inbox`: those of the layout Inbox, for a copy. Of the sections that show: `chats`, how many chats are in each now,
  // by its ID, and by `rest` how many no rule fits; `taken`, those without a chat whose rule some fit all the same, which
  // are in sections above them; `inNames`, the words of a rule that are looked for in the chats' names, so that one
  // someone took for a word of the rules' language stands out.
  r5dctlSidebarSections: {
    type: "standard", method: "GET", path: "/otti/sidebar",
    query: sidebarSectionsQuery,
    responses: { [Status.OK]: z.object(sidebarSectionsShape) },
    errorResponses: sidebarFolderErrors,
  },
  r5dctlSidebarSectionsSave: {
    type: "standard", method: "PUT", path: "/otti/sidebar",
    query: sidebarSectionsQuery,
    // `from`: the sections this change was made of (null: there were none). Where others were kept meanwhile it is refused
    // with a 409 (`sections_changed`), so that of two changes at once neither undoes the other unseen.
    body: z.object({ sections: namedSectionsInput.nullable(), from: namedSectionsInput.nullable().optional() }).strict(),
    responses: { [Status.OK]: z.object(sidebarSectionsShape) },
    errorResponses: sidebarFolderErrors,
  },
  // The folders of the user's sidebar and what is in them (shared/sidebar-folders.ts). Every change answers with all of
  // them, as they are then.
  r5dctlFoldersList: {
    type: "standard", method: "GET", path: "/otti/folders",
    responses: { [Status.OK]: z.object(sidebarFoldersShape) },
    errorResponses: sidebarFolderErrors,
  },
  // The folders with what they hold: how many chats, and with `chats=true` which. `within`: only that folder and what is
  // in it.
  r5dctlFolderContents: {
    type: "standard", method: "GET", path: "/otti/folders/contents",
    query: z.object({ within: z.string().min(1).max(100).optional(), chats: z.enum(["true", "false"]).optional() }),
    responses: { [Status.OK]: folderContentsSchema },
    errorResponses: sidebarFolderErrors,
  },
  r5dctlFolderCreate: {
    type: "standard", method: "POST", path: "/otti/folders",
    body: z.object({
      // The new folder's ID, chosen by the caller: the same request again finds the same folder.
      id: z.string().uuid().optional(),
      name: z.string().max(1000),
      icon: sidebarFolderIconInput.nullable().optional(),
      // Where it goes: the top level of the list (null), a folder, or a project by its ID or slug; last there, or before one
      // of the folders there.
      parent: sidebarFolderParentInput.optional(),
      before: z.string().max(100).nullable().optional(),
      // What goes in it at once.
      ...sidebarFolderItems,
    }).strict(),
    responses: { [Status.Created]: z.object({ folderId: z.string(), ...sidebarFolderMoved, ...sidebarFoldersShape }) },
    errorResponses: sidebarFolderErrors,
  },
  r5dctlFolderUpdate: {
    type: "standard", method: "PATCH", path: "/otti/folders/:folderId",
    params: z.object({ folderId: z.string() }),
    body: z.object({
      name: z.string().max(1000).optional(),
      // Its icon, all of it: what is left out is automatic, and null makes all of it so.
      icon: sidebarFolderIconInput.nullable().optional(),
      parent: sidebarFolderParentInput.optional(),
      // The folder it comes before, there; null or absent with a new parent: last.
      before: z.string().max(100).nullable().optional(),
    }).strict(),
    responses: { [Status.OK]: z.object(sidebarFoldersShape) },
    errorResponses: sidebarFolderErrors,
  },
  // Deletes nothing it holds: that moves to the folder around it, else to where it is without a folder.
  r5dctlFolderDelete: {
    type: "standard", method: "DELETE", path: "/otti/folders/:folderId",
    params: z.object({ folderId: z.string() }),
    responses: { [Status.OK]: z.object(sidebarFoldersShape) },
    errorResponses: sidebarFolderErrors,
  },
  // Puts chats and projects in a folder, or with null takes them out of theirs.
  r5dctlFolderPlace: {
    type: "standard", method: "PUT", path: "/otti/folders/places",
    body: z.object({ folderId: z.string().max(100).nullable(), ...sidebarFolderItems }).strict(),
    responses: { [Status.OK]: z.object({ ...sidebarFolderMoved, ...sidebarFoldersShape }) },
    errorResponses: sidebarFolderErrors,
  },
  r5dctlAccountStatus: {
    type: "standard",
    method: "GET",
    path: "/otti/account/status",
    responses: {
      [Status.OK]: z.object({
        account: z.object({
          id: z.string(),
          handle: z.string(),
          name: z.string().nullable(),
          origin: z.string(),
        }),
        auth: z.object({
          scopes: z.array(credentialScopeSchema),
          credentialType: z.enum(["device", "api_key", "agent", "session", "mcp"]),
        }),
        models: z.object({
          ready: z.boolean(),
          defaultProvider: z.string().nullable(),
          defaultModelId: z.string().nullable(),
          connections: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              kind: z.enum(["anthropic_api_key", "openai_api_key", "bedrock", "openai_compatible", "open_llm_router", "your_agents"]),
              enabled: z.boolean(),
              isDefault: z.boolean(),
              modelCount: z.number().int().nonnegative(),
            }),
          ),
          agentHosts: z.array(
            z.object({
              id: z.string(),
              label: z.string(),
              live: z.boolean(),
              agents: z.array(
                z.object({
                  kind: z.enum(AGENT_KINDS as [AgentKind, ...AgentKind[]]),
                  signedIn: z.boolean().nullable(),
                }),
              ),
            }),
          ),
          routerOffered: z.boolean(),
          connectCommand: z.string(),
        }),
        workers: z.object({
          ready: z.boolean(),
          defaultWorkerLabel: z.string().nullable(),
          workspaceWorkers: z.array(
            z.object({
              label: z.string(),
              live: z.boolean(),
              liveness: z.enum(["connected", "stale", "disconnected"]),
              // Connected but taking no work, as the workers list says it (expand-only).
              notTakingWork: workerNotTakingWorkSchema.nullable().optional(),
              platform: z.string().nullable(),
              description: z.string().nullable(),
            }),
          ),
          remotes: z.array(
            z.object({
              label: z.string(),
              live: z.boolean(),
              liveness: z.enum(["connected", "stale", "disconnected"]),
              notTakingWork: workerNotTakingWorkSchema.nullable().optional(),
              access: remoteAccessSchema,
            }),
          ),
        }),
        browsers: z.object({
          ready: z.boolean(),
          count: z.number().int().nonnegative(),
          liveCount: z.number().int().nonnegative(),
          defaultBrowser: z.string().nullable(),
        }),
        plan: z.object({
          billingOn: z.boolean(),
          ready: z.boolean(),
          /** The account's plan, `Free` without another; null without billing and for an administrator. */
          name: z.string().nullable(),
          reason: z.string(),
          status: z.string().nullable(),
          trialAvailable: z.boolean(),
        }),
        access: z.object({
          connectedGitProviders: z.array(z.string()),
          gitHostsCount: z.number().int().nonnegative(),
          secretsCount: z.number().int().nonnegative(),
          hasInstructions: z.boolean(),
        }),
        chats: z.object({
          count: z.number().int().nonnegative(),
          hasChat: z.boolean(),
        }),
        ready: z.boolean(),
        urls: z.object({
          app: z.string(),
          models: z.string(),
          agents: z.string(),
          plans: z.string(),
          git: z.string(),
          secrets: z.string(),
          workers: z.string(),
          browser: z.string(),
        }),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  r5dctlWorkspaceSessionStart: {
    type: "standard",
    method: "POST",
    path: "/otti/workspace/sessions/start",
    body: z.object({
      prompt: z.string().trim().min(1),
      worker: z.string().trim().min(1).optional(),
      model: modelIdSchema.optional(),
      ...modelRunOptionFields,
      provider: z.string().trim().min(1).max(200).optional(),
      requestId: z.string().uuid().optional(),
      parentSessionId: z.string().uuid().optional(),
      // `--draft`: the prompt becomes the new conversation's draft and nothing runs until its owner sends it.
      draft: z.boolean().optional(),
    }),
    responses: {
      [Status.Accepted]: r5dctlAcceptedResponseSchema({
        session: z.object({
          id: z.string(),
          name: z.string().nullable(),
          projectId: z.null(),
          branchName: z.null(),
          workerLabel: z.string(),
          createdAt: z.string(),
          updatedAt: z.string(),
        }),
        // Absent for a draft start, which sent nothing.
        input: z.object({
          id: z.string(),
          delivery: z.enum(["immediate", "queued"]),
          execution: z.enum(["started", "starting", "blocked", "queued", "steered", "forced", "quiet"]),
        }).optional(),
        draft: r5dctlStartDraftSchema.optional(),
        url: z.string(),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlSessionStart: {
    type: "standard",
    method: "POST",
    path: "/otti/projects/:projectRef/sessions/start",
    params: z.object({ projectRef: z.string() }),
    body: z
      .object({
        prompt: z.string().trim().min(1),
        worker: z.string().min(1),
        // A model ID (`r5dctl get models`); omitted, the project and branch's
        // default model. The effort defaults to the model's, the speed to
        // Standard and Daybreak to off; the provider is needed only when two
        // providers offer the ID.
        model: modelIdSchema.optional(),
        ...modelRunOptionFields,
        provider: z.string().trim().min(1).max(200).optional(),
        requestId: z.string().uuid(),
        worktree: z.string().trim().min(1).optional(),
        newWorktree: z.string().trim().min(1).optional(),
        source: worktreeSourceSchema.optional(),
        workingTree: projectWorktreeWorkingTreeModeSchema.optional(),
        parentSessionId: z.string().uuid().optional(),
        // For newWorktree: whether its branch creation waits.
        wait: operationWaitSchema,
        // `--draft`: the prompt becomes the new conversation's draft and nothing runs until its owner sends it.
        draft: z.boolean().optional(),
      })
      .superRefine((body, context) => {
        const existing = body.worktree !== undefined;
        const create = body.newWorktree !== undefined || body.source !== undefined || body.workingTree !== undefined;
        if (existing === create || (create && (!body.newWorktree || !body.source || !body.workingTree))) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Provide either worktree, or newWorktree with source and workingTree",
          });
        }
      }),
    responses: {
      // `draft`: the draft a draft start saved its prompt as.
      [Status.Accepted]: z.union([r5dctlAcceptedResponseSchema({ draft: r5dctlStartDraftSchema.optional() }), operationQueuedSchema]),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
      // A new worktree's creation that did not finish (`code`: creation_in_progress,
      // operation_continues once it is recorded; storage_unavailable when nothing was).
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  r5dctlSessionStatus: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/status",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: r5dctlSessionRunResponseSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // A session's questions and environment requests on its current branch and
  // what became of each (`r5dctl session requests`):
  // how an agent learns that the user dismissed one quietly, without telling it.
  r5dctlSessionRequests: {
    type: "standard",
    method: "GET",
    path: "/otti/sessions/:sessionId/requests",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: z.object({ session: r5dctlSessionDescriptionSchema, requests: z.array(r5dctlUserRequestStatusSchema) }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionResume: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/resume",
    params: z.object({ sessionId: z.string() }),
    // --group: whether the sessions stopped together with it continue too; `all`
    // answers what each of them does in `group`.
    body: z.object({ requestId: z.string().min(1).max(200), confirm: z.literal(true), recovery: chatRecoveryRequestSchema.optional(), group: groupChoiceSchema.optional() }).strict(),
    responses: {
      [Status.OK]: r5dctlAcceptedResponseSchema({
        // `restored`: with `group: all`, the session went back to waiting or to idle at once, without a run (`applied`).
        resume: z.object({ requestId: z.string(), status: z.enum(["queued", "applied", "blocked"]), restored: z.enum(["waiting", "idle"]).optional() }),
        group: cascadeResumeResultSchema.optional(),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([continueChoiceRefusalSchema, workspaceMutationConflictSchema]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // `r5dctl session compact`: compactChatSession for the user's r5dctl and
  // agent credentials, as a prompt is.
  r5dctlSessionCompact: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/compact",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ requestId: z.string().min(1).max(200), instructions: compactionInstructionsSchema }).strict(),
    responses: {
      [Status.OK]: sessionCompactionReceiptSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  r5dctlSessionStop: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/stop",
    params: z.object({ sessionId: z.string() }),
    // --subagents and --parent where those are choices; --reason, the user's words
    // for the agent that started it, only from a person's credential and with --parent tell.
    body: z.object({ subagents: subagentChoiceSchema.optional(), parent: parentChoiceSchema.optional(), reason: z.string().max(STOP_REASON_MAX_CHARS).optional() }).strict(),
    responses: {
      [Status.OK]: z.object({ sessionId: z.string(), status: z.literal("stopped") }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: z.union([stopChoiceRefusalSchema, workspaceMutationConflictSchema]),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Rebind a stopped session to another connected worker: the CLI mirror of the
  // composer's worker selector and of the agent's own switch_worker tool.
  r5dctlSessionSetWorker: {
    type: "standard",
    method: "POST",
    path: "/otti/sessions/:sessionId/worker",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ worker: z.string().min(1), wait: operationWaitSchema }),
    responses: {
      [Status.OK]: z.object({ sessionId: z.string(), worker: z.string(), previousWorker: z.string().nullable() }),
      [Status.Accepted]: operationQueuedSchema,
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Coordination claims: atomic ownership of a topic within a project branch,
  // by default the acting session's own; `scope` names a sibling checkout.
  // The acting session is verified from a worker credential; user credentials name it explicitly.
  r5dctlSessionClaimAcquire: {
    type: "standard",
    method: "POST",
    path: "/otti/claims",
    body: z.object({
      topic: sessionClaimTopicSchema,
      sessionId: z.string().min(1).optional(),
      scope: sessionClaimScopeSchema.optional(),
      ttlSeconds: sessionClaimTtlSchema,
      note: z.string().trim().max(500).optional(),
      /** On `held_by_other`, register the acting session to be woken when the claim frees up. */
      notify: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({
        outcome: z.enum(["acquired", "renewed", "held_by_other"]),
        actorSessionId: z.string(),
        claim: sessionClaimSchema,
        ...sessionClaimFenceSchema,
        /** Present when `notify` registered the acting session as a waiter; older servers omit it. `worker` says the acting session has no usable worker: its wake waits for one (`offline`, `not_taking_work`: connected but taking no work) or for the user to select one (`missing`). */
        waiter: z.object({
          registered: z.literal(true),
          expiresAt: z.string(),
          worker: z.object({ label: z.string().nullable(), state: z.enum(["offline", "not_taking_work", "missing"]) }).optional(),
        }).optional(),
      }),
    },
    errorResponses: sessionClaimErrorResponses,
  },
  r5dctlSessionClaimRenew: {
    type: "standard",
    method: "POST",
    path: "/otti/claims/renew",
    body: z.object({
      topic: sessionClaimTopicSchema,
      sessionId: z.string().min(1).optional(),
      scope: sessionClaimScopeSchema.optional(),
      generation: z.number().int().positive(),
      ttlSeconds: sessionClaimTtlSchema,
    }),
    responses: {
      [Status.OK]: z.object({
        outcome: z.enum(["renewed", "not_holder", "stale_generation", "expired", "missing"]),
        actorSessionId: z.string(),
        claim: sessionClaimSchema.nullable(),
        ...sessionClaimFenceSchema,
      }),
    },
    errorResponses: sessionClaimErrorResponses,
  },
  r5dctlSessionClaimRelease: {
    type: "standard",
    method: "POST",
    path: "/otti/claims/release",
    body: z.object({
      topic: sessionClaimTopicSchema,
      sessionId: z.string().min(1).optional(),
      scope: sessionClaimScopeSchema.optional(),
      generation: z.number().int().positive(),
    }),
    responses: {
      [Status.OK]: z.object({
        outcome: z.enum(["released", "not_holder", "stale_generation", "missing"]),
        actorSessionId: z.string(),
        claim: sessionClaimSchema.nullable(),
      }),
    },
    errorResponses: sessionClaimErrorResponses,
  },
  r5dctlSessionClaimsList: {
    type: "standard",
    method: "GET",
    path: "/otti/claims",
    query: z.object({
      sessionId: z.string().min(1).optional(),
      topic: sessionClaimTopicSchema.optional(),
      // The scope as flat query fields; both or neither.
      projectId: z.string().trim().min(1).optional(),
      branchName: z.string().trim().min(1).optional(),
    }),
    responses: {
      [Status.OK]: z.object({
        actorSessionId: z.string(),
        projectId: z.string(),
        projectPath: z.string().optional(),
        branchName: z.string(),
        claims: z.array(sessionClaimSchema),
      }),
    },
    errorResponses: sessionClaimErrorResponses,
  },
  // The absolute path of a project branch checkout on the acting session's
  // bound worker, from the same layout the workspace-session prompt renders.
  r5dctlCheckoutPath: {
    type: "standard",
    method: "GET",
    path: "/otti/checkout-path",
    query: z.object({
      sessionId: z.string().min(1).optional(),
      projectId: z.string().trim().min(1),
      branchName: z.string().trim().min(1),
    }),
    responses: {
      [Status.OK]: z.object({
        actorSessionId: z.string(),
        worker: z.string(),
        projectId: z.string(),
        projectPath: z.string(),
        branchName: z.string(),
        path: z.string(),
      }),
    },
    errorResponses: {
      ...sessionClaimErrorResponses,
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // AI Provider Settings (provider preference + named connections)
  getAiProviderSettings: {
    type: "standard",
    method: "GET",
    path: "/me/ai-provider-settings",
    responses: {
      [Status.OK]: z.object({
        provider: aiProviderSchema.nullable(),
        providerSource: aiProviderSourceSchema.optional(),
        activeConnectionIds: aiProviderActiveConnectionIdsSchema,
        // The account's default model, one of its default connection's models;
        // null or no longer offered: that connection's first model.
        defaultModelId: z.string().nullable().optional(),
        // `isDefault` marks the account's default connection: its provider type
        // and that type's selected connection. `enabled` marks the
        // connections the composer and agents may choose; the default
        // is always enabled.
        connections: z.object({
          anthropic_api_key: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              isDefault: z.boolean(),
              enabled: z.boolean(),
              masked: z.string().optional(),
              ...storedConnectionCatalogFields,
              createdAt: z.number(),
              updatedAt: z.number(),
            }),
          ),
          openai_api_key: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              isDefault: z.boolean(),
              enabled: z.boolean(),
              masked: z.string().optional(),
              ...storedConnectionCatalogFields,
              createdAt: z.number(),
              updatedAt: z.number(),
            }),
          ),
          bedrock: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              isDefault: z.boolean(),
              enabled: z.boolean(),
              region: z.string().optional(),
              ...storedConnectionCatalogFields,
              createdAt: z.number(),
              updatedAt: z.number(),
            }),
          ),
          openai_compatible: z.array(
            z.object({
              id: z.string(),
              name: z.string(),
              isDefault: z.boolean(),
              enabled: z.boolean(),
              baseUrl: z.string().optional(),
              headerNames: z.array(z.string()),
              // The connection Your agents: the server
              // keeps it from the account's agent hosts, managed in Settings →
              // Your agents; its address, headers and models can't be edited.
              yourAgents: z.boolean().optional(),
              ...storedConnectionCatalogFields,
              createdAt: z.number(),
              updatedAt: z.number(),
            }),
          ),
        }),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  createAnthropicApiKeyConnection: {
    type: "standard",
    method: "POST",
    path: "/me/ai-provider-settings/connections/anthropic-api-key",
    body: z.object({
      name: connectionNameSchema,
      apiKey: z.string(),
      modelCatalog: connectionModelCatalogSchema,
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean(), connectionId: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  createOpenAiApiKeyConnection: {
    type: "standard",
    method: "POST",
    path: "/me/ai-provider-settings/connections/openai-api-key",
    body: z.object({
      name: connectionNameSchema,
      apiKey: z.string(),
      modelCatalog: connectionModelCatalogSchema,
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean(), connectionId: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  createBedrockConnection: {
    type: "standard",
    method: "POST",
    path: "/me/ai-provider-settings/connections/bedrock",
    body: z.object({
      name: connectionNameSchema,
      awsAccessKey: z.string().optional(),
      awsSecretKey: z.string().optional(),
      awsSessionToken: z.string().optional(),
      awsRegion: z.string(),
      modelCatalog: connectionModelCatalogSchema,
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean(), connectionId: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  createOpenAiCompatibleConnection: {
    type: "standard",
    method: "POST",
    path: "/me/ai-provider-settings/connections/openai-compatible",
    body: z.object({
      name: connectionNameSchema,
      baseUrl: connectionBaseUrlSchema,
      sourceConnectionId: z.string().min(1).optional(),
      headerChanges: headerChangesSchema.optional(),
      modelCatalog: connectionModelCatalogSchema,
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean(), connectionId: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  updateAnthropicApiKeyConnection: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/anthropic-api-key/:connectionId",
    params: z.object({
      connectionId: z.string(),
    }),
    body: z.object({
      name: connectionNameSchema.optional(),
      apiKey: z.string().optional(),
      modelCatalog: connectionModelCatalogSchema.optional(),
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  updateOpenAiApiKeyConnection: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/openai-api-key/:connectionId",
    params: z.object({
      connectionId: z.string(),
    }),
    body: z.object({
      name: connectionNameSchema.optional(),
      apiKey: z.string().optional(),
      modelCatalog: connectionModelCatalogSchema.optional(),
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  updateBedrockConnection: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/bedrock/:connectionId",
    params: z.object({
      connectionId: z.string(),
    }),
    body: z.object({
      name: connectionNameSchema.optional(),
      awsAccessKey: z.string().optional(),
      awsSecretKey: z.string().optional(),
      awsSessionToken: z.string().nullable().optional(),
      awsRegion: z.string().optional(),
      modelCatalog: connectionModelCatalogSchema.optional(),
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  updateOpenAiCompatibleConnection: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/openai-compatible/:connectionId",
    params: z.object({
      connectionId: z.string(),
    }),
    body: z.object({
      name: connectionNameSchema.optional(),
      baseUrl: connectionBaseUrlSchema.optional(),
      headerChanges: headerChangesSchema.optional(),
      modelCatalog: connectionModelCatalogSchema.optional(),
      defaultEfforts: connectionDefaultEffortsSchema.optional(),
      validate: z.boolean().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  revealOpenAiCompatibleHeader: {
    type: "standard",
    method: "POST",
    path: "/me/ai-provider-settings/connections/openai-compatible/:connectionId/reveal-header",
    params: z.object({ connectionId: z.string().min(1) }),
    body: z.object({ headerName: z.string().min(1) }),
    responses: {
      [Status.OK]: z.object({ value: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: guardedErrorSchema,
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  renameAiProviderConnection: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/:provider/:connectionId/name",
    params: z.object({
      provider: z.enum(["anthropic_api_key", "openai_api_key", "bedrock", "openai_compatible"]),
      connectionId: z.string(),
    }),
    body: z.object({
      name: connectionNameSchema,
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  deleteAiProviderConnection: {
    type: "standard",
    method: "DELETE",
    path: "/me/ai-provider-settings/connections/:provider/:connectionId",
    params: z.object({
      provider: z.enum(["anthropic_api_key", "openai_api_key", "bedrock", "openai_compatible"]),
      connectionId: z.string(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  setActiveAiProviderConnection: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/:provider/active",
    params: z.object({
      provider: z.enum(["anthropic_api_key", "openai_api_key", "bedrock", "openai_compatible"]),
    }),
    body: z.object({
      connectionId: z.string(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // The providers a composer in this project and branch (or the account, with
  // neither) may choose and the models each offers: the enabled
  // connections and the scope's default whose catalogs can be read.
  getModelProviders: {
    type: "standard",
    method: "GET",
    path: "/me/ai-provider-settings/providers",
    query: z.object({
      projectId: z.string().optional(),
      branchName: z.string().optional(),
    }),
    responses: {
      [Status.OK]: z.object({
        // The scope's default provider and its default model at that model's
        // default effort: what a message that names no model runs on. Null
        // when it is not set up.
        defaultConnection: modelConnectionSchema.nullable(),
        defaultSelection: modelSelectionSchema.nullable(),
        // What a new chat here starts with: the model and effort of the last
        // message the user sent from a composer when the scope offers them,
        // else the scope's default. Null without providers.
        initial: modelSelectionSchema.nullable(),
        providers: z.array(
          z.object({
            connection: modelConnectionSchema,
            name: z.string(),
            isDefault: z.boolean(),
            // The provider's default model here: the scope's default model on
            // its default provider, else the provider's first model.
            defaultModel: z.string(),
            // Its catalog's models, in the catalog's order, each ID once.
            models: z.array(offeredModelSchema).min(1),
            // The connection Your agents only: the
            // computers that offer its models, in the order turns try them,
            // each with its connector's name as the connector reports it
            // (`otti-connect`). The model menu names them beside it.
            agentHosts: z.array(z.object({ label: z.string(), connector: z.string() })).optional(),
          }),
        ),
        // The connection Your agents, also while it offers no model: a chat
        // stays with its agent then (shared/your-agents-models.ts).
        // `signedOut`: the agents that aren't on offer because they are
        // signed out on every computer that has them.
        yourAgents: z.object({ connection: modelConnectionSchema, name: z.string(), signedOut: z.array(z.enum(AGENT_KINDS as [AgentKind, ...AgentKind[]])) }).optional(),
        // For the project of a team's own workers, where each message runs on its writer's models: these are the
        // user's own, without those of Your agents, which run only in their own chats (`leavesOutAgents`: they have some).
        teamChat: z.object({ leavesOutAgents: z.boolean() }).optional(),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // Remembers the model and effort a composer sent with.
  setLastModelSelection: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/last-selection",
    body: modelSelectionSchema,
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // Offers a connection in the composer and to agents, or stops offering it. The default is always enabled.
  setAiProviderConnectionEnabled: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/:provider/:connectionId/enabled",
    params: z.object({
      provider: aiProviderSchema,
      connectionId: z.string(),
    }),
    body: z.object({ enabled: z.boolean() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // Offers one of a connection's models in the composer and to agents, or hides
  // it. Turning a model on for a disabled connection enables that connection
  // with only that model; the account's default model stays enabled until
  // another default is chosen.
  setAiProviderModelEnabled: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/:provider/:connectionId/model-enabled",
    params: z.object({
      provider: aiProviderSchema,
      connectionId: z.string(),
    }),
    body: z.object({ modelId: z.string().min(1).max(200), enabled: z.boolean() }).strict(),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // The default effort of one of a connection's models:
  // what a chat or agent that names
  // the model without an effort runs it at, from its next selection on. One of
  // the efforts the model takes; null goes back to the provider's default.
  // The Open LLM Router sheet saves each choice at once with it.
  setAiProviderModelDefaultEffort: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/connections/:provider/:connectionId/default-effort",
    params: z.object({
      provider: aiProviderSchema,
      connectionId: z.string(),
    }),
    body: z.object({ modelId: z.string().min(1).max(200), effort: modelEffortSchema.nullable() }).strict(),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  testAiProviderModel: {
    type: "standard",
    method: "POST",
    path: "/me/ai-provider-settings/test-model",
    body: z.object({
      provider: z.enum(["anthropic_api_key", "openai_api_key", "bedrock", "openai_compatible"]),
      connectionId: z.string().optional(),
      modelId: z.string(),
      prompt: z.string(),
      apiKey: z.string().optional(),
      awsAccessKey: z.string().optional(),
      awsSecretKey: z.string().optional(),
      awsSessionToken: z.string().optional(),
      awsRegion: z.string().optional(),
      baseUrl: connectionBaseUrlSchema.optional(),
      sourceConnectionId: z.string().min(1).optional(),
      headerChanges: headerChangesSchema.optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean(), output: z.string() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string(), modelId: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // Load models: the model IDs an OpenAI-compatible endpoint lists at
  // `{baseUrl}/models`, read with a saved connection's settings or unsaved
  // ones (as testAiProviderModel), with the display name, the efforts, the
  // context window and the output limit each has when the endpoint lists them:
  // `name`, then `efforts` and `defaultEffort` for an ID that takes an effort,
  // `effort` for a pinned ID, and `contextWindow` and `maxOutputTokens`.
  // Other endpoints list none of them.
  loadOpenAiCompatibleModels: {
    type: "standard",
    method: "POST",
    path: "/me/ai-provider-settings/connections/openai-compatible/models",
    body: z.object({
      connectionId: z.string().min(1).optional(),
      baseUrl: connectionBaseUrlSchema.optional(),
      sourceConnectionId: z.string().min(1).optional(),
      headerChanges: headerChangesSchema.optional(),
    }),
    responses: {
      [Status.OK]: z.object({
        models: z.array(
          z.object({
            id: z.string(),
            /** The endpoint's display name for the ID, when it lists one other than the ID. */
            name: z.string().max(MODEL_DISPLAY_NAME_MAX_LENGTH).optional(),
            efforts: z.array(modelEffortSchema).optional(),
            defaultEffort: modelEffortSchema.optional(),
            /** A pinned ID's effort as the endpoint names it, which may be outside r5d's efforts. */
            effort: z.string().max(64).optional(),
            /** The model's context window and output limit in tokens, when the endpoint lists them within the catalog's limits. */
            contextWindow: z.number().int().min(1).max(MAX_CONTEXT_WINDOW).optional(),
            maxOutputTokens: z.number().int().min(1).max(MAX_OUTPUT_TOKENS).optional(),
            /** Optional API-equivalent USD / 1M token pricing preset listed by the endpoint. */
            pricing: modelCostRateSchema.optional(),
          }),
        ),
      }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  // Open LLM Router connections, in
  // Settings → Models. Start and the router's callback are served outside this
  // contract (/api/open-llm-router/start and /callback), since Start sets the
  // flow's cookie. Changes are the browser session's only.
  getOpenLlmRouter: {
    type: "standard",
    method: "GET",
    path: "/me/open-llm-router",
    responses: { [Status.OK]: openLlmRouterStateSchema },
    errorResponses: { [Status.Unauthorized]: openLlmRouterErrorSchema },
  },
  // A flow's preview: the app's models that will be imported and those that won't, the IDs that clash with other connections', and the default choice.
  getOpenLlmRouterFlow: {
    type: "standard",
    method: "GET",
    path: "/me/open-llm-router/flows/:flowId",
    params: z.object({ flowId: z.string().min(1).max(200) }),
    responses: { [Status.OK]: openLlmRouterFlowSchema },
    errorResponses: { [Status.Unauthorized]: openLlmRouterErrorSchema, [Status.NotFound]: openLlmRouterErrorSchema, [Status.Conflict]: openLlmRouterErrorSchema },
  },
  // Finish: the provider connection, created once (or updated, for a reconnect); a repeated Finish returns the same one.
  // `makeDefault` makes the app's main model the account's default (a new connection only); 409 while an imported ID is another connection's.
  finishOpenLlmRouterFlow: {
    type: "standard",
    method: "POST",
    path: "/me/open-llm-router/flows/:flowId/finish",
    params: z.object({ flowId: z.string().min(1).max(200) }),
    body: openLlmRouterFinishSchema,
    responses: { [Status.OK]: openLlmRouterFinishResultSchema },
    errorResponses: {
      [Status.BadRequest]: openLlmRouterErrorSchema,
      [Status.Unauthorized]: openLlmRouterErrorSchema,
      [Status.Forbidden]: openLlmRouterErrorSchema,
      [Status.Conflict]: openLlmRouterErrorSchema,
    },
  },
  // Cancel: the preview's grant is revoked (`revoked: false` while the router can't be reached; r5d keeps trying).
  cancelOpenLlmRouterFlow: {
    type: "standard",
    method: "DELETE",
    path: "/me/open-llm-router/flows/:flowId",
    params: z.object({ flowId: z.string().min(1).max(200) }),
    responses: { [Status.OK]: z.object({ revoked: z.boolean() }) },
    errorResponses: { [Status.Unauthorized]: openLlmRouterErrorSchema, [Status.Forbidden]: openLlmRouterErrorSchema, [Status.NotFound]: openLlmRouterErrorSchema },
  },
  // Refresh, step one: reads the app's manifest again and says what changed, and which imported IDs clash; nothing is applied.
  previewOpenLlmRouterRefresh: {
    type: "standard",
    method: "POST",
    path: "/me/open-llm-router/connections/:connectionId/refresh",
    params: z.object({ connectionId: z.string().min(1).max(200) }),
    body: z.object({}).strict(),
    responses: { [Status.OK]: openLlmRouterRefreshSchema },
    errorResponses: {
      [Status.Unauthorized]: openLlmRouterErrorSchema,
      [Status.Forbidden]: openLlmRouterErrorSchema,
      [Status.NotFound]: openLlmRouterErrorSchema,
      [Status.Conflict]: openLlmRouterErrorSchema,
      [Status.BadGateway]: openLlmRouterErrorSchema,
    },
  },
  // Refresh, step two: applies the revision the user confirmed, while it is still the app's and no imported ID is another connection's.
  applyOpenLlmRouterRefresh: {
    type: "standard",
    method: "POST",
    path: "/me/open-llm-router/connections/:connectionId/refresh/apply",
    params: z.object({ connectionId: z.string().min(1).max(200) }),
    body: z.object({ revision: z.string().min(1).max(200) }).strict(),
    responses: { [Status.OK]: openLlmRouterConnectionSchema },
    errorResponses: {
      [Status.BadRequest]: openLlmRouterErrorSchema,
      [Status.Unauthorized]: openLlmRouterErrorSchema,
      [Status.Forbidden]: openLlmRouterErrorSchema,
      [Status.NotFound]: openLlmRouterErrorSchema,
      [Status.Conflict]: openLlmRouterErrorSchema,
      [Status.BadGateway]: openLlmRouterErrorSchema,
    },
  },
  // Disconnect: revokes the grant; the provider connection stays, and its chats keep their selection.
  disconnectOpenLlmRouterConnection: {
    type: "standard",
    method: "POST",
    path: "/me/open-llm-router/connections/:connectionId/disconnect",
    params: z.object({ connectionId: z.string().min(1).max(200) }),
    body: z.object({}).strict(),
    responses: { [Status.OK]: openLlmRouterConnectionSchema },
    errorResponses: { [Status.Unauthorized]: openLlmRouterErrorSchema, [Status.Forbidden]: openLlmRouterErrorSchema, [Status.NotFound]: openLlmRouterErrorSchema },
  },
  setAiProvider: {
    type: "standard",
    method: "PUT",
    path: "/me/ai-provider-settings/provider",
    body: z.object({
      provider: aiProviderSchema,
      connectionId: z.string().optional(),
      // The default model, one of the connection's models; omitted or
      // null: the connection's first model.
      model: modelIdSchema.nullable().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Unauthorized]: z.object({ error: z.string() }),
    },
  },
  getProjectAiProviderOverride: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/ai-provider-override",
    params: z.object({ projectId: z.string() }),
    responses: {
      [Status.OK]: z.object({
        provider: aiProviderSchema.nullable(),
        providerSource: aiProviderSourceSchema,
        accountProvider: aiProviderSchema.nullable(),
        projectOverride: aiProviderOverrideSchema.nullable(),
        effectiveOverride: aiProviderOverrideSchema.nullable(),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  setProjectAiProviderOverride: {
    type: "standard",
    method: "PUT",
    path: "/projects/:projectId/ai-provider-override",
    params: z.object({ projectId: z.string() }),
    body: z.object({
      provider: aiProviderSchema,
      connectionId: z.string().optional(),
      // The default model, one of the connection's models; omitted or
      // null: the connection's first model.
      model: modelIdSchema.nullable().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  clearProjectAiProviderOverride: {
    type: "standard",
    method: "DELETE",
    path: "/projects/:projectId/ai-provider-override",
    params: z.object({ projectId: z.string() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  getBranchAiProviderOverride: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/branches/:branchName/ai-provider-override",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    responses: {
      [Status.OK]: z.object({
        provider: aiProviderSchema.nullable(),
        providerSource: aiProviderSourceSchema,
        accountProvider: aiProviderSchema.nullable(),
        projectOverride: aiProviderOverrideSchema.nullable(),
        branchOverride: aiProviderOverrideSchema.nullable(),
        effectiveOverride: aiProviderOverrideSchema.nullable(),
      }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  setBranchAiProviderOverride: {
    type: "standard",
    method: "PUT",
    path: "/projects/:projectId/branches/:branchName/ai-provider-override",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    body: z.object({
      provider: aiProviderSchema,
      connectionId: z.string().optional(),
      // The default model, one of the connection's models; omitted or
      // null: the connection's first model.
      model: modelIdSchema.nullable().optional(),
    }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  clearBranchAiProviderOverride: {
    type: "standard",
    method: "DELETE",
    path: "/projects/:projectId/branches/:branchName/ai-provider-override",
    params: z.object({ projectId: z.string(), branchName: z.string() }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },

  // Project-wide environment variables
  getEnv: {
    type: "standard",
    method: "GET",
    path: "/projects/:projectId/env",
    params: z.object({ projectId: z.string() }),
    responses: {
      [Status.OK]: z.record(z.string(), projectEnvValueSchema),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // One variable's value, as a project's Environment page shows it. For a secret's, a browser's person confirms it's them
  // first.
  revealProjectEnvValue: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/env/reveal",
    params: z.object({ projectId: z.string() }),
    body: z.object({ name: z.string().min(1).max(128) }),
    responses: {
      [Status.OK]: z.object({ value: z.string() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Forbidden]: guardedErrorSchema,
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  updateEnv: {
    type: "standard",
    method: "PUT",
    path: "/projects/:projectId/env",
    params: z.object({ projectId: z.string() }),
    body: z.record(z.string(), projectEnvUpdateSchema),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  deleteEnv: {
    type: "standard",
    method: "DELETE",
    path: "/projects/:projectId/env",
    params: z.object({ projectId: z.string() }),
    body: z.object({ names: z.array(z.string()).min(1) }),
    responses: {
      [Status.OK]: z.object({ success: z.boolean() }),
    },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Start a new project with initial prompt and optional file uploads
  startNewProject: {
    type: "standard",
    method: "POST",
    path: "/projects/start",
    contentType: "multipart/form-data",
    body: z.object({
      prompt: z.string().optional(),
      optimisticResponseId: z.string().optional(),
      files: z.array(z.instanceof(File)).optional(),
    }),
    responses: {
      [Status.Created]: z.object({
        projectId: z.string(),
        sessionId: z.string(),
        session: chatSessionSchema,
        uploadedFiles: z.array(z.string()),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },

  // The plan the session's agent shows the user: the synchronized copy
  // of the file it named with show_plan, read at the workspace's published head.
  getSessionPlan: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/plan",
    params: z.object({ sessionId: z.string() }),
    responses: { [Status.OK]: sessionPlanSchema },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },

  // A conversation's recorded files, its
  // owner's view: every record, newest first, with whether its teammates may
  // open it (`shared`) and the owner's choice (`sharing`). The bytes are at
  // `/sessions/:sessionId/file?id=`.
  listSessionFiles: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/files",
    params: z.object({ sessionId: z.string() }),
    query: conversationFilesQuerySchema,
    responses: { [Status.OK]: conversationFilesPageSchema },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The owner's choice for one file: Stop sharing (`withdrawn`), share it
  // again by the rule (`rule`), or Share file (`shared`), which copies a file
  // outside the conversation's own files into its artifacts folder first.
  setSessionFileSharing: {
    type: "standard",
    method: "PUT",
    path: "/sessions/:sessionId/files/:fileId/sharing",
    params: z.object({ sessionId: z.string(), fileId: z.string() }),
    body: z.object({ sharing: z.enum(CONVERSATION_FILE_SHARING) }),
    responses: { [Status.OK]: z.object({ file: conversationFileSchema }) },
    errorResponses: {
      [Status.NotFound]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // The file viewer's Share: how each of the caller's
  // teams opens one file of the caller's conversation (through the conversation it reads, or the file shared with it
  // on its own) and the file's page there; and, unless `measure=0`, the file as it is now, measured on the worker that
  // holds it.
  getSessionFileSharing: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/file-sharing",
    params: z.object({ sessionId: z.string() }),
    query: sharedFileQuerySchema,
    responses: { [Status.OK]: sessionFileSharingSchema },
    errorResponses: fileShareErrorResponses,
  },
  // Shares one file with a team on its own, or moves the team's share of it to the file as it is now: the version
  // teammates open from its page. A file outside the conversation's own files (or one the workspace doesn't
  // synchronize) is shared as a copy in its artifacts folder. Answers how the caller's teams open it now.
  shareSessionFile: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/file-shares",
    params: z.object({ sessionId: z.string() }),
    body: z.object({ team: z.string().min(1).max(100), file: sharedFileRefSchema }),
    responses: { [Status.OK]: sessionFileSharingSchema },
    errorResponses: fileShareErrorResponses,
  },
  // Stops sharing a file shared on its own: its owner, or an admin of its team. The team may still open the file
  // through the conversation, when it reads it.
  removeFileShare: {
    type: "standard",
    method: "DELETE",
    path: "/file-shares/:shareId",
    params: z.object({ shareId: z.string().min(1).max(200) }),
    responses: { [Status.OK]: z.object({ removed: z.literal(true) }) },
    errorResponses: fileShareErrorResponses,
  },

  // MCP Apps host. Browser sessions only.
  getMcpAppsConfig: {
    type: "standard",
    method: "GET",
    path: "/mcp-apps/config",
    responses: { [Status.OK]: mcpAppsConfigSchema },
    errorResponses: { [Status.Forbidden]: z.object({ error: z.string() }) },
  },
  // The stored MCP tool call behind a transcript tool call; never re-executes it.
  getMcpAppToolCall: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/mcp-apps/tool-calls/:toolCallId",
    params: z.object({ sessionId: z.string(), toolCallId: mcpAppToolCallIdSchema }),
    responses: { [Status.OK]: mcpAppToolCallSchema },
    errorResponses: {
      [Status.NotFound]: mcpAppRpcErrorSchema,
      [Status.Forbidden]: mcpAppRpcErrorSchema,
      [Status.BadRequest]: mcpAppRpcErrorSchema,
      [Status.ServiceUnavailable]: mcpAppRpcErrorSchema,
    },
  },
  // The view of an MCP tool call: its UI resource, effective CSP and sandbox URL, or why it falls back to text.
  getMcpAppView: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/mcp-apps/tool-calls/:toolCallId/view",
    params: z.object({ sessionId: z.string(), toolCallId: mcpAppToolCallIdSchema }),
    responses: { [Status.OK]: mcpAppViewSchema },
    errorResponses: {
      [Status.NotFound]: mcpAppRpcErrorSchema,
      [Status.Forbidden]: mcpAppRpcErrorSchema,
      [Status.BadRequest]: mcpAppRpcErrorSchema,
      [Status.ServiceUnavailable]: mcpAppRpcErrorSchema,
    },
  },
  // A view-initiated `tools/call` or `resources/read`, proxied to the view's own MCP server.
  mcpAppRpc: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/mcp-apps/tool-calls/:toolCallId/rpc",
    params: z.object({ sessionId: z.string(), toolCallId: mcpAppToolCallIdSchema }),
    body: mcpAppRpcRequestSchema,
    responses: { [Status.OK]: mcpAppRpcResultSchema },
    errorResponses: {
      [Status.BadRequest]: mcpAppRpcErrorSchema,
      [Status.Forbidden]: mcpAppRpcErrorSchema,
      [Status.NotFound]: mcpAppRpcErrorSchema,
      413: mcpAppRpcErrorSchema,
      [Status.TooManyRequests]: mcpAppRpcErrorSchema,
      [Status.BadGateway]: mcpAppRpcErrorSchema,
      [Status.ServiceUnavailable]: mcpAppRpcErrorSchema,
      [Status.GatewayTimeout]: mcpAppRpcErrorSchema,
    },
  },

  // URL-mode elicitation requests of an MCP tool call (newest first). Browser sessions only.
  listMcpElicitations: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/mcp-elicitations/tool-calls/:toolCallId",
    params: z.object({ sessionId: z.string(), toolCallId: mcpAppToolCallIdSchema }),
    responses: { [Status.OK]: mcpElicitationListSchema },
    errorResponses: { [Status.BadRequest]: mcpElicitationErrorSchema, [Status.Forbidden]: mcpElicitationErrorSchema, [Status.NotFound]: mcpElicitationErrorSchema },
  },
  // The user's answer (Continue, Decline or Cancel) to a pending request; wakes the conversation.
  respondMcpElicitation: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/mcp-elicitations/:elicitationId/respond",
    params: z.object({ sessionId: z.string(), elicitationId: z.string() }),
    body: mcpElicitationRespondSchema,
    responses: { [Status.OK]: mcpElicitationViewSchema },
    errorResponses: {
      [Status.BadRequest]: mcpElicitationErrorSchema,
      [Status.Forbidden]: mcpElicitationErrorSchema,
      [Status.NotFound]: mcpElicitationErrorSchema,
      [Status.Conflict]: mcpElicitationErrorSchema,
    },
  },

  // The files in a chat session's artifacts folder on its selected worker, as they are now. A chat is often open while
  // no connected worker holds that folder, which is no error: the list is then empty and `unavailable` says why.
  listArtifacts: {
    type: "standard",
    method: "GET",
    path: "/sessions/:sessionId/artifacts",
    params: z.object({ sessionId: z.string() }),
    responses: {
      [Status.OK]: z.object({
        artifacts: z.array(
          z.object({
            filename: z.string(),
            type: z.enum(["text", "image", "binary"]),
            size: z.number(),
            modifiedAt: z.string(),
            agentPath: z.string(),
          }),
        ),
        // `no_worker`: the session has none until its first prompt picks one. `worker_offline`: its worker is
        // disconnected. `worker_removed`: its worker is no longer one of the user's. `branch_archived`: its branch is
        // archived, so no worker holds its checkout.
        unavailable: z.enum(["no_worker", "worker_offline", "worker_removed", "branch_archived"]).optional(),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      // Its worker is connected but refused the listing, such as `worker_not_taking_work`.
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      // Its worker is connected but didn't answer, such as `personal_observation_timeout`.
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },

  // A file for a message, in bounded chunks to the worker the message goes to (`workerLabel`, in every operation; the
  // conversation's own without it); no total file byte cap. An upload never replaces a file: the answers' `filename` is
  // the name it is saved under, another one when the folder has a file of its name, and never one of the message's
  // `otherFiles`. `nameFree`: the caller has listed the folder and no file there has the name, so it isn't looked up.
  uploadArtifacts: {
    type: "standard",
    method: "POST",
    path: "/sessions/:sessionId/artifacts",
    params: z.object({ sessionId: z.string() }),
    body: z.discriminatedUnion("op", [
      z.object({ op: z.literal("begin"), transferId: z.string(), filename: z.string(), size: z.number().int().nonnegative(), sha256: z.string().optional(), fileCount: z.number().int().min(1).max(32).optional(), otherFiles: z.array(z.string().max(200)).max(64).optional(), nameFree: z.boolean().optional(), workerLabel: z.string().optional() }),
      z.object({ op: z.literal("write"), transferId: z.string(), offset: z.number().int().nonnegative(), base64: z.string().max(699052), sha256: z.string(), workerLabel: z.string().optional() }),
      z.object({ op: z.literal("finish"), transferId: z.string(), sha256: z.string().optional(), workerLabel: z.string().optional() }),
      z.object({ op: z.enum(["cancel", "status"]), transferId: z.string(), workerLabel: z.string().optional() }),
    ]),
    responses: {
      [Status.OK]: z.object({ transferId: z.string(), nextOffset: z.number(), state: z.string(), worker: z.object({ resourceId: z.string(), label: z.string() }), filename: z.string(), size: z.number() }),
      [Status.Created]: z.object({
        uploaded: z.array(
          z.object({
            filename: z.string(),
            filePath: z.string(),
            agentPath: z.string(),
            type: z.enum(["text", "image", "binary"]),
            mimeType: z.string(),
            size: z.number(),
            sha256: z.string(),
          }),
        ),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      // Its worker can't take it now, such as `artifact_worker_offline` or `selected_worker_unavailable` (no longer one
      // of the user's): `error` says so.
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.ServiceUnavailable]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },

  // A git provider's repositories: the account's,
  // for the new-project picker, and a new one there. A provider the edition
  // doesn't offer, or one without a list of repositories, is 404
  // `git_provider_not_offered`.
  listProviderRepositories: {
    type: "standard",
    method: "GET",
    path: "/user/git-providers/:provider/repositories",
    params: z.object({ provider: z.string() }),
    responses: {
      [Status.OK]: z.object({
        provider: repositoryProviderSchema,
        candidates: z.array(repositoryCandidateSchema),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: codedErrorSchema,
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },

  createProviderRepository: {
    type: "standard",
    method: "POST",
    path: "/user/git-providers/:provider/repositories",
    params: z.object({ provider: z.string() }),
    body: z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      visibility: z.enum(["private", "public"]).default("private"),
    }),
    responses: {
      [Status.Created]: z.object({
        provider: repositoryProviderSchema,
        repository: repositoryCandidateSchema,
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: codedErrorSchema,
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },

  // The account a git provider's connection belongs to: Settings → Git
  // shows it in the provider's section. `connected`: the account connected
  // (GitHub's repository grant); `account`: who it is on the provider, read
  // from the provider (null while it can't be read, with `problem` saying why).
  getGitProviderAccount: {
    type: "standard",
    method: "GET",
    path: "/user/git-providers/:provider/account",
    params: z.object({ provider: z.string() }),
    responses: {
      [Status.OK]: z.object({
        provider: repositoryProviderSchema,
        connected: z.boolean(),
        account: z.object({ login: z.string(), name: z.string().nullable(), url: z.string().nullable(), avatarUrl: z.string().nullable() }).nullable(),
        problem: z.string().nullable(),
      }),
    },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.NotFound]: codedErrorSchema,
    },
  },

  // Host rules: the kinds of the account's
  // git hosts without a provider, each with where it comes from (built in, the
  // installation's from Admin settings, or the account's own), and the
  // account's own: set or removed per host. A built-in host, or one the
  // installation sets, is refused (400 `invalid_git_host_kind`, 409
  // `git_host_kind_installation`).
  listGitHostKinds: {
    type: "standard",
    method: "GET",
    path: "/user/git-host-kinds",
    responses: { [Status.OK]: z.object({ kinds: z.array(effectiveGitHostKindSchema) }) },
    errorResponses: { [Status.Unauthorized]: z.object({ error: z.string() }) },
  },
  setGitHostKind: {
    type: "standard",
    method: "PUT",
    path: "/user/git-host-kinds",
    body: z.object({ host: z.string().trim().min(1).max(300), kind: z.string().trim().min(1).max(40) }),
    responses: { [Status.OK]: z.object({ kinds: z.array(effectiveGitHostKindSchema) }) },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.BadRequest]: codedErrorSchema,
      [Status.Conflict]: codedErrorSchema,
    },
  },
  removeGitHostKind: {
    type: "standard",
    method: "DELETE",
    path: "/user/git-host-kinds",
    query: z.object({ host: z.string().trim().min(1).max(300) }),
    // `removed`: false when the account had set no kind for the host.
    responses: { [Status.OK]: z.object({ removed: z.boolean(), kinds: z.array(effectiveGitHostKindSchema) }) },
    errorResponses: {
      [Status.Unauthorized]: z.object({ error: z.string() }),
      [Status.BadRequest]: codedErrorSchema,
    },
  },

  // Connects an identifying remote to a project that has none, or
  // retries a refused import: a provider's repository (`repository`, GitHub's
  // by its id), an SSH remote or an HTTPS remote. Its identity is unique per
  // user, as for every identifying remote. A
  // project that already has branches keeps its history; the remote is only
  // recorded. `replace` (SSH and HTTPS remotes): the project's remote may be
  // one being set up (its import not started, or failed) in a project without
  // history, which the new one replaces in one step, its deploy key and token
  // deleted as removing it would (`replaced` names them); the project never
  // stands without a remote meanwhile.
  connectProjectRepository: {
    type: "standard",
    method: "POST",
    path: "/projects/:projectId/repository/connect",
    params: z.object({ projectId: z.string() }),
    body: z.object({ remote: projectRemoteInputSchema, replace: z.boolean().optional() }),
    // A provider's repository is imported in the request.
    responses: {
      [Status.OK]: projectRepositoryConnectionSchema.extend({
        replaced: z.object({
          url: z.string(),
          deployKey: z.object({ fingerprint: z.string(), publicKey: z.string() }).nullable(),
          httpsCredential: z.boolean(),
        }).optional(),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: workspaceMutationConflictSchema,
      // The recorded import did not finish yet (`code`: import_pending,
      // operation_continues): repeating the request continues it.
      [Status.ServiceUnavailable]: codedErrorSchema,
    },
  },

  // Host keys: Check access reads the key a host presents when none is
  // pinned yet, and a failed operation records a changed one; either is pinned
  // once the user confirms its fingerprint here.
  confirmGitHostKey: {
    type: "standard",
    method: "POST",
    path: "/user/git-hosts/host-key/confirm",
    body: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.number().int().min(1).max(65535).default(22),
      // The fingerprint the user saw: a key that changed meanwhile is not pinned.
      fingerprint: z.string().min(1).max(200),
    }),
    responses: {
      [Status.OK]: gitSshHostKeySchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // The host keys the user confirmed (Settings → Git, SSH host keys), like
  // ~/.ssh/known_hosts: one per host and port, each with the projects whose
  // SSH remote names that host. Keys of hosts that publish them (github.com,
  // gitlab.com and bitbucket.org on port 22) are pinned without asking and are
  // not listed, nor are keys read but never confirmed.
  listGitSshHostKeys: {
    type: "standard",
    method: "GET",
    path: "/user/git-ssh-host-keys",
    responses: {
      [Status.OK]: z.object({ hostKeys: z.array(gitSshHostKeyEntrySchema) }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Forgets the host key the user confirmed for a host, and a changed key
  // waiting for confirmation. Until the user confirms the host's key again,
  // nothing r5d runs reaches the host with r5d's keys (Check access, imports,
  // remote reads, Pull, Push, agents' git commands), and the next Check access
  // reads the key the host presents for the user to confirm. Refused while
  // projects' SSH remotes name the host unless `confirm` says they wait for
  // that confirmation (409 lists them). A published host's keys can't be
  // removed (400). `removed`: false when no key was confirmed for the host.
  removeGitSshHostKey: {
    type: "standard",
    method: "DELETE",
    path: "/user/git-ssh-host-keys",
    query: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.coerce.number().int().min(1).max(65535).default(22),
      confirm: z.enum(["true", "false"]).optional(),
    }),
    responses: {
      [Status.OK]: z.object({
        removed: z.boolean(),
        fingerprint: z.string().nullable(),
        projects: z.array(z.object({ id: z.string(), slug: z.string(), url: z.string() })),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string(), code: z.string().optional() }),
      [Status.Conflict]: z.object({ error: z.string(), projects: z.array(z.object({ id: z.string(), slug: z.string(), url: z.string() })) }),
    },
  },
  // Account SSH keys (Settings → Git hosts): one r5d-generated key per
  // host and port that acts as the user on that host, for every project from
  // it without its own deploy key and for agents' git commands anywhere.
  listGitHosts: {
    type: "standard",
    method: "GET",
    path: "/user/git-hosts",
    responses: {
      [Status.OK]: z.object({ hosts: z.array(gitHostSchema) }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Generates the account key for a host and reads the host's key.
  addGitHost: {
    type: "standard",
    method: "POST",
    path: "/user/git-hosts",
    body: z.object({ host: z.string().trim().min(1).max(253), port: z.number().int().min(1).max(65535).default(22) }),
    responses: {
      [Status.Created]: gitHostSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string() }),
    },
  },
  // Connects to the host with the account key (a replacement waiting for
  // Check access is the one tested, and becomes the key once the host accepts
  // it). With a repository path or SSH URL, also checks read and write access
  // to that repository.
  checkGitHostAccess: {
    type: "standard",
    method: "POST",
    path: "/user/git-hosts/check",
    body: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.number().int().min(1).max(65535).default(22),
      repository: z.string().trim().max(2048).optional(),
    }),
    responses: {
      [Status.OK]: z.object({ host: gitHostSchema, check: gitHostCheckSchema }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), code: z.string().optional() }),
    },
  },
  // Generates a replacement account key, used once Check access passes with it.
  replaceGitHostKey: {
    type: "standard",
    method: "POST",
    path: "/user/git-hosts/replace",
    body: z.object({ host: z.string().trim().min(1).max(253), port: z.number().int().min(1).max(65535).default(22) }),
    responses: {
      [Status.OK]: gitHostSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // Discards a replacement account key that is waiting for Check access.
  cancelGitHostKeyReplacement: {
    type: "standard",
    method: "DELETE",
    path: "/user/git-hosts/pending",
    query: z.object({ host: z.string().trim().min(1).max(253), port: z.coerce.number().int().min(1).max(65535).default(22) }),
    responses: {
      [Status.OK]: gitHostSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // Deletes the account key of a host. Refused while projects use it unless
  // `confirm` says those projects lose remote access (409 lists them).
  deleteGitHost: {
    type: "standard",
    method: "DELETE",
    path: "/user/git-hosts",
    query: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.coerce.number().int().min(1).max(65535).default(22),
      confirm: z.enum(["true", "false"]).optional(),
    }),
    responses: {
      [Status.OK]: z.object({ removed: z.boolean(), fingerprint: z.string().nullable() }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), projects: z.array(z.object({ id: z.string(), slug: z.string(), url: z.string() })) }),
    },
  },
  // SSH host aliases (Settings → Git): per
  // host and port that remote URLs name, the address r5d connects to instead,
  // like HostName and Port in an SSH config's Host block, wherever it runs ssh
  // for the account (imports, Check access, host key reads, remote reads,
  // Pull and Push, agents' git commands with r5d's keys).
  listGitHostAliases: {
    type: "standard",
    method: "GET",
    path: "/user/git-host-aliases",
    responses: {
      [Status.OK]: z.object({ aliases: z.array(gitHostAliasSchema) }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Sets (or changes) a host's alias, then reads the host key where it now
  // points: a key other than the pinned one waits for confirmation (`hostKey`).
  setGitHostAlias: {
    type: "standard",
    method: "PUT",
    path: "/user/git-host-aliases",
    body: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.number().int().min(1).max(65535).optional(),
      hostName: z.string().trim().min(1).max(253),
      hostPort: z.number().int().min(1).max(65535).optional(),
    }),
    responses: {
      [Status.OK]: z.object({ alias: gitHostAliasSchema, hostKey: gitSshHostKeySchema }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Account HTTPS credentials (Settings → Git, HTTPS hosts): per host and port, a username and
  // access token for every HTTPS remote there without a credential of its own
  // and for agents' git commands anywhere. No route returns a token.
  listGitHttpsHosts: {
    type: "standard",
    method: "GET",
    path: "/user/git-https-hosts",
    responses: {
      [Status.OK]: z.object({ hosts: z.array(gitHttpsHostSchema) }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
    },
  },
  // Saves the account's credential for a host, replacing the one it had.
  setGitHttpsHost: {
    type: "standard",
    method: "PUT",
    path: "/user/git-https-hosts",
    body: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.number().int().min(1).max(65535).optional(),
      username: z.string().max(256).optional(),
      token: z.string().min(1).max(4096),
    }),
    responses: {
      [Status.OK]: gitHttpsHostSchema,
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
  // Check access of the account's credential for a host on one of its
  // repositories (a path or an HTTPS URL there): read with `git ls-remote`,
  // write with a dry-run push, which changes nothing.
  checkGitHttpsHostAccess: {
    type: "standard",
    method: "POST",
    path: "/user/git-https-hosts/check",
    body: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.number().int().min(1).max(65535).optional(),
      repository: z.string().trim().min(1).max(2048),
    }),
    responses: {
      [Status.OK]: z.object({
        host: gitHttpsHostSchema,
        check: z.object({ checkedAt: z.string(), repository: z.string(), read: remoteAccessResultSchema, write: remoteAccessResultSchema.nullable() }),
      }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.NotFound]: z.object({ error: z.string() }),
    },
  },
  // Deletes the account's credential for a host. Refused while projects use it
  // unless `confirm` says they lose it (409 lists them).
  deleteGitHttpsHost: {
    type: "standard",
    method: "DELETE",
    path: "/user/git-https-hosts",
    query: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.coerce.number().int().min(1).max(65535).default(443),
      confirm: z.enum(["true", "false"]).optional(),
    }),
    responses: {
      [Status.OK]: z.object({ removed: z.boolean() }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
      [Status.Conflict]: z.object({ error: z.string(), projects: z.array(z.object({ id: z.string(), slug: z.string(), url: z.string() })) }),
    },
  },
  // Removes a host's alias: r5d connects to the host itself again.
  deleteGitHostAlias: {
    type: "standard",
    method: "DELETE",
    path: "/user/git-host-aliases",
    query: z.object({
      host: z.string().trim().min(1).max(253),
      port: z.coerce.number().int().min(1).max(65535).default(22),
    }),
    responses: {
      [Status.OK]: z.object({ removed: z.boolean() }),
    },
    errorResponses: {
      [Status.Forbidden]: z.object({ error: z.string() }),
      [Status.BadRequest]: z.object({ error: z.string() }),
    },
  },
});
