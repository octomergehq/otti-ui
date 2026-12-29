/**
 * About the desktop app: its version and build, its updates (what the app's updater is doing, Restart to update,
 * Download, Check now, whether it updates by itself), what the window shows, its license and source. The app opens it
 * at `#about`.
 */
import { useState } from "react";
import { Download, ExternalLink, Loader2, RefreshCw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { PRODUCT_NAME } from "@/app/product-name";
import { formatDateTime, formatRelativeTime, SettingsSection, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { desktop, desktopErrorText, type DesktopInfo, type UpdateStatus } from "../bridge";
import { setDesktopState, useDesktopAppSettings, useDesktopCapability, useDesktopInfo, useDesktopUpdate } from "../state";
import { BUILD_NAMES, PLATFORM_NAMES, Row, Rows, SwitchRow } from "./parts";

const SOURCE_URL = "https://github.com/octomergehq/otti-desktop";

const UI_KINDS: Record<DesktopInfo["ui"]["kind"], string> = {
  server: "This server's web app",
  local: "A local UI (doesn't update)",
  shell: "The app's own page",
};

export function AboutSection() {
  const info = useDesktopInfo();
  const update = useDesktopUpdate();
  const updates = useDesktopCapability("updates");
  const canInstall = useDesktopCapability("update-install");
  const autoUpdates = useDesktopCapability("auto-update");
  if (!info) return null;
  return (
    <SettingsSection id="about" title="About the app">
      <Rows>
        <Row label="Version" note={`${info.appVersion} · ${BUILD_NAMES[info.build]} · ${PLATFORM_NAMES[info.platform] ?? info.platform} ${info.arch}`} />
        {updates && update ? <UpdateRow update={update} canInstall={canInstall} /> : null}
        {autoUpdates && update?.unattended ? <AutoUpdateRow /> : null}
        <Row
          label="The window shows"
          note={
            <>
              {UI_KINDS[info.ui.kind] ?? info.ui.kind}
              {info.ui.notice ? <span className="mt-0.5 block text-amber-700 dark:text-amber-300">{info.ui.notice}</span> : null}
            </>
          }
        />
        <Row label="License" note="MIT License" />
        <Row
          label="Source"
          note="github.com/octomergehq/otti-desktop"
          control={
            <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => void desktop?.openExternal(SOURCE_URL)}>
              <ExternalLink aria-hidden />
              Open
            </Button>
          }
        />
      </Rows>
      <p className="text-xs text-muted-foreground">
        The desktop app is open source under the MIT License. The license grants no rights to the {PRODUCT_NAME} or Otti names and marks.
      </p>
    </SettingsSection>
  );
}

/** Update automatically: the app restarts into a new version by itself once nothing runs here. */
function AutoUpdateRow() {
  const settings = useDesktopAppSettings();
  const [saving, setSaving] = useState(false);
  if (!settings || !desktop) return null;
  const bridge = desktop;
  const save = async (updateAutomatically: boolean) => {
    setSaving(true);
    try {
      setDesktopState({ appSettings: await bridge.setAppSettings({ updateAutomatically }) });
    } catch (error) {
      toast.error("Couldn't change it", desktopErrorText(error));
    } finally {
      setSaving(false);
    }
  };
  return (
    <SwitchRow
      label="Update automatically"
      title="Restarts when you aren't using the app, no agent is working on this computer and no shell is open on it."
      checked={settings.updateAutomatically !== false}
      disabled={saving}
      onChange={(value) => void save(value)}
    />
  );
}

/** The app's updates, as its updater reports them: Restart to update, Download, or Check now. */
function UpdateRow({ update, canInstall }: { update: UpdateStatus; canInstall: boolean }) {
  const [busy, setBusy] = useState<"check" | "install" | null>(null);
  const run = async (what: "check" | "install") => {
    if (!desktop) return;
    setBusy(what);
    try {
      if (what === "install") await desktop.installUpdate();
      else setDesktopState({ update: await desktop.checkForUpdates() });
    } catch (error) {
      toast.error(what === "install" ? "Couldn't restart to update" : "Couldn't check for updates", desktopErrorText(error));
    } finally {
      setBusy(null);
    }
  };
  const id = "updates";
  if (!update.checks) return <Row id={id} label="Updates" note="Builds from source don't update themselves." />;

  const checked = update.checkedAt ? (
    <span title={formatDateTime(update.checkedAt)}> · checked {formatRelativeTime(update.checkedAt) ?? formatDateTime(update.checkedAt)}</span>
  ) : null;
  const checkNow = canInstall ? (
    <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={busy !== null} onClick={() => void run("check")}>
      {busy === "check" ? <Loader2 aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />}
      Check now
    </Button>
  ) : null;
  const manual = update.mode === "manual" && update.modeReason ? update.modeReason : null;

  if (update.state === "restarting")
    return (
      <Row
        id={id}
        label="Updates"
        note={
          <span role="status" className="inline-flex items-center gap-1.5">
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            Restarting to install {update.ready}…
          </span>
        }
      />
    );
  if (update.state === "ready" && update.ready)
    return (
      <Row
        id={id}
        label="Updates"
        note={`${update.ready} is downloaded: it installs when the app restarts.`}
        control={
          canInstall ? (
            <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={busy !== null} onClick={() => void run("install")}>
              {busy === "install" ? <Loader2 aria-hidden className="animate-spin" /> : <RotateCw aria-hidden />}
              Restart to update
            </Button>
          ) : null
        }
      />
    );
  if (update.state === "downloading")
    return (
      <Row
        id={id}
        label="Updates"
        note={
          <span role="status">
            Downloading {update.latest ?? "the new version"}…{typeof update.progress === "number" ? ` ${Math.round(update.progress)}%` : ""}
          </span>
        }
      />
    );
  if (update.state === "checking")
    return (
      <Row
        id={id}
        label="Updates"
        note={
          <span role="status" className="inline-flex items-center gap-1.5">
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            Checking for updates…
          </span>
        }
      />
    );
  if (update.available && update.latest)
    return (
      <Row
        id={id}
        label="Updates"
        note={`${update.latest} is available.${manual ? ` ${manual}` : update.state === "error" && update.error ? ` It couldn't be downloaded here: ${update.error}` : ""}`}
        control={
          <>
            {update.state === "error" ? checkNow : null}
            {update.downloadUrl ? (
              <Button type="button" size="sm" className={TOUCH_BUTTON} onClick={() => void desktop?.openExternal(update.downloadUrl!)}>
                <Download aria-hidden />
                Download {update.latest}
              </Button>
            ) : null}
          </>
        }
      />
    );
  if (update.state === "error")
    return (
      <Row
        id={id}
        label="Updates"
        note={
          <>
            Couldn't check for updates: {update.error ?? "unknown error"}
            {checked}
          </>
        }
        control={checkNow}
      />
    );
  return (
    <Row
      id={id}
      label="Updates"
      note={
        <>
          Up to date{checked}
          {manual ? `. ${manual}` : null}
        </>
      }
      control={checkNow}
    />
  );
}
