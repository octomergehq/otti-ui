/**
 * What the Workers and Browser pages both show about a personal client:
 * its host, one version line, whether it is connected, its last update, and
 * why the server refuses it new work. The pages poll their own data; nothing
 * here reads from the server.
 */
import { useState, type ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { chromeUpdateSteps, type ChromeUpdate } from "@ricsam/r5d-api/chrome-update";
import { installedCommandNames, OTTI_COMMANDS, R5D_COMMANDS, type CommandNames } from "@ricsam/r5d-api/command-names";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { InfoPopover } from "@/app/teams/team-ui";
import { formatAge, type ResourceLiveness } from "../../../../shared/external-freshness";
import type { ClientCompatibilityView, ClientNamesView, LifeVestView, WorkerRuntimeView, WorkerShellView, WorkerToolsView } from "../../../../contract";
import { CopyCommand, DocsLink, formatDateTime, formatRelativeTime, TOUCH_BUTTON, type StatusTone } from "../settings-ui";

export function hostInfoString(hostInfo: Record<string, unknown> | null | undefined, key: string): string | null {
  const value = hostInfo?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

/** "macbook · darwin arm64", or "Host details unavailable". */
export function formatHostInfo(hostInfo: Record<string, unknown> | null | undefined): string {
  const hostname = hostInfoString(hostInfo, "hostname");
  const platform = [hostInfoString(hostInfo, "platform"), hostInfoString(hostInfo, "arch")].filter(Boolean).join(" ");
  const parts = [hostname, platform].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Host details unavailable";
}

/** "darwin arm64", or null. */
export function formatPlatform(hostInfo: Record<string, unknown> | null | undefined): string | null {
  return [hostInfoString(hostInfo, "platform"), hostInfoString(hostInfo, "arch")].filter(Boolean).join(" ") || null;
}

/** "macOS" for darwin, "Linux" for linux, "Windows" for win32. */
export function systemName(platform: string | null): string | null {
  if (!platform) return null;
  return ({ darwin: "macOS", linux: "Linux", win32: "Windows" } as Record<string, string>)[platform] ?? platform;
}

/** What people call a Linux distribution in WSL on their PC. */
export const wslName = (distribution: string): string => `${distribution} (WSL)`;

/** "macOS arm64", or null: the system by its name, as the worker menus' dialogs show it. */
export function systemText(hostInfo: Record<string, unknown> | null | undefined): string | null {
  return [systemName(hostInfoString(hostInfo, "platform")), hostInfoString(hostInfo, "arch")].filter(Boolean).join(" ") || null;
}

/** The commands an install from this environment gives a machine, by the
 * response that carries its install commands (`GET /user/workers` or
 * `GET /user/browser`): Octomerge's when they name the
 * front doors (`frontDoors`), today's for a release from before them and from
 * a server that doesn't say. Until the response arrives (null), Octomerge's,
 * the usual answer, so the texts don't change once it does. The commands and
 * texts around an install command name these. */
export function installCommandNames(install: { frontDoors?: boolean } | null | undefined): CommandNames {
  return !install || install.frontDoors ? OTTI_COMMANDS : R5D_COMMANDS;
}

/** The commands a worker's install knows (`commandNames` of `GET /user/workers`),
 * which its reconnect, update and version texts name; from a server that
 * doesn't say, by the front door its launch names, if any. */
export function workerCommandNames(worker: {
  commandNames?: { cli: string; worker: string };
  identity?: { launch?: { command?: unknown } | null } | null;
}): { cli: string; worker: string } {
  return worker.commandNames ?? installedCommandNames(worker.identity?.launch);
}

/** `otti-worker start …` (`command`: the worker's command, `r5d-worker` for an
 * install from before the front doors) of the installed CLI for this
 * environment: "Add a worker or remote"'s start step and a worker's reconnect
 * command (`workerReconnectCommand`). `root`: its `--root`, as a word of the
 * command (`shellWord`). */
export function workerStartCommand(command: string, label: string, remote = false, root: string | null = null): string {
  return `${command} start ${remote ? "--remote " : ""}--label ${label}${root ? ` --root ${root}` : ""} --base-url ${appOrigin()}`;
}

/** The root a worker keeps its state under (its `--root`), from the data
 * directory it last reported, `<root>/personal/<key>`; null when it
 * reported none, or another layout. */
export function workerRoot(dataDirectory: string | null | undefined): string | null {
  return dataDirectory?.match(/^(.+)[\\/]personal[\\/][0-9a-f]{32}[\\/]?$/)?.[1] ?? null;
}

/** Whether `root` is a default root of the worker, which a start without
 * --root finds: `~/.local/share/otti`, or `~/.local/share/r5d` for a worker
 * set up there earlier, under the home of whoever ran it. */
const isDefaultWorkerRoot = (root: string) => /[\\/]\.local[\\/]share[\\/](?:otti|r5d)$/.test(root);

/** `value` as one word of a command pasted in a terminal: as it is when
 * it is plain, else quoted: in double quotes on Windows (PowerShell, cmd and
 * Git Bash take them; a path there has no `"`), in single quotes elsewhere. */
export function shellWord(value: string, windows = false): string {
  if (/^[\w@%+=:,./-]+$/.test(value)) return value;
  return windows ? `"${value}"` : `'${value.replace(/'/g, `'\\''`)}'`;
}

/** The command that connects a worker or remote again: the start of the
 * installed CLI its install knows (`workerCommandNames`), with the root it
 * last ran on when that isn't the default, since a start on another root is
 * another worker, with a fresh copy of the workspace. Settings → Workers
 * copies it, and the machine's settings show it while it is disconnected. */
export function workerReconnectCommand(worker: {
  label: string;
  remote?: unknown;
  dataDirectory?: string | null;
  hostInfo: Record<string, unknown> | null | undefined;
  commandNames?: { cli: string; worker: string };
  identity?: { launch?: { command?: unknown } | null } | null;
}): string {
  const root = workerRoot(worker.dataDirectory);
  const rootWord = root && !isDefaultWorkerRoot(root) ? shellWord(root, hostInfoString(worker.hostInfo, "platform") === "win32") : null;
  return workerStartCommand(workerCommandNames(worker).worker, worker.label, !!worker.remote, rootWord);
}

/** A client's sign-in for this environment, as the installed CLI runs
 * it, by the commands its install knows (`installCommandNames`): `auth`
 * alone is the worker's and the browser's `auth login`, and the CLI takes its
 * connection options before the command. `remote` asks a worker's sign-in for
 * Remote access, and `secrets` for Remote with secrets. */
export function signInCommand(client: "cli" | "worker" | "browser", names: CommandNames, remote = false, secrets = false): string {
  return client === "cli"
    ? `${names.cli} --base-url ${appOrigin()} auth login`
    : `${names[client]} auth ${remote ? (secrets ? "--remote --secrets " : "--remote ") : ""}--base-url ${appOrigin()}`;
}

/** Whether npx started a worker or browser: Update CLIs installs CLIs it
 * does not run, so it updates by itself, or by hand with the install and a
 * start of the installed client. */
export function runsFromNpx(client: { identity?: { launch?: { method: string } | null } | null } | null | undefined): boolean {
  return client?.identity?.launch?.method === "npx";
}

/** Where Bun's global install puts the commands: `~/.bun/bin`, which
 * Bun's own installer puts on PATH and a Bun from Homebrew or npm doesn't;
 * `%USERPROFILE%\.bun\bin` on Windows, for a client that runs there
 * (`windows`: the browser, which also runs on Windows).
 * `worker`: the install is the worker's, which refuses hard-linked files. */
export function BunPathNote({ command, worker = false, windows = false, className }: { command: string; worker?: boolean; windows?: boolean; className?: string }) {
  const code = (text: string) => <code className="font-mono">{text}</code>;
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      Bun puts the commands in {code("~/.bun/bin")}
      {windows ? <>, on Windows in {code("%USERPROFILE%\\.bun\\bin")}</> : null} ({code("bun pm bin -g")} shows it), which Bun&apos;s installer adds to your PATH. With a Bun from Homebrew
      or npm, add that directory to your PATH first if {code(command)} isn&apos;t found or runs an older copy.
      {worker ? (
        <> {code("--backend=copyfile")} copies the package files instead of hard-linking them: the worker refuses hard-linked files.</>
      ) : null}
    </p>
  );
}

/** This environment's address, as the browser reached it: the clients' `--base-url`. The app always runs in a
 * browser; it names no fixed address, since every installation and environment shares the bundle. */
export function appOrigin(): string {
  return typeof window !== "undefined" ? window.location.origin : "";
}

/** Copy a command and confirm it in a toast. */
export async function copyWithToast(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copied ${what}`);
  } catch {
    toast.error(`Could not copy the ${what}`, "The browser refused clipboard access.");
  }
}

