/** The icons of the user's projects (src/app/sidebar/project-icons.ts) for what names a project outside the sidebar: New
 * chat's menu and queue, a table of chats. */
import { useMemo } from "react";
import { useProjects } from "@/app/branch/use-branch-data";
import { projectIcons, type Icon } from "@/app/sidebar/project-icons";

/** Each project's icon by its ID, archived ones included; the same map while the projects are unchanged. */
export function useProjectIcons(): ReadonlyMap<string, Icon> {
  const projects = useProjects();
  return useMemo(() => projectIcons(projects), [projects]);
}
