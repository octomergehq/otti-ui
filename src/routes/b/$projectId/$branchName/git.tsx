import { createFileRoute } from "@richie-router/react";
import { BranchGitPage } from "@/routes/-branch-pages";

export const Route = createFileRoute("/b/$projectId/$branchName/git")({
  component: BranchGitPage,
});
