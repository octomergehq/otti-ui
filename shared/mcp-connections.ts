/**
 * The MCP server's connections as the app shows them: the consent page's authorization request,
 * and Settings → Connected apps' list of the apps connected to the account over MCP, with each one's access.
 */
import { z } from "zod";

/** What a connection may do: otti (read only) or otti (read and write), the credential scopes' IDs. */
export const MCP_CONNECTION_SCOPES = ["r5dctl:read", "r5dctl:write"] as const;
export type McpConnectionScope = (typeof MCP_CONNECTION_SCOPES)[number];
export const mcpConnectionScopeSchema = z.enum(MCP_CONNECTION_SCOPES);

/** Where an app's answer goes: an https page, a program on this computer (loopback) or an app's own scheme. */
export const MCP_REDIRECT_KINDS = ["https", "loopback", "app"] as const;

/** An authorization request waiting on its consent page. */
export const mcpAuthorizationViewSchema = z.object({
  id: z.string(),
  client: z.object({
    /** Its Client ID Metadata Document's URL, and that URL's host: who vouches for the name. */
    id: z.string(),
    name: z.string(),
    host: z.string(),
    /** The app's home page, as its document names it. */
    uri: z.string().nullable(),
  }),
  redirect: z.object({ uri: z.string(), host: z.string(), kind: z.enum(MCP_REDIRECT_KINDS) }),
  /** The access the app asked for, preselected. */
  requestedScopes: z.array(mcpConnectionScopeSchema),
  /** The MCP endpoint it connects to. */
  resource: z.string(),
  expiresAt: z.string(),
});
export type McpAuthorizationView = z.infer<typeof mcpAuthorizationViewSchema>;

/** The person's decision: approve with one access level, or deny. */
export const mcpAuthorizationDecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve"), scopes: z.array(mcpConnectionScopeSchema).length(1) }).strict(),
  z.object({ decision: z.literal("deny") }).strict(),
]);

/** Where the browser goes after a decision: back to the app, with the code or the denial. */
export const mcpAuthorizationDecisionResultSchema = z.object({ redirectTo: z.string(), redirectHost: z.string() });

/** One connected app. */
export const mcpConnectionViewSchema = z.object({
  id: z.string(),
  client: z.object({ id: z.string(), name: z.string(), host: z.string() }),
  scopes: z.array(mcpConnectionScopeSchema),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type McpConnectionView = z.infer<typeof mcpConnectionViewSchema>;

/** Settings → Connected apps: the MCP endpoint to give an app, and the apps connected. */
export const mcpConnectionsViewSchema = z.object({ endpoint: z.string(), connections: z.array(mcpConnectionViewSchema) });

export const mcpConnectionUpdateSchema = z.object({ scopes: z.array(mcpConnectionScopeSchema).length(1) }).strict();
