/**
 * What the list, the headers and the branch pages call a project: its name
 * (`api`), as the chat's header does, not its slug (`acme-api`). Names aren't unique (a project's name is
 * its remote's repository name; only the slug is unique per owner), so where another of the user's live projects
 * has the same name, each goes by its slug. A project without a name goes by its slug too.
 */
export type NamedProject = { id: string; slug: string; name: string; archive?: { status: string } | null };

const live = (project: NamedProject) => project.archive?.status !== "archived";

export function projectDisplayName(project: NamedProject, projects: readonly NamedProject[]): string {
  const name = project.name.trim();
  if (!name) return project.slug;
  const duplicate = projects.some((other) => other.id !== project.id && live(other) && other.name.trim() === name);
  return duplicate ? project.slug : name;
}

/** `projectDisplayName` of every project at once, by ID: the chats without a project (null) are "Chats". */
export function projectLabels(projects: readonly NamedProject[]): (projectId: string | null) => string {
  const counts = new Map<string, number>();
  for (const project of projects) if (live(project)) counts.set(project.name.trim(), (counts.get(project.name.trim()) ?? 0) + 1);
  const byId = new Map(projects.map((project) => [project.id, project]));
  return (projectId) => {
    if (projectId === null) return "Chats";
    const project = byId.get(projectId);
    if (!project) return "Project";
    const name = project.name.trim();
    // A live project counts itself; an archived one with a live namesake is told apart too.
    const others = (counts.get(name) ?? 0) - (live(project) ? 1 : 0);
    return !name || others > 0 ? project.slug : name;
  };
}