/**
 * A release version for a one-line summary: `v0.0.195`. A production build
 * (`0.0.195-prod.<stamp>.g<revision>`) shows its release; a prerelease build
 * (`0.0.195-rev.g` and 40 hex digits) keeps 7 digits of its revision. The full
 * version belongs in Version details.
 */
export function shortVersion(version: string): string {
  const short = version.replace(/-prod\.\d+\.g[0-9a-f]+$/, "").replace(/(-rev\.g[0-9a-f]{7})[0-9a-f]+$/, "$1");
  return /^\d/.test(short) ? `v${short}` : short;
}

/** The one version line: "v0.0.195 · up to date" or "v0.0.195 → v0.0.196 available". */
export function versionSummary({
  version,
  target,
  updateAvailable,
  unknown = "Version unknown",
}: {
  version: string | null | undefined;
  target?: string | null;
  updateAvailable: boolean;
  unknown?: string;
}): string {
  if (!version) return unknown;
  const running = shortVersion(version);
  if (!updateAvailable) return `${running} · up to date`;
  // Two builds of one release shorten to the same text.
  const next = target ? shortVersion(target) : null;
  return next && next !== running ? `${running} → ${next} available` : `${running} · update available`;
}

/** "Connected" while live; otherwise "Last seen 5 minutes ago" with the full time as its title. */
export function ConnectionText({ liveness, lastSeenAt, now }: { liveness: ResourceLiveness; lastSeenAt: string | null | undefined; now: number }) {
  if (liveness === "connected") return <span>Connected</span>;
  if (!lastSeenAt) return <span>Never seen</span>;
  return <span title={formatDateTime(lastSeenAt)}>Last seen {formatRelativeTime(lastSeenAt, now) ?? formatDateTime(lastSeenAt)}</span>;
}

