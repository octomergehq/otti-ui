import { z } from "zod";
import { modelSpeedSchema } from "@ricsam/r5d-api/model-options";
import { modelMakerSchema } from "./model-maker";
import {
  modelCostRateSchema,
  modelPriceSourceSchema,
  modelUsageConnectionKindSchema,
} from "./model-pricing";

export const TOKEN_USAGE_WINDOWS = ["24h", "7d", "30d", "90d"] as const;
export type TokenUsageWindow = (typeof TOKEN_USAGE_WINDOWS)[number];
export const tokenUsageWindowSchema = z.enum(TOKEN_USAGE_WINDOWS);

export const tokenUsageQuerySchema = z.object({
  window: tokenUsageWindowSchema.optional(),
  projectId: z.string().max(200).optional(),
  connectionKey: z.string().max(240).optional(),
  tz: z.string().max(100).optional(),
});
export type TokenUsageQuery = z.infer<typeof tokenUsageQuerySchema>;

export const tokenUsageEffortBucketSchema = z.object({
  effort: z.string(),
  label: z.string(),
  costUsd: z.number(),
  tokens: z.number(),
  steps: z.number().int().nonnegative(),
  shareCost: z.number(),
  shareTokens: z.number(),
});
export type TokenUsageEffortBucket = z.infer<typeof tokenUsageEffortBucketSchema>;

export const tokenUsageConnectionRowSchema = z.object({
  key: z.string(),
  connectionId: z.string().nullable(),
  name: z.string(),
  kind: modelUsageConnectionKindSchema,
  sessions: z.number().int().nonnegative(),
  steps: z.number().int().nonnegative(),
  tokens: z.number(),
  pricedTokens: z.number(),
  unpricedTokens: z.number(),
  costUsd: z.number(),
  unpriced: z.boolean(),
  shareCost: z.number(),
  shareTokens: z.number(),
});
export type TokenUsageConnectionRow = z.infer<typeof tokenUsageConnectionRowSchema>;

export const tokenUsageSeriesPointSchema = z.object({
  bucket: z.string(),
  label: z.string(),
  fullLabel: z.string(),
  totalUsd: z.number(),
  totalTokens: z.number(),
  steps: z.number().int().nonnegative(),
  cacheHitRate: z.number().nullable(),
  byConnection: z.record(z.string(), z.object({ costUsd: z.number(), tokens: z.number() })),
});
export type TokenUsageSeriesPoint = z.infer<typeof tokenUsageSeriesPointSchema>;

export const tokenUsageModelSeriesPointSchema = z.object({
  bucket: z.string(),
  label: z.string(),
  fullLabel: z.string(),
  costUsd: z.number(),
  tokens: z.number(),
});

export const tokenUsageModelRowSchema = z.object({
  modelId: z.string(),
  displayName: z.string(),
  maker: modelMakerSchema.nullable(),
  connectionKey: z.string(),
  connectionId: z.string().nullable(),
  connectionName: z.string(),
  connectionKind: modelUsageConnectionKindSchema,
  priceSource: modelPriceSourceSchema,
  rate: modelCostRateSchema.nullable(),
  sessions: z.number().int().nonnegative(),
  steps: z.number().int().nonnegative(),
  processedTokens: z.number(),
  uncachedInputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheWriteTokens: z.number(),
  outputTokens: z.number(),
  cacheHitRate: z.number().nullable(),
  cacheSavingsUsd: z.number(),
  costUsd: z.number(),
  uncachedInputUsd: z.number(),
  cacheReadUsd: z.number(),
  cacheWriteUsd: z.number(),
  outputUsd: z.number(),
  effectivePerMillionUsd: z.number().nullable(),
  shareCost: z.number(),
  shareTokens: z.number(),
  series: z.array(tokenUsageModelSeriesPointSchema),
  byEffort: z.array(
    z.object({
      effort: z.string(),
      label: z.string(),
      costUsd: z.number(),
      tokens: z.number(),
      steps: z.number().int().nonnegative(),
    }),
  ),
  /** By the speed it ran at. `rate` is Standard's: another speed costs a multiple of it (`speedPriceMultiplier`). */
  bySpeed: z.array(
    z.object({
      speed: modelSpeedSchema,
      label: z.string(),
      costUsd: z.number(),
      tokens: z.number(),
      steps: z.number().int().nonnegative(),
    }),
  ),
  byProject: z.array(
    z.object({
      projectId: z.string().nullable(),
      name: z.string(),
      costUsd: z.number(),
      tokens: z.number(),
      sessions: z.number().int().nonnegative(),
    }),
  ),
});
export type TokenUsageModelRow = z.infer<typeof tokenUsageModelRowSchema>;

