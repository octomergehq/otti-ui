import type { AgentFile, AgentFileScope } from "../../../shared/agent-files";
import { validSkillName } from "../../../shared/agent-skills";
import type { CodeEntry } from "./branch-code-loader";

export function agentScopeKey(scope: AgentFileScope): string {
  return scope.type === "account" ? "account" : scope.type === "project-private" ? `private:${scope.projectId}` : `${scope.projectId}:${scope.branchName}`;
}
export function scopeQuery(scope: AgentFileScope) {
  return scope.type === "account" ? { scope: "account" as const }
    : scope.type === "project-private" ? { scope: "project-private" as const, projectId: scope.projectId }
    : { scope: "project" as const, projectId: scope.projectId, branchName: scope.branchName };
}
export function newSkillErrors(name: string, description: string): string[] {
  return [!validSkillName(name) ? "Use 1–64 lowercase letters, digits and single hyphens; no leading or trailing hyphen." : "", !description.trim() || description.length > 1024 ? "Add a description of 1–1,024 characters explaining when to use this skill." : ""].filter(Boolean);
}
export function skillTemplate(name: string, description: string): string {
  return `---\nname: ${name}\ndescription: ${JSON.stringify(description.trim())}\n---\n\n# ${name}\n\nDescribe the procedure here. Keep supporting detail in references/ or scripts/.\n`;
}
/** Reuse the branch tree's bounded loading and preview machinery without a worker endpoint. */
export function agentFilesFetch(files: AgentFile[], root: string): typeof fetch {
  const entries = files.filter(file => file.path.startsWith(root + "/")).map(file => ({ ...file, path: file.path.slice(root.length) }));
  return (async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://agent-files.local");
    if (url.pathname.endsWith("/preview")) {
      const file = entries.find(file => file.path === url.searchParams.get("path"));
      return file ? Response.json({ path: file.path, content: file.content, size: new TextEncoder().encode(file.content).length, truncated: false }) : Response.json({ error: "File no longer exists. Reload the skill." }, { status: 404 });
    }
    const directory = url.searchParams.get("dir") ?? "/";
    const prefix = directory === "/" ? "/" : `${directory}/`;
    const children = new Map<string, CodeEntry>();
    for (const file of entries) {
      if (!file.path.startsWith(prefix)) continue;
      const rest = file.path.slice(prefix.length), name = rest.split("/")[0]!;
      const folder = rest.includes("/");
      children.set(name, { name, path: prefix + name, type: folder ? "directory" : "file", size: folder ? null : new TextEncoder().encode(file.content).length, mimeType: folder ? null : "text/plain", previewKind: "text" });
    }
    return Response.json({ directory, entries: [...children.values()].sort((a, b) => (a.name === "SKILL.md" ? -1 : b.name === "SKILL.md" ? 1 : a.name.localeCompare(b.name))) });
  }) as typeof fetch;
}
