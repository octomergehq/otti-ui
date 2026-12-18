import { createFileRoute } from "@richie-router/react";
import { BranchShellPage } from "@/routes/-branch-pages";

export const Route = createFileRoute("/b/$projectId/$branchName/shell")({
  component: BranchShellPage,
});