export const tokenUsageProjectRowSchema = z.object({
  projectId: z.string().nullable(),
  name: z.string(),
  sessions: z.number().int().nonnegative(),
  steps: z.number().int().nonnegative(),
  processedTokens: z.number(),
  cacheHitRate: z.number().nullable(),
  costUsd: z.number(),
  shareCost: z.number(),
  shareTokens: z.number(),
  topModels: z.array(z.string()),
});
export type TokenUsageProjectRow = z.infer<typeof tokenUsageProjectRowSchema>;

export const tokenUsageResponseSchema = z.object({
  window: tokenUsageWindowSchema,
  tz: z.string(),
  rangeStart: z.string(),
  rangeEnd: z.string(),
  granularity: z.enum(["hour", "day"]),
  backfilling: z.boolean(),
  zeroSubscriptionCosts: z.boolean(),
  totals: z.object({
    totalUsd: z.number(),
    pricedTokens: z.number(),
    unpricedTokens: z.number(),
    unpricedShare: z.number(),
    unpricedModelCount: z.number().int().nonnegative(),
    processedTokens: z.number(),
    uncachedInputTokens: z.number(),
    cacheReadTokens: z.number(),
    cacheWriteTokens: z.number(),
    outputTokens: z.number(),
    cacheHitRate: z.number().nullable(),
    cacheSavingsUsd: z.number(),
    sessions: z.number().int().nonnegative(),
    steps: z.number().int().nonnegative(),
  }),
  byTokenType: z.object({
    uncachedInputUsd: z.number(),
    cacheReadUsd: z.number(),
    cacheWriteUsd: z.number(),
    outputUsd: z.number(),
    uncachedInputTokens: z.number(),
    cacheReadTokens: z.number(),
    cacheWriteTokens: z.number(),
    outputTokens: z.number(),
  }),
  byEffort: z.array(tokenUsageEffortBucketSchema),
  byConnection: z.array(tokenUsageConnectionRowSchema),
  series: z.array(tokenUsageSeriesPointSchema),
  byModel: z.array(tokenUsageModelRowSchema),
  byProject: z.array(tokenUsageProjectRowSchema),
  filterOptions: z.object({
    projects: z.array(z.object({ id: z.string(), name: z.string() })),
    connections: z.array(z.object({ key: z.string(), name: z.string(), kind: modelUsageConnectionKindSchema })),
  }),
});
export type TokenUsageResponse = z.infer<typeof tokenUsageResponseSchema>;

export const modelPriceEntrySchema = z.object({
  modelId: z.string(),
  requestModelId: z.string().nullable(),
  displayName: z.string(),
  maker: modelMakerSchema.nullable(),
  connectionId: z.string().nullable(),
  connectionName: z.string(),
  connectionKind: modelUsageConnectionKindSchema,
  configured: z.boolean(),
  seenInUsage: z.boolean(),
  source: modelPriceSourceSchema,
  rate: modelCostRateSchema.nullable(),
  presetRate: modelCostRateSchema.nullable(),
  presetSource: z.enum(["router_preset", "otti_connect_preset", "api_preset"]).nullable(),
  customRate: modelCostRateSchema.nullable(),
});
export type ModelPriceEntry = z.infer<typeof modelPriceEntrySchema>;

export const modelPricesResponseSchema = z.object({
  zeroSubscriptionCosts: z.boolean(),
  customOverrideCount: z.number().int().nonnegative(),
  unpricedCount: z.number().int().nonnegative(),
  presets: z.object({
    router: z.object({ modelCount: z.number().int().nonnegative(), activeCount: z.number().int().nonnegative() }),
    ottiConnect: z.object({ modelCount: z.number().int().nonnegative(), activeCount: z.number().int().nonnegative() }),
    directApi: z.object({ modelCount: z.number().int().nonnegative(), customCount: z.number().int().nonnegative() }),
  }),
  models: z.array(modelPriceEntrySchema),
});
export type ModelPricesResponse = z.infer<typeof modelPricesResponseSchema>;

export const updateModelPricesBodySchema = z.object({
  zeroSubscriptionCosts: z.boolean().optional(),
  overrides: z.record(z.string().min(1).max(200), modelCostRateSchema.nullable()).optional(),
  resetAll: z.boolean().optional(),
});
export type UpdateModelPricesBody = z.infer<typeof updateModelPricesBodySchema>;

