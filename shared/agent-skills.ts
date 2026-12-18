import { isMap, parseDocument } from "yaml";

export const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SKILL_DESCRIPTION_LIMIT = 1024;
export const ACCOUNT_INSTRUCTIONS_LIMIT = 100_000;
export const PROJECT_INSTRUCTIONS_BYTES = 32 * 1024;

/** Canonical workspace paths (from the account root), not worker-specific absolute paths. */
export type WorkspaceAgentFile = { path: string; content: string; sha256: string; /** Null when unknown (`knownChangeTime`). */ updatedAt: string | null; /** Injection-only prefix; sha256 describes that prefix, not the full file. */ truncated?: boolean };
export type WorkspaceAgentFiles = { head: string | null; files: WorkspaceAgentFile[] };
export type SkillFrontMatter = {
  valid: true;
  name: string;
  description: string;
  license?: string;
  compatibility?: string;
  metadata?: Record<string, string>;
  allowedTools?: string;
} | { valid: false; name: string; description: string; error: string };
export type AgentSkill = SkillFrontMatter & { scope: "account" | "project"; path: string; updatedAt: string | null };

export function validSkillName(name: string): boolean {
  return name.length >= 1 && name.length <= 64 && SKILL_NAME_PATTERN.test(name);
}

/** Parse only the YAML header. The body and tool-specific extensions are never
 * interpreted as instructions, permission grants, or invocation policy here. */
export function parseSkillFrontMatter(content: string, folderName: string): SkillFrontMatter {
  const invalid = (error: string): SkillFrontMatter => ({ valid: false, name: folderName, description: "", error });
  const header = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!header) return invalid("SKILL.md must start with YAML front matter delimited by ---.");
  // Bound parser work independently of the Markdown body and alias expansion.
  if (header[1]!.length > 32_768) return invalid("Skill front matter exceeds 32 KiB.");
  try {
    const document = parseDocument(header[1]!, { uniqueKeys: true, schema: "core" });
    if (document.errors.length || document.warnings.length || !isMap(document.contents)) return invalid("Skill front matter must be a valid YAML mapping.");
    const data = document.toJS({ maxAliasCount: 50 }) as Record<string, unknown>;
    const name = Object.hasOwn(data, "name") ? data.name : folderName;
    if (typeof name !== "string" || !validSkillName(name)) return invalid("Skill name must be 1–64 lowercase letters, digits and single hyphens, with no leading or trailing hyphen.");
    if (name !== folderName) return invalid("Skill name must equal its folder name.");
    if (typeof data.description !== "string" || !data.description.trim() || data.description.length > SKILL_DESCRIPTION_LIMIT)
      return invalid("Skill description must be non-empty text of at most 1,024 characters.");
    for (const field of ["license", "compatibility", "allowed-tools"]) {
      if (Object.hasOwn(data, field) && typeof data[field] !== "string") return invalid(`${field} must be text.`);
    }
    if (typeof data.compatibility === "string" && data.compatibility.length > 500) return invalid("compatibility must be at most 500 characters.");
    if (Object.hasOwn(data, "metadata") && (data.metadata === null || typeof data.metadata !== "object" || Array.isArray(data.metadata) || Object.values(data.metadata).some(value => typeof value !== "string")))
      return invalid("metadata must map text keys to text values.");
    return {
      valid: true, name, description: data.description,
      ...(typeof data.license === "string" ? { license: data.license } : {}),
      ...(typeof data.compatibility === "string" ? { compatibility: data.compatibility } : {}),
      ...(data.metadata ? { metadata: data.metadata as Record<string, string> } : {}),
      ...(typeof data["allowed-tools"] === "string" ? { allowedTools: data["allowed-tools"] } : {}),
    };
  } catch {
    return invalid("Skill front matter could not be parsed safely.");
  }
}

/** Only immediate skill folders are discovered; nested monorepo roots are not. */
export function skillFileLocation(filePath: string, projectDirectories: readonly string[] = []): { scope: "account" | "project"; folderName: string; projectDirectory?: string } | null {
  const account = /^skills\/([^/]+)\/SKILL\.md$/.exec(filePath);
  if (account) return { scope: "account", folderName: account[1]! };
  for (const directory of projectDirectories) {
    if (!filePath.startsWith(directory + "/")) continue;
    const project = /^\.(?:agents|claude)\/skills\/([^/]+)\/SKILL\.md$/.exec(filePath.slice(directory.length + 1));
    if (project) return { scope: "project", folderName: project[1]!, projectDirectory: directory };
  }
  return null;
}
