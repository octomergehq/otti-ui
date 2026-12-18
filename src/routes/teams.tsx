import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@richie-router/react";
import { api } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useSidebarControls } from "@/app/sidebar/sidebar-context";
import { useDocumentTitle } from "@/app/document-title";

/**
 * `/teams` is no longer a standalone page: Teams lives in the sidebar (`TeamsTab`).
 * Keeping this redirect lets invitation emails (`/signin?returnTo=/teams`) sign in if needed
 * and land directly with the Teams sidebar tab open (including on phones).
 */
function TeamsRedirectPage() {
  useDocumentTitle("Teams");
  const navigate = useNavigate();
  const sidebar = useSidebarControls();
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const signedIn = userQuery.data?.status === 200;

  useEffect(() => {
    if (!signedIn) return;
    sidebar?.openTab("teams", { keepPhoneOpen: true });
    navigate({ to: APP_ROUTE_PATHS.newChat, replace: true });
  }, [signedIn, sidebar, navigate]);

  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading teams…</div>;
  if (!signedIn) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return null;
}

export const Route = createFileRoute("/teams")({ component: TeamsRedirectPage });
