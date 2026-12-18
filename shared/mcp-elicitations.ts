import { z } from "zod";
import type { McpFormSchema } from "./mcp-elicitation-form";

/**
 * URL-mode elicitation requests of MCP tool calls, as the chat shows them.
 * The message is third-party text and the URL is shown in full; r5d never
 * fetches it or opens it by itself.
 */
export const MCP_ELICITATION_ACTIONS = ["accept", "decline", "cancel"] as const;
export const mcpElicitationActionSchema = z.enum(MCP_ELICITATION_ACTIONS);
export type McpElicitationAction = z.infer<typeof mcpElicitationActionSchema>;

export const mcpElicitationRespondSchema = z.object({ action: mcpElicitationActionSchema,
  content: z.record(z.string().max(200), z.record(z.string().max(128), z.union([z.string().max(8192), z.number().finite(), z.boolean(), z.array(z.string().max(256)).max(100)]))).optional(),
}).strict();

export const mcpElicitationViewSchema = z.object({
  id: z.string(),
  toolCallId: z.string().nullable(),
  round: z.number().int(),
  /** `input_required` (2026-07-28), `url_required` (2025-11-25 error) or `in_request` (2025-11-25, answered while the call waits). */
  kind: z.enum(["input_required", "url_required", "in_request"]),
  state: z.enum(["pending", "accepted", "declined", "cancelled", "continuing", "settled", "superseded", "expired"]),
  action: mcpElicitationActionSchema.nullable(),
  serverName: z.string(),
  requests: z.array(z.object({ message: z.string(), url: z.string(), host: z.string() })),
  forms: z.array(z.object({ key: z.string(), message: z.string(), schema: z.object({ type: z.literal("object"), required: z.array(z.string().max(128)).max(32),
    properties: z.record(z.string().max(128), z.object({ type: z.enum(["string", "number", "integer", "boolean", "array"]),
      title: z.string().max(256).optional(), description: z.string().max(2048).optional(),
      minLength: z.number().int().nonnegative().optional(), maxLength: z.number().int().nonnegative().optional(),
      format: z.enum(["email", "uri", "date", "date-time"]).optional(), minimum: z.number().finite().optional(), maximum: z.number().finite().optional(),
      minItems: z.number().int().nonnegative().optional(), maxItems: z.number().int().nonnegative().optional(),
      options: z.array(z.object({ value: z.string().max(256), title: z.string().max(256) })).max(100).optional(),
      default: z.union([z.string(), z.number().finite(), z.boolean(), z.array(z.string())]).optional(),
    }).strict()),
  }).strict() as z.ZodType<McpFormSchema> })).max(8),
  /** Requests r5d answered itself, such as declined form-mode requests. */
  declined: z.array(z.object({ reason: z.string() })),
  createdAt: z.string(),
  respondedAt: z.string().nullable(),
  /** An in-request wait ends at this time; then r5d answers `cancel`. */
  expiresAt: z.string().nullable(),
});
export type McpElicitationView = z.infer<typeof mcpElicitationViewSchema>;

export const mcpElicitationListSchema = z.object({ elicitations: z.array(mcpElicitationViewSchema) });
export const mcpElicitationErrorSchema = z.object({ error: z.string(), code: z.string().optional() });
