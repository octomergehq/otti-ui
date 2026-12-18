import { createFileRoute } from "@richie-router/react";
import { BranchOutletLayout } from "@/routes/-layouts";

export const Route = createFileRoute("/b/$projectId/$branchName")({
  component: BranchOutletLayout,
});
