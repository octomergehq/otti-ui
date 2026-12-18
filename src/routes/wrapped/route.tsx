import { createFileRoute, Outlet } from "@richie-router/react";

// Octomerge Wrapped: the owner's own (/wrapped) and a shared one (/wrapped/<id>), each filling the
// window without the app's chrome (RootLayout).
export const Route = createFileRoute("/wrapped")({ component: Outlet });
