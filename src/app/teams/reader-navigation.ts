import { useCallback } from "react";
import { useNavigate } from "@richie-router/react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { isPublicReadTeam } from "../../../shared/public-sessions";

/** Opens a session its reader reads by its team: its page in the team, or (`PUBLIC_READ_TEAM`) its public page. */
export function useReaderSessionNavigation(): (team: string, sessionId: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (team: string, sessionId: string) => {
      if (isPublicReadTeam(team)) void navigate({ to: APP_ROUTE_PATHS.publicSession, params: { sessionId } });
      else void navigate({ to: APP_ROUTE_PATHS.teamSession, params: { team, sessionId } });
    },
    [navigate],
  );
}
