import { createFileRoute } from "@richie-router/react";
import { QueuedJobsPage } from "@/app/components/QueuedJobsPage";

export const Route = createFileRoute("/queues")({ component: QueuedJobsPage });