/** Liveness as a status badge's tone. */
export function livenessTone(liveness: ResourceLiveness): StatusTone {
  return liveness === "connected" ? "ok" : liveness === "stale" ? "warn" : "muted";
}

export function automaticUpdateMessage(state: string, kind: "worker" | "browser") {
  if (state === "downloading") return "Downloading an automatic update…";
  if (state === "failed") return "Automatic update failed. The current version is running; retrying shortly.";
  if (state === "waiting")
    return kind === "worker"
      ? "Automatic update ready. Waiting for running commands, terminals and forwards to finish."
      : "Automatic update ready. Reconnecting after the current browser action finishes; Chrome stays open.";
  return "Automatic updates enabled";
}

export type ClientLastUpdate = { outcome: "updated" | "failed"; at: string; toVersion: string | null; automatic: boolean | null; attempts: number };

/** The outcome of the client's last update within 30 days. */
export function LastUpdateLine({ update, now }: { update: ClientLastUpdate | null | undefined; now: number }) {
  if (!update) return null;
  const age = formatAge(now - Date.parse(update.at));
  const version = (
    <span className="min-w-0 max-w-full truncate font-mono" title={update.toVersion ?? undefined}>
      {update.toVersion ?? "a new release"}
    </span>
  );
  // A long prerelease version takes its own line before it truncates.
  return update.outcome === "updated" ? (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-1">
      <span className="shrink-0">Last update: {update.automatic ? "automatically updated" : "updated"} to</span>
      {version}
      <span className="shrink-0">· {age}</span>
    </p>
  ) : (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-1 text-destructive">
      <span className="shrink-0">Last update: installing</span>
      {version}
      <span className="shrink-0">
        failed{update.attempts > 1 ? ` ${update.attempts} times` : ""} · {age}
      </span>
    </p>
  );
}

