import { Outlet, useLocation, useMatches } from "@richie-router/react";
import { APP_ROUTE_PATHS, isRoutePathActive } from "@/app/route-paths";
import { ArchivedBranchBanner } from "@/app/archive/archived-branch-notices";
import { isWorkerFilePagePath } from "@/lib/worker-file";

export function RouteLoadingFallback() {
  return (
    <div className="flex items-center justify-center py-12 mx-auto">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
    </div>
  );
}

export function OutletLayout() {
  return <Outlet />;
}

export function BranchOutletLayout() {
  const location = useLocation();
  // The route on screen: its path from the matches, as its params are (RootLayout's `useActiveRoute`). While a
  // navigation resolves, the location is already the next page's, and with the previous chat's params it made this
  // frame take a chat for another page for a render.
  const match = useMatches().at(-1);
  const params = (match?.params ?? {}) as { projectId?: string; branchName?: string; sessionId?: string };
  const pathname = match?.pathname ?? location.pathname;
  const isChatRoute = isRoutePathActive(pathname, APP_ROUTE_PATHS.branchChat, params);
  // A chat's file in a tab of its own fills the tab, and asks a signed-out visitor to sign in there: the
  // banner's branch list would answer 401, which signs the page out and leaves for `/`.
  if (isWorkerFilePagePath(pathname)) return <Outlet />;

  return (
    <section className={isChatRoute ? "flex-1 flex flex-col h-full" : "flex h-full min-h-0 flex-1 flex-col overflow-hidden"}>
      {/* The branch header is fixed over every page of a branch. The root layout keeps
          room for it on phones and on a chat; on wide screens a branch's other pages keep it here. */}
      {isChatRoute ? null : <div className="hidden h-12 shrink-0 md:block" aria-hidden="true" />}
      {/* Every page of an archived branch says so, with Unarchive, under the header. */}
      <ArchivedBranchBanner projectId={params.projectId} branchName={params.branchName} />
      <Outlet />
    </section>
  );
}
