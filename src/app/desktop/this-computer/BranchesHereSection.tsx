/**
 * Branches on this computer: where the worker here keeps the account's projects (every branch's checkout, current
 * within seconds of a change wherever an agent works), and the editor that a branch's Open in … opens it in: Visual
 * Studio Code, by its links, or an application the person chooses in the app's own dialog (PyCharm, IntelliJ IDEA,
 * any editor that opens a folder). The app keeps the choice; a page never names a program itself.
 */
import { useEffect, useId, useState, type FormEvent } from "react";
import { Copy, FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/components/ui/toast";
import { SettingsSection, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { desktop, desktopErrorText, type AppSettings, type EditorSettings } from "../bridge";
import { workerIsRemote } from "../clients";
import { copyLocalPath, localWorkspaceOf, revealLabel, revealLocalFolder } from "../local-folders";
import { setDesktopState, useDesktopAppSettings, useDesktopCapability, useDesktopInfo, useLocalClient } from "../state";
import { Row, Rows } from "./parts";

export function BranchesHereSection() {
  const editorCapable = useDesktopCapability("editor");
  const status = useLocalClient("worker");
  const workspace = localWorkspaceOf(status);
  // An app that predates bridge 5 says neither where the projects are nor what opens them.
  if (!editorCapable && workspace === undefined) return null;
  return (
    <SettingsSection
      id="editor"
      title="Branches on this computer"
      description={`${workerIsRemote() ? "A worker in WSL on this computer" : "The worker on this computer"} keeps a copy of every branch, current within seconds of a change wherever an agent works. A branch's menu opens it in your editor, shows it in the file manager or copies its path.`}
    >
      <Rows>
        <ProjectsFolderRow />
        {editorCapable ? <EditorRow /> : null}
      </Rows>
    </SettingsSection>
  );
}

/** Where the projects are: the `projects` folder of the workspace the menus use, with Reveal and Copy path. */
function ProjectsFolderRow() {
  const platform = useDesktopInfo()?.platform;
  const workspace = localWorkspaceOf(useLocalClient("worker"));
  if (workspace === undefined) return null;
  if (!workspace)
    return (
      <Row
        label="Your projects"
        note={platform === "win32" ? "No copy here yet: run otti-worker in WSL." : "No copy here yet: start the worker on this computer, above."}
      />
    );
  const folder = `${workspace.root.replace(/[\\/]+$/, "")}${workspace.root.startsWith("\\\\") ? "\\" : "/"}projects`;
  return (
    <Row
      label="Your projects"
      note={
        <span className="flex flex-col gap-0.5">
          <span className="select-text break-all font-mono text-xs">{folder}</span>
          <span>
            Kept by {workspace.worker}
            {workspace.wsl ? `, in WSL ${workspace.wsl}` : ""}: a folder for each project, and in it one for each branch.
          </span>
        </span>
      }
      control={
        <>
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => void revealLocalFolder(folder)}>
            <FolderOpen aria-hidden />
            {revealLabel(platform)}
          </Button>
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => void copyLocalPath(folder)}>
            <Copy aria-hidden />
            Copy path
          </Button>
        </>
      }
    />
  );
}

/** The editor: Visual Studio Code, or an application chosen in the app's dialog (Choose…, Change…), with its name. */
function EditorRow() {
  const id = useId();
  const editor = useDesktopAppSettings()?.editor;
  const [busy, setBusy] = useState(false);
  if (!editor || !desktop) return null;
  const bridge = desktop;

  const apply = async (change: () => Promise<AppSettings>) => {
    setBusy(true);
    try {
      setDesktopState({ appSettings: await change() });
    } catch (error) {
      toast.error("Couldn't change the editor", desktopErrorText(error));
    } finally {
      setBusy(false);
    }
  };
  const choose = () => void apply(() => bridge.chooseEditor());
  const use = (value: EditorSettings["use"]) => {
    if (value === editor.use) return;
    // Without an application yet, choosing one asks for it in the app's dialog.
    if (value === "application" && !editor.application) return choose();
    void apply(() => bridge.setAppSettings({ editor: value }));
  };
  const application = editor.application;

  return (
    <div className="min-w-0 space-y-3 py-3">
      <div className="space-y-0.5">
        <p className="text-sm font-medium">Editor</p>
        <p className="text-sm text-muted-foreground">The app that opens a branch's folder from its menu (Open in …).</p>
      </div>
      <RadioGroup value={editor.use} onValueChange={(value) => use(value as EditorSettings["use"])} disabled={busy} className="gap-3">
        <div className="flex items-start gap-3">
          <RadioGroupItem id={`${id}-vscode`} value="vscode" className="mt-0.5" />
          <Label htmlFor={`${id}-vscode`} className="flex flex-col items-start gap-0.5 text-sm">
            Visual Studio Code
            <span className="font-normal text-muted-foreground">
              {editor.vscode ? "It asks once before it opens a folder that another app sends it." : "Not installed on this computer."}
            </span>
          </Label>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
            <RadioGroupItem id={`${id}-application`} value="application" className="mt-0.5" />
            <Label htmlFor={`${id}-application`} className="flex min-w-0 flex-col items-start gap-0.5 text-sm">
              {application ? application.name : "Another application"}
              <span className="break-all font-normal text-muted-foreground">
                {application
                  ? application.available
                    ? application.path
                    : `Not at ${application.path} any more: choose it again.`
                  : "PyCharm, IntelliJ IDEA or any editor that opens a folder, chosen in a dialog of the app."}
              </span>
            </Label>
          </div>
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={busy} onClick={choose}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
            {application ? "Change…" : "Choose…"}
          </Button>
        </div>
      </RadioGroup>
      {application ? <EditorName key={application.path} name={application.name} disabled={busy} onRename={(name) => apply(() => bridge.setAppSettings({ editorName: name }))} /> : null}
    </div>
  );
}

/** The chosen application's name in the menus (Open in PyCharm). */
function EditorName({ name, disabled, onRename }: { name: string; disabled: boolean; onRename: (name: string) => Promise<void> }) {
  const id = useId();
  const [value, setValue] = useState(name);
  useEffect(() => setValue(name), [name]);
  const trimmed = value.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (trimmed && trimmed !== name) void onRename(trimmed);
  };
  return (
    <form onSubmit={submit} className="flex min-w-0 flex-wrap items-center gap-2 pl-7">
      <Label htmlFor={id} className="text-sm font-normal text-muted-foreground">
        Name in menus
      </Label>
      <Input id={id} value={value} maxLength={60} onChange={(event) => setValue(event.target.value)} className="h-11 w-48 md:h-8" autoComplete="off" spellCheck={false} />
      <Button type="submit" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={disabled || !trimmed || trimmed === name}>
        Rename
      </Button>
    </form>
  );
}
