import { captureFrontendError } from "../platform-lib/observability";
import "../platform-lib/monaco";
/**
 * This file is the entry point for the React app, it sets up the root
 * element and renders the App component to the DOM.
 *
 * It is included in `src/index.html`.
 */

import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@richie-router/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { queryClient } from "@/api/client";
import { router } from "@/router";
import { isChatNotFoundError, isHistoryUnavailableError } from "@/app/chat/chat-session-registry";
import { FrontendReleaseNotice } from "@/app/components/FrontendReleaseNotice";
import { AppErrorBoundary } from "@/app/app-error-boundary";
import { recoverFromAssetLoadError, startFrontendRelease } from "@/platform-lib/frontend-release";
import { restoreReloadScroll, saveReloadScroll } from "@/platform-lib/reload-scroll";
import { trackScrollbarWidth } from "@/platform-lib/scrollbar-width";
import { startThemeSync } from "@/platform-lib/theme";
import { startDesktopIntegration } from "@/app/desktop/integration";
import { startPhoneIntegration } from "@/app/phone/integration";

if (typeof import.meta.env !== "undefined" && import.meta.env.DEV) {
  const { init } = await import("react-grab/core");
  init({
    theme: {
      toolbar: {
        enabled: false,
      },
    },
  });
}

const elem = document.getElementById("root")!;
// Before the first render, so the page lays out with its scrollbar compensation and color mode from the start.
trackScrollbarWidth();
startThemeSync();
// Inside the desktop app only: the window's title bar and what the app knows (src/app/desktop).
startDesktopIntegration();
// Inside the iPhone app only (src/app/phone).
startPhoneIntegration();
// Reload stale tabs at a safe point, keeping their scroll position.
restoreReloadScroll();
startFrontendRelease({ beforeReload: () => saveReloadScroll() });
// Viewed images were kept in this IndexedDB store until the browser's HTTP
// cache took over; its images were meant to go at log out, so delete it.
try {
  globalThis.indexedDB?.deleteDatabase("r5d-viewed-images");
} catch {}
// A chat the server does not have renders its own not-found state inside the
// layout; a stale link is not a frontend fault to report, nor is an archived
// chat whose history the server could not read just now (it reports that
// itself). A part of a retired bundle that no longer loads is reported and
// reloads the tab once.
const onCaughtError = (error: unknown) => {
  if (!isChatNotFoundError(error) && !isHistoryUnavailableError(error)) captureFrontendError(error);
  recoverFromAssetLoadError(error);
};
const onUncaughtError = (error: unknown) => {
  captureFrontendError(error);
  recoverFromAssetLoadError(error);
};
const app = (
  <StrictMode>
    {/* An error nothing closer catches shows a page with Reload, never a blank page. */}
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
      <FrontendReleaseNotice />
    </AppErrorBoundary>
  </StrictMode>
);

if (import.meta.hot) {
  // With hot module reloading, `import.meta.hot.data` is persisted.
  const root = (import.meta.hot.data.root ??= createRoot(elem, { onUncaughtError, onCaughtError }));
  root.render(app);
} else {
  // The hot module reloading API is not available in production.
  createRoot(elem, { onUncaughtError, onCaughtError }).render(app);
}
