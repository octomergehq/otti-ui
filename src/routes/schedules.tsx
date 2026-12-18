import { createFileRoute } from "@richie-router/react";
import { ScheduledJobsPage } from "@/app/components/ScheduledJobsPage";

export const Route = createFileRoute("/schedules")({ component: ScheduledJobsPage });
