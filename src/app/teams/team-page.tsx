import type { ReactNode } from "react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Onboarding } from "@/app/chat/onboarding";
import { useSidebarControls } from "@/app/sidebar/sidebar-context";
import { useDocumentTitle } from "@/app/document-title";
import { Button } from "@/components/ui/button";
import { TeamArchiveList } from "@/app/team-list/TeamArchiveList";
import { TeamList, TeamListLoading } from "@/app/team-list/TeamList";
import { TeamPageFrame } from "@/app/team-list/TeamPageFrame";
import { AppLink, useViewerId } from "./team-ui";

/** Team pages need a signed-in member; anyone else sees the same "not found". */
export function SignedIn({ children }: { children: ReactNode }) {
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return <>{children}</>;
}

export function TeamNotFound({ message }: { message?: string }) {
  const sidebar = useSidebarControls();
  // It replaces the page: the tab says so too.
  useDocumentTitle("Not found");
  return (
    <main className="flex h-full flex-1 items-center justify-center p-8">
      <div className="max-w-md space-y-3 text-center">
        <h1 className="text-xl font-semibold">Not found</h1>
        <p className="text-sm text-muted-foreground">
          {message ?? "This team page doesn't exist, or you aren't a member of the team. Shared work is visible only to the team's members."}
        </p>
        {sidebar ? (
          <Button variant="outline" onClick={() => sidebar.openTab("teams")}>
            Your teams
          </Button>
        ) : (
          <Button asChild variant="outline">
            <AppLink href="/teams">Your teams</AppLink>
          </Button>
        )}
      </div>
    </main>
  );
}

/** What a team page shows when its list couldn't load: not found for a team the reader isn't in, else why. */
function TeamPageError({ error }: { error: unknown }) {
  return apiErrorMessage(error, "").toLowerCase().includes("not found") ? <TeamNotFound /> : <TeamNotFound message={apiErrorMessage(error, "The team's work could not be loaded.")} />;
}

/**
 * `/t/<team>`: the team's page, its Active tab: everything shared with the team that is
 * live, the reader's own included, as the sidebar's list (`src/app/team-list/`). A branch's permanent page is the
 * branch's overview for a reader (`src/app/branch/TeamBranchPage.tsx`).
 */
export function TeamPage({ team }: { team: string }) {
  return (
    <SignedIn>
      <TeamActive team={team} />
    </SignedIn>
  );
}

function TeamActive({ team }: { team: string }) {
  const viewerId = useViewerId();
  return (
    <TeamList team={team} viewerId={viewerId}>
      {(state, body) =>
        state.status === "loading" ? (
          <TeamListLoading label="Loading the team's work…" />
        ) : state.status === "error" ? (
          <TeamPageError error={state.error} />
        ) : (
          <TeamPageFrame team={state.data.team} members={state.data.members} tabs={state.data.tabs} current="active">
            {body}
          </TeamPageFrame>
        )
      }
    </TeamList>
  );
}

/** `/t/<team>/archive`: the team page's Archive tab: the conversations and the
 * branches archived for the team. Owners' own archives never file anything there. */
export function TeamArchivePage({ team }: { team: string }) {
  return (
    <SignedIn>
      <TeamArchive team={team} />
    </SignedIn>
  );
}

function TeamArchive({ team }: { team: string }) {
  const viewerId = useViewerId();
  return (
    <TeamArchiveList team={team} viewerId={viewerId}>
      {(data, error, body) =>
        data ? (
          <TeamPageFrame team={data.team} members={data.members} tabs={data.tabs} current="archive">
            {body}
          </TeamPageFrame>
        ) : error ? (
          <TeamPageError error={error} />
        ) : (
          <TeamListLoading label="Loading the team's archive…" />
        )
      }
    </TeamArchiveList>
  );
}
