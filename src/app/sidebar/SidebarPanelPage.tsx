/**
 * All projects (`/projects`) and Teams (`/teams`): on a wide window pages of their own, which the sidebar's More and Teams lead
 * to, so that the chats stay beside them. On a phone both are tabs of the sidebar, which these addresses open: an invitation's
 * email leads to `/teams`.
 */
import { useEffect, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { SidebarOrderingProvider } from "@/app/components/SidebarOrdering";
import type { SidebarTab } from "@/app/components/SidebarTabs";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { useDocumentTitle } from "@/app/document-title";
import { ProjectsTab } from "./ProjectsTab";
import { useSidebarControls } from "./sidebar-context";
import { TeamsTab } from "./TeamsTab";

function SidebarPanelPage({ title, tab, children }: { title: string; tab: SidebarTab; children: ReactNode }) {
  useDocumentTitle(title);
  const phone = useSidebarLayout() === "phone";
  const sidebar = useSidebarControls();
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const signedIn = userQuery.data?.status === 200;
  useEffect(() => {
    if (signedIn && phone) sidebar?.openPhoneTab(tab, { leave: true });
  }, [signedIn, phone, sidebar, tab]);

  if (userQuery.isLoading)
    return (
      <div role="status" aria-label={`Loading ${title.toLowerCase()}`} className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  if (!signedIn) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  if (phone) return null;
  return (
    <main aria-labelledby="sidebar-panel-page-heading" className="mx-auto flex h-full min-h-0 w-full max-w-2xl flex-col px-4 pt-4">
      <h1 id="sidebar-panel-page-heading" className="shrink-0 px-3 pb-1 text-lg font-semibold tracking-tight">
        {title}
      </h1>
      {children}
    </main>
  );
}

export function AllProjectsPage() {
  return (
    <SidebarPanelPage title="All projects" tab="projects">
      {/* Pinned projects stand in the order they have in the sidebar. */}
      <SidebarOrderingProvider>
        <ProjectsTab active />
      </SidebarOrderingProvider>
    </SidebarPanelPage>
  );
}

export function TeamsPage() {
  return (
    <SidebarPanelPage title="Teams" tab="teams">
      <TeamsTab active />
    </SidebarPanelPage>
  );
}
