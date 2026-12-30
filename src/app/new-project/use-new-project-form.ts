/**
 * What a form that makes a project goes by, on the new-project page and in the setup checklist's last step: the names the
 * account's projects have, what is wrong with a name, whether a project is being made now, and the plan's limit.
 */
import { useMemo } from "react";
import { api } from "@/api/client";
import { ofAccount, useAccount } from "@/app/account-scope";
import { useProjectLimitReached } from "@/app/billing/ProjectLimitNotice";
import { useProjectCreation } from "@/app/project-creation";
import { isValidProjectSlug } from "@/app/project-creation-workflow";

export type SlugProblem = (slug: string) => string | null;

export function useNewProjectForm() {
  const { team } = useAccount();
  const { jobs } = useProjectCreation();
  const pendingJob = jobs.find((job) => job.status === "creating");
  const busy = Boolean(pendingJob);

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  // The project being created under a name isn't another one that takes it: the list may show it before it opens.
  const creatingSlug = pendingJob?.input.slug.toLowerCase() ?? null;
  const takenSlugs = useMemo(
    () => (projectsQuery.data?.payload ?? []).filter((project) => ofAccount(project, team)).map((project) => project.slug).filter((slug) => slug.toLowerCase() !== creatingSlug),
    [projectsQuery.data, creatingSlug, team],
  );
  const slugTaken = (slug: string) => takenSlugs.some((taken) => taken.toLowerCase() === slug.trim().toLowerCase());
  const slugProblem: SlugProblem = (slug) =>
    !slug.trim()
      ? "Choose a project name."
      : !isValidProjectSlug(slug.trim())
        ? "Letters, digits, dots, hyphens and underscores only, starting with a letter or digit."
        : slugTaken(slug)
          ? `${team ? `${team.name} already has` : "You already have"} a project with this name.`
          : null;

  // At the plan's limit the form gives way to what says so. Not while a project is being made: the list may hold that
  // one already.
  const limitReached = useProjectLimitReached();
  const full = busy || team ? null : limitReached;

  /** Whether a project was added from here under this name, without a remote or from a repository. It took the name itself,
   * and its notice says how its first commit or its import stands: the form doesn't call the name taken, and doesn't add
   * it again. */
  const added = (source: "none" | "repository", slug: string) =>
    jobs.some((job) => job.input.source === source && !!job.input.projectId && job.input.slug.toLowerCase() === slug.trim().toLowerCase());

  return { busy, takenSlugs, slugProblem, full, added };
}
