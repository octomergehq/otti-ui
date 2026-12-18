import { createFileRoute } from "@richie-router/react";
import { WorkerFilePage } from "@/app/chat/worker-file-page";

/** A file of a project chat in a tab of its own. */
export const Route = createFileRoute("/b/$projectId/$branchName/chat/$sessionId_/file")({ component: WorkerFilePage });
