import { createFileRoute } from "@richie-router/react";
import { HomePage } from "@/routes/-pages";

export const Route = createFileRoute("/")({
  component: HomePage,
});
