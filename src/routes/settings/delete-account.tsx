import { createFileRoute } from "@richie-router/react";
import { DeleteAccountPage } from "@/app/settings/pages/DeleteAccountPage";

export const Route = createFileRoute("/settings/delete-account")({ component: DeleteAccountPage });