export const sessionUsageTargetSchema = z
  .union([
    z.object({ kind: z.literal("project"), projectId: z.string(), branchName: z.string() }),
    z.object({
      kind: z.literal("workspace"),
      ownerUserId: z.string(),
      rootProfile: z.enum(["visible_projects", "canonical_sync"]),
    }),
    z.object({ kind: z.literal("team"), team: z.string() }),
    // A published conversation's session, for anyone reading it: its public page.
    z.object({ kind: z.literal("public") }),
  ])
  .nullable();
export type SessionUsageTarget = z.infer<typeof sessionUsageTargetSchema>;

export const sessionUsageTreeNodeSchema = z.object({
  sessionId: z.string(),
  parentSessionId: z.string().nullable(),
  depth: z.number().int().nonnegative(),
  isLastChild: z.boolean(),
  ancestorHasMore: z.array(z.boolean()),
  name: z.string(),
  status: z.enum(["idle", "queued", "running", "waiting", "blocked", "passive", "deleted"]),
  primaryModel: z
    .object({
      modelId: z.string(),
      displayName: z.string(),
      maker: modelMakerSchema.nullable(),
      effort: z.string().nullable(),
    })
    .nullable(),
  modelCount: z.number().int().nonnegative(),
  steps: z.number().int().nonnegative(),
  cacheHitRate: z.number().nullable(),
  processedTokens: z.number(),
  costUsd: z.number(),
  hasUnpriced: z.boolean(),
  target: sessionUsageTargetSchema,
});
export type SessionUsageTreeNode = z.infer<typeof sessionUsageTreeNodeSchema>;

export const sessionUsageModelSummarySchema = z.object({
  modelId: z.string(),
  displayName: z.string(),
  maker: modelMakerSchema.nullable(),
  /** The connection it ran on, and where its price comes from, which can name the connection too: only in the owner's
   * own read. Everyone else who reads the chat reads the model. */
  connectionName: z.string().optional(),
  connectionKind: modelUsageConnectionKindSchema.optional(),
  priceSource: modelPriceSourceSchema.optional(),
  rate: modelCostRateSchema.nullable(),
  steps: z.number().int().nonnegative(),
  processedTokens: z.number(),
  costUsd: z.number(),
  hasUnpriced: z.boolean(),
});
export type SessionUsageModelSummary = z.infer<typeof sessionUsageModelSummarySchema>;

export const sessionUsageResponseSchema = z.object({
  sessionId: z.string(),
  name: z.string(),
  projectId: z.string().nullable(),
  projectSlug: z.string().nullable(),
  branchName: z.string().nullable(),
  parentSessionId: z.string().nullable(),
  rootSessionId: z.string(),
  rootSessionName: z.string().nullable(),
  rootSessionTarget: sessionUsageTargetSchema,
  subagentCount: z.number().int().nonnegative(),
  runningSubagentCount: z.number().int().nonnegative(),
  zeroSubscriptionCosts: z.boolean(),
  total: z.object({
    costUsd: z.number(),
    pricedTokens: z.number(),
    unpricedTokens: z.number(),
    processedTokens: z.number(),
    uncachedInputTokens: z.number(),
    cacheReadTokens: z.number(),
    cacheWriteTokens: z.number(),
    outputTokens: z.number(),
    cacheHitRate: z.number().nullable(),
    cacheSavingsUsd: z.number(),
    steps: z.number().int().nonnegative(),
    hasUnpriced: z.boolean(),
    /** The compactions' summary requests among `steps`, across the tree: how many reported their usage, their
     * tokens and their cost. */
    compactions: z.object({
      requests: z.number().int().nonnegative(),
      processedTokens: z.number(),
      costUsd: z.number(),
      hasUnpriced: z.boolean(),
    }),
  }),
  self: z.object({
    costUsd: z.number(),
    processedTokens: z.number(),
    steps: z.number().int().nonnegative(),
    shareCost: z.number(),
    shareTokens: z.number(),
  }),
  subagents: z.object({
    costUsd: z.number(),
    processedTokens: z.number(),
    steps: z.number().int().nonnegative(),
    shareCost: z.number(),
    shareTokens: z.number(),
  }),
  tree: z.array(sessionUsageTreeNodeSchema),
  byModel: z.array(sessionUsageModelSummarySchema),
  /** In a team's own chat, what each member's own API key paid, the most first, at the prices they set. Absent in
   * everyone's own chats, which nobody else pays for. */
  byPerson: z
    .array(
      z.object({
        person: z.object({ id: z.string(), name: z.string(), handle: z.string(), avatarUrl: z.string().nullable() }),
        costUsd: z.number(),
        processedTokens: z.number(),
        steps: z.number().int().nonnegative(),
        hasUnpriced: z.boolean(),
      }),
    )
    .optional(),
});
export type SessionUsageResponse = z.infer<typeof sessionUsageResponseSchema>;
