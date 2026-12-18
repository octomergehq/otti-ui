import { createFileRoute } from "@richie-router/react";
import { ArchivedPage } from "@/app/archive/ArchivedPage";

export const Route = createFileRoute("/archived")({ component: ArchivedPage });
