/**
 * Account Settings: `/settings` is an overview of pages with their status;
 * each page has its own route under `/settings/<page>`. Navigation between Settings
 * pages lives in the main app sidebar's Settings tab (`SettingsTab`), avoiding
 * double sidebars on desktop. Inside Otti Desktop, a page that only a browser
 * session can use says so and opens in the browser (src/app/desktop).
 */
import { Outlet } from "@richie-router/react";
import { Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { inDesktop } from "@/app/desktop/bridge";
import { DesktopSettingsOutlet } from "@/app/desktop/browser-only-pages";

export function SettingsLayout() {
  const currentUserQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const currentUser = currentUserQuery.data?.status === 200 ? currentUserQuery.data.payload : null;
  if (currentUserQuery.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!currentUser) {
    return (
      <section className="mx-auto w-full max-w-2xl py-6 sm:py-10">
        <div className="space-y-4 rounded-xl border bg-card p-8 shadow-sm">
          <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">Sign in to manage your models, machines and account.</p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => (window.location.href = "/#login")}>Log in</Button>
            <Button variant="outline" onClick={() => (window.location.href = "/")}>
              Go home
            </Button>
          </div>
        </div>
      </section>
    );
  }
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl md:py-2">
      {inDesktop ? <DesktopSettingsOutlet /> : <Outlet />}
    </main>
  );
}
