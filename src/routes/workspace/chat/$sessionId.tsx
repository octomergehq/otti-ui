import { createFileRoute, useParams } from "@richie-router/react";
import { Suspense } from "react";
import { ChatSessionBoundary } from "@/app/chat/chat-session-boundary";
import { RouteLoadingFallback } from "@/routes/-layouts";
import { WorkspaceSessionPage } from "@/routes/-pages";

function WorkspaceChatSessionRoute() {
  const { sessionId } = useParams() as { sessionId: string };

  return (
    <ChatSessionBoundary key={sessionId} sessionId={sessionId}>
      <Suspense fallback={<RouteLoadingFallback />}>
        <WorkspaceSessionPage />
      </Suspense>
    </ChatSessionBoundary>
  );
}

export const Route = createFileRoute("/workspace/chat/$sessionId")({
  component: WorkspaceChatSessionRoute,
});
