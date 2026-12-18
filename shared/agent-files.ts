import { z } from "zod";

const accountScopeSchema = z.object({ type: z.literal("account") }).strict();
const branchScopeSchema = z.object({ type: z.literal("project"), projectId: z.string().min(1), branchName: z.string().min(1) }).strict();
/** Where agent files are read and saved: the account's AGENTS.md and skills, a
 * branch's checkout (`project`: its AGENTS.md files and skills), or a
 * project's private AGENTS.md (`project-private`:
 * shared/project-instructions.ts), outside its checkouts. */
export const agentFileScopeSchema = z.discriminatedUnion("type", [
  accountScopeSchema,
  branchScopeSchema,
  z.object({ type: z.literal("project-private"), projectId: z.string().min(1) }).strict(),
]);
export type AgentFileScope = z.infer<typeof agentFileScopeSchema>;
/** The scopes `getAgentFiles` lists files and skills of: the account's and a branch's. */
export const agentFileGroupScopeSchema = z.discriminatedUnion("type", [accountScopeSchema, branchScopeSchema]);
export type AgentFileGroupScope = z.infer<typeof agentFileGroupScopeSchema>;
// Reject control characters in filenames intentionally.
// eslint-disable-next-line no-control-regex
export const agentFilePathSchema = z.string().min(1).max(2048).refine(path => !path.includes("\\") && !/[\x00-\x1f\x7f]/.test(path) && path.split("/").every(part => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git"), "Expected a safe relative path");
export const agentFileSchema = z.object({ path: agentFilePathSchema, content: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/), updatedAt: z.string().nullable() });
export type AgentFile = z.infer<typeof agentFileSchema>;
export const agentSkillSchema = z.object({ path: agentFilePathSchema, name: z.string(), description: z.string(), valid: z.boolean(), errors: z.array(z.string()), updatedAt: z.string().nullable() });
export const agentFileGroupSchema = z.object({ scope: agentFileGroupScopeSchema, label: z.string(), files: z.array(agentFileSchema), skills: z.array(agentSkillSchema) });
export type AgentFileGroup = z.infer<typeof agentFileGroupSchema>;
export const agentFilesSchema = z.object({ head: z.string().nullable(), groups: z.array(agentFileGroupSchema) });
/** A save or skill deletion runs in the request: its answer is the
 * saved state. A file that changed since the editor loaded it is refused
 * with 409 `file_changed` (`agentFileConflictSchema`); nothing of the batch
 * is written. */
export const agentFileOperationSchema = z.object({ id: z.string(), status: z.literal("completed"), head: z.string().nullable() });
export type AgentFileOperation = z.infer<typeof agentFileOperationSchema>;
/** The refusal of a save whose file changed since it was loaded: the file's
 * current version, so the editor can show it and save again on top of it. */
export const agentFileConflictSchema = z.object({
  error: z.string(),
  code: z.literal("file_changed"),
  path: agentFilePathSchema.optional(),
  /** The file's current SHA-256, or `absent` when it no longer exists; omitted when it could not be read. */
  currentSha256: z.union([z.literal("absent"), z.string().regex(/^[a-f0-9]{64}$/)]).optional(),
});
/** A file's last-change time as the workspace store recorded it, or null when it is unknown. */
export function knownChangeTime(value: string | null | undefined): string | null {
  if (!value) return null;
  return Number.isNaN(Date.parse(value)) ? null : value;
}
export const AGENT_FILE_WRITE_BYTES = 512 * 1024;
export const writeAgentFilesSchema = z.object({ requestId: z.string().uuid(), scope: agentFileScopeSchema, files: z.array(z.object({ path: agentFilePathSchema, expectedSha256: z.union([z.literal("absent"), z.string().regex(/^[a-f0-9]{64}$/)]), content: z.string().max(AGENT_FILE_WRITE_BYTES).nullable() }).strict()).min(1).max(100).refine(files => files.reduce((bytes, file) => bytes + new TextEncoder().encode(file.content ?? "").length, 0) <= AGENT_FILE_WRITE_BYTES, "File writes exceed the 512 KiB UTF-8 content limit") }).strict();
export const readAgentFileQuerySchema = z.object({ scope: z.enum(["account", "project", "project-private"]), projectId: z.string().optional(), branchName: z.string().optional(), path: agentFilePathSchema });
/** Scope-relative allowlist: arbitrary workspace/project files are never exposed by these routes. A project's
 * private scope holds its AGENTS.md alone. */
export function isAgentFilePath(scope: AgentFileScope, path: string): boolean {
  if (!agentFilePathSchema.safeParse(path).success) return false;
  if (scope.type === "account") return path === "AGENTS.md" || /^skills\/[^/]+\/.+/.test(path);
  if (scope.type === "project-private") return path === "AGENTS.md";
  return path === "AGENTS.md" || path.endsWith("/AGENTS.md") || /^(?:\.agents|\.claude)\/skills\/[^/]+\/.+/.test(path);
}
export function isAgentSkillDirectory(scope: AgentFileScope, path: string): boolean {
  if (scope.type === "project-private") return false;
  return agentFilePathSchema.safeParse(path).success && (scope.type === "account" ? /^skills\/[^/]+$/ : /^(?:\.agents|\.claude)\/skills\/[^/]+$/).test(path);
}
