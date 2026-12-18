import { createFileRoute } from "@richie-router/react";
import { AllBranchesPage } from "@/app/branch/AllBranchesPage";

// All branches: every live branch across every live project.
export const Route = createFileRoute("/branches")({ component: AllBranchesPage });
