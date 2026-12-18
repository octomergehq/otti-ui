import { createFileRoute } from "@richie-router/react";
import { BranchCodePage } from "@/routes/-branch-pages";

export const Route = createFileRoute("/b/$projectId/$branchName/code")({
  component: BranchCodePage,
});
