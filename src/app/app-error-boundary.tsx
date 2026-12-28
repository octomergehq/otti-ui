/**
 * The app's last boundary: a render error that no boundary closer to it catches shows a page that says so, with
 * Reload, instead of the blank page React leaves when it unmounts the app. React reports the error as caught (the
 * root's `onCaughtError`, src/app/app-mount.tsx). The page uses no provider, so it shows whatever failed.
 */
import { Component, type ReactNode } from "react";
import { House, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDocumentTitle } from "@/app/document-title";
import { inDesktop } from "@/app/desktop/bridge";
import { DesktopDragStrip } from "@/app/desktop/sign-in";

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? <AppFailed /> : this.props.children;
  }
}

function AppFailed() {
  useDocumentTitle("Something went wrong");
  const atHome = window.location.pathname === "/";
  return (
    <section role="alert" aria-labelledby="app-failed-title" className="flex min-h-[100dvh] items-center justify-center bg-background px-6 py-16 text-foreground">
      {/* Inside the desktop app on macOS the page is the window's title bar: its top edge still moves the window. */}
      {inDesktop ? <DesktopDragStrip /> : null}
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <TriangleAlert aria-hidden="true" className="h-8 w-8 text-muted-foreground" />
        <h1 id="app-failed-title" className="text-lg font-semibold">
          Something went wrong
        </h1>
        <p className="text-sm text-muted-foreground">This page stopped because of an error. Reload it to try again.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4" />
            Reload
          </Button>
          {/* A page that fails each time it loads: the start page instead. */}
          {atHome ? null : (
            <Button type="button" variant="outline" onClick={() => window.location.assign("/")}>
              <House className="h-4 w-4" />
              Start page
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
