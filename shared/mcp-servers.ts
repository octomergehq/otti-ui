import { z } from "zod";

/**
 * Account MCP server registry contract. Shared by the server's product API
 * and the settings UI. Secrets are write-only: no response ever carries a
 * bearer token, OAuth token or client secret, only whether one is configured.
 */

/** Server slugs are the names agents look up and call a server's tools by
 * (`lookup_mcp`, `call_mcp`): lowercase, at most 16 characters, no
 * `__` and no trailing `_`. */
export const MCP_SLUG_PATTERN = /^[a-z][a-z0-9_]{0,15}$/;
export const mcpSlugSchema = z
  .string()
  .regex(MCP_SLUG_PATTERN, "Use 1-16 lowercase letters, digits or underscores, starting with a letter")
  .refine((slug) => !slug.includes("__") && !slug.endsWith("_"), "Slugs cannot contain \"__\" or end with \"_\"");

export const mcpAuthTypeSchema = z.enum(["none", "bearer", "oauth"]);
export const mcpServerHealthSchema = z.enum(["unknown", "ok", "auth_required", "error"]);
export const mcpProjectScopeSchema = z.enum(["all", "selected"]);
export const mcpProtocolEraSchema = z.enum(["modern", "legacy"]);
export const mcpTransportKindSchema = z.enum(["streamable", "sse"]);

export const mcpServerUrlSchema = z.string().trim().url().max(2048);

/** One tool as the settings page shows it. `offered` says whether agents
 * can look it up and call it: false for tools models never see (app-only
 * tools and tools whose schema could not be normalized, see
 * `unavailableReason`). */
export const mcpToolViewSchema = z.object({
  name: z.string(),
  offered: z.boolean(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  /** `_meta.ui.visibility`; absent means ["model", "app"]. */
  visibility: z.array(z.string()),
  modelVisible: z.boolean(),
  /** False when the user disabled the tool in settings. */
  enabled: z.boolean(),
  unavailableReason: z.string().nullable(),
  /** Declares an MCP Apps view (`_meta.ui.resourceUri`). */
  hasApp: z.boolean(),
  annotations: z
    .object({
      readOnlyHint: z.boolean().optional(),
      destructiveHint: z.boolean().optional(),
      idempotentHint: z.boolean().optional(),
      openWorldHint: z.boolean().optional(),
    })
    .nullable(),
});

export const mcpServerCredentialViewSchema = z.object({
  bearerConfigured: z.boolean(),
  oauthConnected: z.boolean(),
  oauthIssuer: z.string().nullable(),
  oauthScope: z.string().nullable(),
  oauthExpiresAt: z.string().nullable(),
  /** An authorization was started and has not completed or expired. */
  oauthPending: z.boolean(),
});

export const mcpServerProtocolViewSchema = z.object({
  era: mcpProtocolEraSchema,
  version: z.string().nullable(),
  transport: mcpTransportKindSchema,
  serverName: z.string().nullable(),
  serverVersion: z.string().nullable(),
  probedAt: z.string(),
});

export const mcpServerViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  url: z.string(),
  authType: mcpAuthTypeSchema,
  enabled: z.boolean(),
  projectScope: mcpProjectScopeSchema,
  projectIds: z.array(z.string()),
  disabledTools: z.array(z.string()),
  health: mcpServerHealthSchema,
  /** Sanitized: never a URL with a query, a credential or server-provided text. */
  healthDetail: z.string().nullable(),
  healthCheckedAt: z.string().nullable(),
  credential: mcpServerCredentialViewSchema,
  protocol: mcpServerProtocolViewSchema.nullable(),
  /** Third-party server instructions (bounded), shown for review. */
  instructions: z.string().nullable(),
  tools: z.array(mcpToolViewSchema),
  toolsFetchedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const mcpServerListSchema = z.object({
  servers: z.array(mcpServerViewSchema),
  oauth: z.object({
    redirectUri: z.string(),
    /** The Client ID Metadata Document URL, or null when this origin cannot publish one (not HTTPS). */
    clientMetadataUrl: z.string().nullable(),
  }),
});

export const mcpServerCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: mcpSlugSchema,
  url: mcpServerUrlSchema,
  authType: mcpAuthTypeSchema,
  enabled: z.boolean().optional(),
  projectScope: mcpProjectScopeSchema.optional(),
  projectIds: z.array(z.string().min(1)).max(500).optional(),
  /** Write-only. Only for `bearer` servers. */
  bearerToken: z.string().min(1).max(16_384).optional(),
});

/** Omitted fields are unchanged. Changing the URL or auth type clears the
 * cached discovery, tool list and OAuth authorization. The saved bearer token
 * goes only to the origin it was saved for: with another scheme, host or port
 * the change has to bring the token (saved-key-address.ts). */
export const mcpServerUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  slug: mcpSlugSchema.optional(),
  url: mcpServerUrlSchema.optional(),
  authType: mcpAuthTypeSchema.optional(),
  enabled: z.boolean().optional(),
  projectScope: mcpProjectScopeSchema.optional(),
  projectIds: z.array(z.string().min(1)).max(500).optional(),
  /** Original MCP tool names to hide from agents. */
  disabledTools: z.array(z.string().min(1).max(512)).max(2000).optional(),
  /** Write-only. Only for `bearer` servers. */
  bearerToken: z.string().min(1).max(16_384).optional(),
});

/** `null` removes the saved token. */
export const mcpBearerTokenUpdateSchema = z.object({ token: z.string().min(1).max(16_384).nullable() });

export const mcpOAuthStartSchema = z.object({
  /** Same-origin path the callback returns to; defaults to /settings. */
  returnTo: z.string().max(2048).optional(),
});
export const mcpOAuthStartResultSchema = z.discriminatedUnion("status", [
  /** Navigate the browser to the authorization server. */
  z.object({ status: z.literal("redirect"), authorizationUrl: z.string() }),
  /** Stored credentials were still valid or refreshed; nothing to do. */
  z.object({ status: z.literal("authorized"), server: mcpServerViewSchema }),
]);

export const mcpServerErrorSchema = z.object({ error: z.string(), code: z.string().optional() });

export type McpAuthType = z.infer<typeof mcpAuthTypeSchema>;
export type McpServerHealth = z.infer<typeof mcpServerHealthSchema>;
export type McpProjectScope = z.infer<typeof mcpProjectScopeSchema>;
export type McpToolView = z.infer<typeof mcpToolViewSchema>;
export type McpServerView = z.infer<typeof mcpServerViewSchema>;
export type McpServerList = z.infer<typeof mcpServerListSchema>;
export type McpServerCreate = z.infer<typeof mcpServerCreateSchema>;
export type McpServerUpdate = z.infer<typeof mcpServerUpdateSchema>;
export type McpOAuthStartResult = z.infer<typeof mcpOAuthStartResultSchema>;

/** Query parameters the OAuth callback appends to the settings page. The
 * values are fixed codes, never text from the authorization server. */
export const MCP_OAUTH_RESULT_PARAM = "mcpOAuth";
export const MCP_OAUTH_SERVER_PARAM = "mcpServer";
export const MCP_OAUTH_RESULT_CODES = [
  "connected",
  "denied",
  "expired",
  "issuer_mismatch",
  "failed",
] as const;
export type McpOAuthResultCode = (typeof MCP_OAUTH_RESULT_CODES)[number];
