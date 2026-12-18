import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createFileRoute, createRouter, Outlet, RouterProvider } from "@richie-router/react";
import { queryClient } from "@/api/client";
import { Sidebar } from "../sidebar/Sidebar";
import { useSidebarWidth } from "./use-sidebar-width";
import { ProjectCreationProvider } from "../project-creation";
import { WorkspaceRemediationProvider } from "../workspace-remediation";
import "../../index.css";

// The signed-in shell as src/routes/-pages.tsx mounts it (remediation status
// provider and the persistent sidebar) with the application's own query
// defaults, for a script that measures how many requests the idle app makes.
// It imports only modules that older source trees have too, so the same
// fixture measures a tree from before a change as well.
const root = createRootRoute({
  component: () => (
    <WorkspaceRemediationProvider enabled>
      <ProjectCreationProvider>
        <Outlet />
      </ProjectCreationProvider>
    </WorkspaceRemediationProvider>
  ),
});
const home = createFileRoute("/")({
  component: function SignedInShell() {
    const sidebarWidth = useSidebarWidth();
    return <Sidebar layout="desktop" width={sidebarWidth.width} maxWidth={sidebarWidth.maxWidth} onWidthChange={sidebarWidth.setWidth} isExpanded onToggleExpanded={() => {}} />;
  },
}).update({ id: "/", path: "/", getParentRoute: () => root });
const router = createRouter({ routeTree: root._addFileChildren({ home }) });
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
