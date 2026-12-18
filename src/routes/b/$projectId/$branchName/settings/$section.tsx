import { createFileRoute } from "@richie-router/react";
import { BranchSettingsPage } from "@/routes/-branch-pages";

export const Route = createFileRoute("/b/$projectId/$branchName/settings/$section")({
  component: BranchSettingsPage,
});