/**
 * `r5d-worker 1.2.3 → 1.2.4`. A prerelease version is a single long word: the
 * target moves to its own line when both do not fit, and a version wider than
 * its column truncates, with the full version as its tooltip.
 */
export function CliVersion({ name, version, target }: { name: string; version: string; target?: string | null }) {
  return (
    <span className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1">
      <span className="flex min-w-0 max-w-full items-baseline gap-1">
        <span className="shrink-0">{name}</span>
        <span className="min-w-0 truncate font-mono" title={version}>
          {version}
        </span>
      </span>
      {target ? (
        <span className="flex min-w-0 max-w-full items-baseline gap-1">
          <span className="shrink-0">→</span>
          <span className="min-w-0 truncate font-mono" title={target}>
            {target}
          </span>
        </span>
      ) : null}
    </span>
  );
}

type EarlierKeeper = { version: string; startedAt: string; liveRuns: number | null; renewing: boolean };

/** What an earlier keeper still does: null once nothing runs in it any more (it only answers for finished commands). */
function earlierKeeperNote({ liveRuns, renewing }: EarlierKeeper): string | null {
  if (liveRuns === 0) return null;
  const runs = liveRuns === null ? "may still run commands" : `still runs ${liveRuns} command${liveRuns === 1 ? "" : "s"}`;
  return renewing ? `an earlier one, ${runs}` : `an earlier one, ${runs}, but doesn't answer the worker now`;
}

/** The keeper that owns the worker's shells. An adopted keeper of an
 * earlier release keeps running until the worker replaces it while idle.
 * Earlier keepers beside it are named while they still run something. */
export function KeeperVersion({ keeper }: { keeper: { version: string; matchesWorker: boolean; predecessors?: EarlierKeeper[] } | null | undefined }) {
  if (!keeper) return null;
  return (
    <>
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-1">
        <CliVersion name="keeper" version={keeper.version} />
        {keeper.matchesWorker ? null : <span>(from an earlier release; replaced once the worker is idle)</span>}
      </p>
      {keeper.predecessors?.map((earlier) => {
        const note = earlierKeeperNote(earlier);
        return note ? (
          <p key={`${earlier.version} ${earlier.startedAt}`} className="flex min-w-0 flex-wrap items-baseline gap-x-1">
            <CliVersion name="keeper" version={earlier.version} />
            <span>({note})</span>
          </p>
        ) : null;
      })}
    </>
  );
}

/** The shell the worker's terminals and agent commands run in, and why:
 * the login shell, `--shell`, or the fallback for one it could not use. On
 * native Windows the default is Git Bash unless `--shell` names
 * PowerShell or cmd; the other shells a request may name there follow it
 * (Git Bash among them when it is found but not the default). */
export function WorkerShellLine({ shell }: { shell: WorkerShellView | null | undefined }) {
  if (!shell) return null;
  const origin = shell.source === "option" ? "--shell" : "login shell";
  const windows = /^[A-Za-z]:\\/.test(shell.path);
  const note = shell.fallback
    ? shell.fallback.reason === "sh"
      ? `instead of ${origin} ${shell.fallback.requested}`
      : `${origin} ${shell.fallback.requested} is ${shell.fallback.reason === "unsupported" ? "not bash, zsh or sh" : "not installed"}`
    : shell.source === "default"
      ? windows ? "Git Bash, the default" : "no login shell set"
      : origin;
  const others = windows ? (["bash", "sh", "pwsh", "powershell", "cmd"] as const).filter((name) => name !== shell.name && shell.available[name]) : [];
  return (
    <p className="flex min-w-0 flex-wrap items-baseline gap-x-1">
      <span className="flex min-w-0 max-w-full items-baseline gap-1">
        <span className="shrink-0">shell</span>
        <span className="min-w-0 truncate font-mono" title={shell.path}>
          {shell.path}
        </span>
      </span>
      <span>({note})</span>
      {others.length ? <span>· also {others.join(", ")}</span> : null}
    </p>
  );
}

