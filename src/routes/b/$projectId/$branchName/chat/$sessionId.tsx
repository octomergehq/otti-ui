import { createFileRoute, useParams } from "@richie-router/react";
import { Suspense } from "react";
import { ChatSessionBoundary } from "@/app/chat/chat-session-boundary";
import { ProjectSessionPage } from "@/routes/-pages";
import { RouteLoadingFallback } from "@/routes/-layouts";

function BranchChatSessionRoute() {
  const params = useParams() as { projectId: string; sessionId: string };
  const { projectId, sessionId } = params;
  return (
    <ChatSessionBoundary key={`${projectId}:${sessionId}`} sessionId={sessionId}>
      <Suspense fallback={<RouteLoadingFallback />}>
        <ProjectSessionPage />
      </Suspense>
    </ChatSessionBoundary>
  );
}

export const Route = createFileRoute("/b/$projectId/$branchName/chat/$sessionId")({
  component: BranchChatSessionRoute,
});
