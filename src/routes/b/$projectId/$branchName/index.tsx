import { createFileRoute } from "@richie-router/react";
import { BranchOverviewPage } from "@/routes/-branch-pages";

export const Route = createFileRoute("/b/$projectId/$branchName/")({
  component: BranchOverviewPage,
});
