import type { PromptWorker } from "@/app/chat/worker-selection";
import { PRODUCT_NAME } from "@/app/product-name";
import type { TerminalLink } from "@/platform-lib/product-terminal";

/** Where a Shell's shell stands. */
export type Shell =
  /** This tab's last one is being found again, or a new one opened, once it is `asked` for. */
  | { state: "opening"; asked?: boolean }
  | { state: "running" }
  /** None runs, and only the person opens another: how the last one ended, or why none opened (the server's code and
   * its reason). */
  | { state: "ended"; text: string }
  | { state: "refused"; code?: string; text: string };

/** What a person can do about a shell that isn't there. */
export type ShellAction = "open" | "retry" | "reconnect" | "settings";

/** What a Shell says while there is no shell to type in: `working` goes on by itself (`slow`: what explains it once it
 * takes long), `choose` has no worker yet, `away` is a worker that isn't there, `ended` a shell that is over and
 * `problem` what keeps one from opening. */
export type ShellStatus = { tone: "working" | "choose" | "away" | "ended" | "problem"; title: string; detail?: string; slow?: string; action?: ShellAction };

/** How a shell ended, and why where that is known, as a title and its detail. */
function endedStatus(text: string): Pick<ShellStatus, "title" | "detail"> {
  const [, title, why] = /^(.+?)\.(?: (.+))?$/.exec(text) ?? [null, text];
  return { title: title!, ...(why ? { detail: why } : {}) };
}

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?…]$/.test(text) ? "" : "."}`;
const sentences = (...texts: Array<string | null | undefined | false>) => texts.filter((text): text is string => !!text).map(sentence).join(" ") || undefined;

/**
 * What the Shell says now; null while a shell runs and answers. The transport knows whether the shell answers, what it
 * waits for and whether it still keeps what is typed (`link`); the account's list knows why a worker doesn't answer, and
 * is what an opening waits for. So a worker that is away is reconnected to for as long as keys wait for it, as when it
 * restarts, and disconnected from then on.
 */
export function shellStatus({
  shell,
  link,
  label,
  worker,
  remote,
  whose = "your",
  inputLost,
}: {
  shell: Shell;
  link: TerminalLink;
  /** The worker's label; none in a chat that has no worker yet. */
  label: string | undefined;
  /** The worker in the account's list: undefined while that isn't known, null once it isn't there any more. */
  worker: PromptWorker | null | undefined;
  /** It is a remote, or was one while it was in the list. */
  remote: boolean;
  /** Whose workers they are, where they aren't the reader's own: "Acme's". */
  whose?: string;
  /** Something typed while the worker was away is lost. */
  inputLost: boolean;
}): ShellStatus | null {
  const running = shell.state === "running";
  const connected = link.state === "connected";
  const name = label ?? "the worker";
  const away = worker?.live === false;
  if (running && connected && !(inputLost && away)) return inputLost ? { tone: "problem", title: `What you typed while ${name} was away wasn't sent` } : null;
  // Without the server's answer, what the list says of the worker is old.
  if (!connected && link.wait === "server") return { tone: "working", title: `Reconnecting to ${PRODUCT_NAME}…` };
  const notSent = inputLost && "What you typed wasn't sent";
  if (worker === null) return { tone: "away", title: `${name} is no longer one of ${whose} ${remote ? "remotes" : "workers"}`, detail: sentences(notSent) };
  if (away && worker.socketConnected && !(running && link.keysWait)) return { tone: "working", title: `${name} is starting…`, detail: sentences(notSent) };
  // The list decides where it knows the worker: one that is back has only not answered yet.
  if (!link.keysWait && (away || (worker === undefined && !connected && link.wait === "worker")))
    return {
      tone: "away",
      title: `${name} is disconnected`,
      detail: sentences(worker?.lastSeen, notSent, shell.state === "opening" && "The shell opens when it's back"),
      action: "reconnect",
    };
  if (shell.state === "ended") return { tone: "ended", ...endedStatus(shell.text), action: "open" };
  // A worker that opens no new shell now; one that runs there goes on, and is found again.
  if (connected && !running && worker?.updateRequired)
    return { tone: "problem", title: `${name} needs an update`, detail: "It opens no new shells until it's updated.", action: "settings" };
  if (connected && !running && worker?.notTakingWork)
    return { tone: "problem", title: `${name} isn't taking work`, detail: sentences(worker.notTakingWork.reasonText, "The shell opens once it does") };
  if (shell.state === "refused")
    return shell.code === "worker_selection_required"
      ? { tone: "choose", title: "This chat has no worker yet", detail: "It gets one with its first message." }
      : { tone: "problem", title: "The shell didn't open", detail: shell.text, action: "retry" };
  const waitsFor = worker?.newWorkWaitsFor ?? link.wait;
  return {
    tone: "working",
    title:
      waitsFor === "update"
        ? `${name} is updating…`
        : waitsFor === "maintenance"
          ? "Waiting for maintenance to end…"
          : waitsFor === "copy" && !running
            ? `${name} is copying ${whose} workspace…`
            : `${running ? "Reconnecting" : "Connecting"} to ${name}…`,
    detail: sentences(notSent),
    // The branch's files come before its first shell on a worker; a remote has none.
    slow: shell.state === "opening" && shell.asked && !waitsFor && worker?.liveness !== "stale" && !remote ? "The first shell on a branch takes longer." : undefined,
  };
}

/** Whether the worker opens a new shell now, as far as the list says. */
export const opensShells = (worker: PromptWorker | null | undefined): boolean =>
  worker === undefined || (!!worker?.live && !worker.updateRequired && !worker.notTakingWork);
