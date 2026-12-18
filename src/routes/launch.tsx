import { createFileRoute } from "@richie-router/react";
import { LaunchPage } from "@/app/launch/launch-page";

export const Route = createFileRoute("/launch")({ component: LaunchPage });
