import { createFileRoute } from "@richie-router/react";
import { WorkerFilePage } from "@/app/chat/worker-file-page";

/** A file of a workspace chat in a tab of its own. */
export const Route = createFileRoute("/workspace/chat/$sessionId_/file")({ component: WorkerFilePage });
