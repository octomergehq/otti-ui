/**
 * What every place calls a project: its own name, the one it was created with and renamed to (`slug`, such as
 * `acme-api`). It is unique among the user's projects, and `otti -p`, `@project/branch` references and checkout paths
 * (`projects/<slug>/<branch>`) use it too. The repository's name (`name`, its remote's) isn't the project's: it can
 * differ (a project `acme-api` on the repository `api`), and two projects can share it. The project's header shows the
 * repository under the name, and All projects finds a project by its repository's name as well.
 */
export type NamedProject = { id: string; slug: string };

export function projectDisplayName(project: NamedProject): string {
  return project.slug;
}

/** `projectDisplayName` of every project at once, by ID: the chats without a project (null) are "No project". */
export function projectLabels(projects: readonly NamedProject[]): (projectId: string | null) => string {
  const byId = new Map(projects.map((project) => [project.id, project]));
  return (projectId) => {
    if (projectId === null) return "No project";
    const project = byId.get(projectId);
    return project ? projectDisplayName(project) : "Project";
  };
}
