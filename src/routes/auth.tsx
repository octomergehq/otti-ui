import { createFileRoute } from "@richie-router/react";
import { DeviceAuthorizationPage } from "@/app/components/DeviceAuthorizationPage";

export const Route = createFileRoute("/auth")({
  component: DeviceAuthorizationPage,
});