/** What a worker's life vest did, as a sentence about the worker:
 * "Resumed it after a signal stopped it (17 processes)", "Started it again
 * after it exited with code 1, 3 times in a row". */
export function lifeVestRevivalText(revival: LifeVestView["revivals"][number]): string {
  const times = revival.count > 1 ? `, ${revival.count} times in a row` : "";
  if (revival.reason === "stopped")
    return `Resumed it after a signal stopped it${revival.processes ? ` (${revival.processes} process${revival.processes === 1 ? "" : "es"})` : ""}${times}`;
  if (revival.reason === "hung") return `Started it again after it hung${revival.killed ? " and had to be killed" : ""}${times}`;
  const exit = revival.signal ? `it was ended by ${revival.signal}` : revival.exitCode !== null ? `it exited with code ${revival.exitCode}` : "it exited";
  return `Started it again after ${exit}${times}`;
}

/** A worker's life vest for its details: its last revival, which says
 * why the worker was away, or none since it started, and what it does.
 * Nothing for a worker that doesn't report it (an earlier release). */
export function LifeVestStatus({ lifeVest, now }: { lifeVest: LifeVestView | undefined; now: number }) {
  if (!lifeVest) return null;
  const age = (at: string) => {
    const time = Date.parse(at);
    return Number.isFinite(time) ? <span title={formatDateTime(at)}>{formatRelativeTime(Math.min(time, now), now) ?? formatDateTime(at)}</span> : null;
  };
  const last = lifeVest.revivals.at(-1);
  const earlier = lifeVest.revivals.length - 1;
  return (
    <div className="min-w-0">
      {last ? (
        <p>
          {lifeVestRevivalText(last)}
          <span className="text-muted-foreground">
            {" · "}
            {age(last.at)}
            {earlier > 0 ? ` · ${earlier} earlier revival${earlier === 1 ? "" : "s"}` : ""}
          </span>
        </p>
      ) : (
        <p>
          No revivals<span className="text-muted-foreground"> since it started {age(lifeVest.startedAt)}</span>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        It resumes the worker after a signal stops it, and starts it again after it exits or hangs.
        {lifeVest.selfResume ? null : " On this machine it can't resume itself (Linux only): a stop of every process of the worker's user stops it too."}
      </p>
    </div>
  );
}

/** What each kind of path in a names report is, for a person. */
const NAMES_PATH_TEXT: Record<string, string> = { root: "Root", installation: "Workspace", signIn: "Sign-in", browserBase: "State" };

/**
 * Which earlier names a worker or browser still uses (its identity's
 * `names`), for its details: the paths and the launcher left to move, and
 * how to move them, or that its names are current. Nothing for a client that
 * doesn't report it (an earlier release). `platform` is its host's: a
 * worker or remote on native Windows keeps its state where it is.
 */
export function ClientNamesDetail({ names, kind, platform }: { names: ClientNamesView | null | undefined; kind: "worker" | "browser"; platform: string | null }) {
  if (!names) return null;
  const code = (text: string) => <code className="font-mono">{text}</code>;
  const launcher = names.launcher.version ? ` (launcher ${names.launcher.version})` : "";
  const oldLauncher = names.launcher.variables === "earlier";
  if (!names.earlier.length && !oldLauncher)
    return (
      <div className="min-w-0">
        <p>Current names</p>
        <p className="text-xs text-muted-foreground">
          Its state, its sign-in and its launcher use the current names{launcher}.
        </p>
      </div>
    );
  return (
    <div className="min-w-0">
      <p>Earlier names to move</p>
      <ul className="min-w-0 space-y-0.5">
        {names.earlier.map((entry) => (
          <li key={`${entry.kind}:${entry.path}`} className="min-w-0 [overflow-wrap:anywhere]">
            <span className="text-muted-foreground">{NAMES_PATH_TEXT[entry.kind] ?? entry.kind} </span>
            <span className="font-mono text-xs">{entry.path}</span>
          </li>
        ))}
        {oldLauncher ? (
          <li className="min-w-0">
            <span className="text-muted-foreground">Launcher </span>
            from an earlier release
          </li>
        ) : null}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">
        {platform === "win32" ? (
          <>On Windows a worker keeps its state where it is.{oldLauncher ? " Install the CLIs on its computer again, then start it again." : ""}</>
        ) : names.earlier.length ? (
          <>
            On its computer, install the CLIs again, stop its clients (workers, remotes, browsers and the desktop app), run {code("otti-worker move --to ~/.local/share/otti")}, which moves
            the {kind === "browser" ? "browser's state, the workers' state" : "workers' state, the browser's state"} and the sign-in together, and start the clients again.
            {kind === "worker" ? <> A worker started with {code("--root")} moves with {code("--root <its root> --to <its new root>")}.</> : null}
          </>
        ) : (
          <>Its launcher passes its settings under earlier names: install the CLIs on its computer again, then start it again.</>
        )}
      </p>
    </div>
  );
}

/** Why Docker is there but can't be used, in a phrase after "Docker found, but". */
const DOCKER_UNUSABLE_TEXT: Record<NonNullable<WorkerToolsView["docker"]["reason"]>, string> = {
  permission: "this worker's user may not use its socket",
  not_running: "its daemon isn't running",
  not_responding: "it didn't answer within 5 seconds",
  error: "it failed",
};

export type WorkerToolLine = { key: string; text: string; tone: "ok" | "absent" | "warn"; detail?: string | null };

/** Each tool of a worker in one line, as agents' commands find it:
 * "git 2.43.0", "Node.js not found", "Docker 29.8.1" or why Docker can't be
 * used. Null tools, from a worker that doesn't report them,
 * are unknown, never missing. */
export function workerToolLines(tools: WorkerToolsView | null | undefined): WorkerToolLine[] | null {
  if (!tools) return null;
  const version = (key: "git" | "node" | "bun", name: string): WorkerToolLine => {
    const found = tools[key];
    return found ? { key, text: `${name} ${found}`, tone: "ok" } : { key, text: `${name} not found`, tone: "absent" };
  };
  const docker = tools.docker;
  const dockerLine: WorkerToolLine =
    docker.state === "usable"
      ? { key: "docker", text: docker.version ? `Docker ${docker.version}` : "Docker works", tone: "ok" }
      : docker.state === "unusable"
        ? { key: "docker", text: `Docker found, but ${DOCKER_UNUSABLE_TEXT[docker.reason ?? "error"]}`, tone: "warn", detail: docker.detail }
        : { key: "docker", text: "Docker not found", tone: "absent" };
  return [version("git", "git"), version("node", "Node.js"), version("bun", "Bun"), dockerLine];
}

/** A worker's tools for its details: one line each, how to give agents a tool
 * they don't find, and when the worker checked. Where agents look is behind the
 * info button: where a terminal of the person's shell does, or on Windows
 * itself (`platform`, its host's) on the Path the worker or remote started
 * with. A warning takes the place of both when that shell gave no answer.
 * "Unknown" for a worker that doesn't report its tools (an older release, or a
 * start whose first check hasn't finished). */
export function WorkerToolsList({ tools, now, platform, remote = false }: { tools: WorkerToolsView | null | undefined; now: number; platform?: string | null; remote?: boolean }) {
  const windows = platform === "win32";
  const lines = workerToolLines(tools);
  if (!tools || !lines) {
    return (
      <div className="min-w-0">
        <p>Unknown</p>
        <p className="text-xs text-muted-foreground">This worker hasn&apos;t reported its tools. Workers on the current release report them when they connect.</p>
      </div>
    );
  }
  const checked = Date.parse(tools.checkedAt);
  const checkedText = Number.isFinite(checked) ? formatRelativeTime(Math.min(checked, now), now) : null;
  const machine = remote ? "remote" : "worker";
  const missing = lines.some((line) => line.tone === "absent");
  const { searchPath } = tools;
  // A worker from before it reported its search path looks in three system folders: it updates itself.
  const about = windows
    ? { where: `Agents find the programs on the Windows Path that the ${machine} started with.`,
        missing: `To give agents a tool, add its folder to your Windows Path (Settings → System → About → Advanced system settings → Environment Variables), then start the ${machine} again from a new window.` }
    : searchPath?.read
      ? { where: `Agents find the programs that your terminal finds on this computer. The ${machine} asks your shell where to look each time it starts.`,
          missing: `Install what agents need on this computer, then start the ${machine} again.` }
      : null;
  return (
    <div className="min-w-0">
      <ul className="min-w-0 space-y-0.5">
        {lines.map((line) => (
          <li key={line.key} className="min-w-0">
            <span className={cn(line.tone === "absent" && "text-muted-foreground", line.tone === "warn" && "text-amber-700 dark:text-amber-300")}>{line.text}</span>
            {line.detail ? <span className="block font-mono text-xs text-muted-foreground">{line.detail}</span> : null}
          </li>
        ))}
      </ul>
      {searchPath && !searchPath.read ? (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
          When the {machine} started, {searchPath.shell.slice(searchPath.shell.lastIndexOf("/") + 1)} didn&apos;t say where it finds programs, so agents may miss some that your terminal finds. The {machine}&apos;s log says why.
        </p>
      ) : null}
      {about && missing ? <p className="mt-1 text-xs text-muted-foreground">{about.missing}</p> : null}
      <p className="mt-1 flex min-w-0 items-center gap-0.5 text-xs text-muted-foreground">
        {checkedText ? <span title={formatDateTime(tools.checkedAt)}>Checked {checkedText}</span> : null}
        {about ? (
          <InfoPopover label="Where agents find programs" className="[&_svg]:size-3.5">
            {about.where}
          </InfoPopover>
        ) : null}
      </p>
    </div>
  );
}

/** The Bun a worker itself runs on, for its details: its version and its
 * executable, apart from the Bun agents' commands find (its tools), which
 * can be another. `refused`: the worker said that Bun is too old to start
 * on (`bun_too_old`); its startup message says what to do. Nothing for a
 * worker that doesn't report it (an earlier release). */
export function WorkerRuntimeDetail({ runtime, refused = false }: { runtime: WorkerRuntimeView | null | undefined; refused?: boolean }) {
  if (!runtime) return null;
  return (
    <div className="min-w-0">
      <p className={cn(refused && "text-destructive")}>Bun {runtime.bun}</p>
      <p className="font-mono text-xs text-muted-foreground">{runtime.path}</p>
    </div>
  );
}

const UPDATE_REQUIRED_STEPS: Record<NonNullable<ClientCompatibilityView["resolution"]>, { worker: string; browser: string }> = {
  automatic_update: {
    worker: "It is updating automatically and takes new work again once the update completes.",
    browser: "It is updating automatically and takes new actions again once it has restarted.",
  },
  update_clis: { worker: "Choose Update CLIs to install the current release.", browser: "Install the current release on its computer, then restart the browser." },
  manual_update: {
    worker: "Install the current release on that machine, then restart the worker.",
    browser: "Install the current release on its computer, then restart the browser.",
  },
  restart_when_idle: {
    worker: "Let its running shells finish, then restart the worker: the restart replaces its idle keeper.",
    browser: "Restart the browser on its computer.",
  },
};
/** The update step of a client npx started: it moves to the installed
 * CLI, which the shown command installs at the current release. */
const NPX_UPDATE_STEP = {
  worker: "This worker runs from npx: install the CLIs with this command, then stop the worker and start it with its reconnect command.",
  browser: "This browser runs from npx: install the current release with this command, then stop the browser and start the installed one.",
};
/** The step of a browser installed before the front doors:
 * every instruction moves it to otti-browser, which the shown command installs. */
const SWITCH_STEP = "This browser runs an earlier install: install the current one on its computer with this command, then stop the browser and start the new one.";

/**
 * Why a client is below the server's declared minimum and the step that
 * resolves it, with the install command when the step is an install.
 */
export function ClientUpdateRequired({
  kind,
  compatibility,
  installCommand,
  npx = false,
  switching = false,
  className,
}: {
  kind: "worker" | "browser";
  compatibility: ClientCompatibilityView;
  /** Shown when the step is an install: the manual update command, or the browser's install command. */
  installCommand?: string | null;
  /** npx started the client: the step installs the CLI and starts the installed one. */
  npx?: boolean;
  /** A browser installed before the front doors: every step installs otti-browser first and starts it (`switchesToFrontDoor`). */
  switching?: boolean;
  className?: string;
}) {
  const switches = switching && kind === "browser" && !!compatibility.resolution && compatibility.resolution !== "automatic_update";
  const installs = switches || compatibility.resolution === "manual_update" || (kind === "browser" && compatibility.resolution === "update_clis");
  const step = compatibility.resolution
    ? npx && installs
      ? NPX_UPDATE_STEP[kind]
      : switches
        ? SWITCH_STEP
        : UPDATE_REQUIRED_STEPS[compatibility.resolution][kind]
    : null;
  return (
    <div role="status" className={cn("min-w-0 space-y-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs [overflow-wrap:anywhere]", className)}>
      <p className="font-medium text-destructive">
        {kind === "worker"
          ? "This server refuses new shells and workspace operations on this worker until it updates. Running work continues."
          : "This server refuses new browser actions until it updates. Reads continue."}
      </p>
      <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
        {compatibility.reasons.map((reason) => (
          <li key={`${reason.code}:${reason.message}`}>{reason.message}</li>
        ))}
      </ul>
      {step ? <p className="text-muted-foreground">{step}</p> : null}
      {installCommand && installs ? <CopyCommand command={installCommand} label={npx || switches ? "install command" : "update command"} className="bg-background/70" /> : null}
    </div>
  );
}

/** A browser's Chrome that is out of date: the newer one and what to do. The manual has the commands for the browser's
 * Docker image. */
export function ChromeUpdateNote({ update, className }: { update: ChromeUpdate; className?: string }) {
  return (
    <p className={cn("min-w-0 text-muted-foreground [overflow-wrap:anywhere]", className)}>
      Chrome {update.newest} is out, with security fixes. {chromeUpdateSteps(update)}
      {update.container === false ? null : (
        <>
          {" "}
          <DocsLink page="get-started/browser-container" anchor="updates">
            How to update it
          </DocsLink>
        </>
      )}
    </p>
  );
}

/** A client's line about its command's new name (`renameHint` of `GET
 * /user/workers` and `GET /user/browser`), for an install from before the
 * front doors: a quiet note, not an alert. */
export function RenameHint({ hint, className }: { hint: string | null | undefined; className?: string }) {
  return hint ? <p className={cn("text-xs text-muted-foreground", className)}>{hint}</p> : null;
}

/**
 * A labelled refresh button with a 44 px touch target. It spins for the refresh
 * it started, not for every background poll.
 */
export function RefreshButton({ onRefresh, label }: { onRefresh: () => Promise<unknown>; label: string }) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => void refresh()} disabled={refreshing} aria-label={label}>
      {refreshing ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />}
      Refresh
    </Button>
  );
}

/** A term and its value in a details sheet. */
export function DetailRow({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5 py-2 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-xs font-medium text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
