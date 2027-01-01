/**
 * Settings → This computer, inside the desktop app: the app's sign-in and server, this computer's worker, browser and
 * Octomerge Connect, its macOS VMs (on a Mac with Apple silicon), the servers allowed to run them here, the app's own
 * settings, its updates and about, and, for builds from source, where the UI comes from. The app opens it from its menus and tray (`#about` for About).
 *
 * The route exists everywhere; outside the desktop app the page only says what it is, and Settings doesn't list it.
 */
import { useEffect } from "react";
import { useLocation } from "@richie-router/react";
import { Loader2 } from "lucide-react";
import { SettingsPage } from "@/app/settings/settings-ui";
import { inDesktop } from "../bridge";
import { clientsInWords, refreshAppSettings, refreshClients } from "../clients";
import { useDesktopInfo } from "../state";
import { AboutSection } from "./AboutSection";
import { AccountSection } from "./AccountSection";
import { AppSection, ConsentSection } from "./AppSettingsSections";
import { BranchesHereSection } from "./BranchesHereSection";
import { ClientsSection } from "./ClientsSection";
import { MacosVmsSection } from "./MacosVmsSection";
import { UiSourceSection } from "./UiSourceSection";

const description = () => `The desktop app installs and runs your ${clientsInWords()} on this computer, and keeps them up to date.`;

export function ThisComputerPage() {
  if (!inDesktop)
    return (
      <SettingsPage title="This computer" description={description()}>
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          This page is part of the desktop app: there it shows this computer's {clientsInWords()}, and the app's own settings.
        </p>
      </SettingsPage>
    );
  return <DesktopThisComputerPage />;
}

function DesktopThisComputerPage() {
  const info = useDesktopInfo();
  const { hash } = useLocation();

  // What the app knows changes outside this page (its permission dialog, the tray, a worker started by hand, a Linux that
  // is installed in WSL): it is read again as the person comes back to the window.
  useEffect(() => {
    const refresh = () => {
      refreshClients();
      refreshAppSettings();
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  // The app's About opens `#about`: scroll there once the section is on the page.
  const section = hash.replace(/^#/, "");
  useEffect(() => {
    if (!section || !info) return;
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ block: "start" }));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [section, info]);

  return (
    <SettingsPage title="This computer" description={description()}>
      {info ? (
        <>
          <AccountSection />
          <ClientsSection />
          <MacosVmsSection />
          <BranchesHereSection />
          <ConsentSection />
          <AppSection />
          <AboutSection />
          <UiSourceSection />
        </>
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Loading…
        </p>
      )}
    </SettingsPage>
  );
}
