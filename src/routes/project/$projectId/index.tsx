import { useEffect, useRef } from "react";
import { createFileRoute, useLocation, useNavigate, useParams } from "@richie-router/react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";

/** The parts of the Branches page an address can name (`#put-away`, `#remote`): such an address opens Branches. */
const BRANCHES_SECTIONS = new Set(["put-away", "remote"]);

/**
 * /project/<id>, the project's page, opens at its Sessions, whose address is the canonical one, with its query and
 * hash; an address naming a part of the Branches page (`#put-away`, `#remote`) opens Branches there. It replaces its
 * own history entry once the page has one, not in `beforeLoad`: a redirect there runs before the router writes the
 * address, so when the app navigated here its replace took the page before's entry, and Back left the app. It asks
 * once per project: while the replace is under way the router's location is already the view's (a new object each
 * time), which must not ask again.
 */
function ProjectIndex() {
  const { projectId } = useParams() as { projectId: string };
  const location = useLocation();
  const navigate = useNavigate();
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (askedFor.current === projectId) return;
    askedFor.current = projectId;
    const hash = (location.hash ?? "").replace(/^#/, "");
    navigate({
      to: BRANCHES_SECTIONS.has(hash) ? APP_ROUTE_PATHS.projectBranches : APP_ROUTE_PATHS.projectSessions,
      params: { projectId },
      search: location.search as Record<string, unknown>,
      hash: location.hash || undefined,
      replace: true,
    });
    // Once per project: see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);
  return null;
}

export const Route = createFileRoute("/project/$projectId/")({ component: ProjectIndex });
