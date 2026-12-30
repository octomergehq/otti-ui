import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useAccount } from "@/app/account-scope";
import { MachineSettingsDialog } from "@/app/chat/machine-settings-dialog";
import { useAccountMachine } from "@/app/chat/use-prompt-workers";
import { followShellRedraws } from "@/lib/shell-redraw";
import { cn } from "@/lib/utils";
import { showTerminal, useProductTerminal } from "@/platform-hooks/use-product-terminal";
import { noteReloadActivity } from "@/platform-lib/frontend-release";
import type { TerminalExit, TerminalMessage } from "@/platform-lib/product-terminal";
import { formatTerminalExit, terminalSafeText } from "@ricsam/r5d-api/terminal-exit";
import { ShellBar, ShellLoading, ShellNotice, TERMINAL_BACKGROUND } from "./ShellNotice";
import { opensShells, shellStatus, type Shell, type ShellAction } from "./shell-status";
import "@xterm/xterm/css/xterm.css";

interface ShellViewProps {
  projectId: string;
  branchName: string;
  workerLabel?: string;
  /** The chat whose shell this is: the chat's side panel, or the Shell page a chat's link opened (by default the
   * chat whose page shows). The same chat, worker and branch attach the same shell. */
  sessionId?: string;
}

/** Streamed output arrives in whole characters. */
const utf8 = new TextDecoder();

/** A shell the page opened by itself that ends sooner than this is not opened
 * again by itself: a shell that cannot stay up must not loop. */
const AUTO_REOPEN_MIN_LIFETIME_MS = 10_000;
/** A shell that takes longer to open says why, and how long it has taken. */
const SLOW_OPENING_MS = 5_000;
/** A shell out of reach for less than this, back with the first or the second try, says nothing of it. */
const RECONNECT_NOTICE_MS = 2_500;
/** A shell that opened shows its terminal with its first output, and a silent one after this. */
const FIRST_OUTPUT_MS = 1_000;

/** What a shell that is over leaves: the screen it shares with the next one, if a program that was cut off had one to
 * itself (the cursor is saved first, so that nothing moves otherwise), no cursor, and nothing that such a program had
 * asked for (its keys, the mouse, a colour). */
const SHELL_OVER = "\x1b7\x1b[?1049l\x1b[?25l\x1b[?1l\x1b>\x1b[?1000;1002;1003;1004;1006l\x1b[?2004l\x1b[0m";
const SHOW_CURSOR = "\x1b[?25h";
/** What the terminal sends without anybody typing: where the mouse is, that the focus came or went, and answers to a
 * program's questions. */
// eslint-disable-next-line no-control-regex -- a terminal's sequences are control characters
const NOT_TYPED = /^\x1b(?:\[(?:[<M?>]|[IO]$|\d+;\d+R$|\d*n$)|[\]P].)/;

/** Whether the person ended the shell: it exited by itself (`exit`,
 * Ctrl-D, a command that ended it), or it was stopped by request (Stop under
 * Worker processes, `r5dctl ps stop`). Every other stop reason is the worker's
 * own: it stopped, restarted or hung the shell up, or a limit or a failure
 * ended it. */
function endedByPerson(exit: TerminalExit): boolean {
  return exit.reason == null || exit.reason === "requested";
}

function clampTerminalSize(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.max(1, Math.min(Math.floor(value), 500));
}

/** Fits the terminal to its container now rather than at the next frame. A
 * shell opened or reattached at xterm's default 80x24 and resized right
 * after redraws its prompt as laid out for the old width: the cursor moves up
 * past the prompt and erases the lines above it, such as why the previous
 * shell ended. */
function fitNow(fitAddon: FitAddon | null) {
  try {
    fitAddon?.fit();
  } catch {
    /* Not laid out yet; the observer fits it once it is. */
  }
}

/** Whether `active` has held for `ms`. */
function useLasting(active: boolean, ms: number): boolean {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setLasting(true), ms);
    return () => {
      clearTimeout(timer);
      setLasting(false);
    };
  }, [active, ms]);
  return active && lasting;
}

/** How long something has taken that had taken `from` ms as this came: "12 s", "2 min 5 s". */
function Elapsed({ from }: { from: number }) {
  const [since] = useState(() => Date.now() - from);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <span aria-hidden className="whitespace-nowrap tabular-nums opacity-70">
      {seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`}
    </span>
  );
}

/**
 * The shell of a branch's worker or of a chat: the one this tab opened there before, else a new one. An address that
 * names one of its running shells (`terminalId`, chosen among a chat's commands or a worker's processes) has the view
 * show that one from then on, also when another tab, another device or the CLI opened it; `onTerminalTaken` then takes
 * it out of the address.
 */
export function ShellView({ terminalId, onTerminalTaken, ...shell }: ShellViewProps & { terminalId?: string | null; onTerminalTaken?: () => void }) {
  return terminalId ? <ChosenTerminal {...shell} terminalId={terminalId} onTaken={onTerminalTaken} /> : <ShellTerminal {...shell} />;
}

/** In the terminal's place until this tab's shell is the chosen one: mounted before that, it would open one of its own. */
function ChosenTerminal({ projectId, branchName, workerLabel, sessionId, terminalId, onTaken }: ShellViewProps & { terminalId: string; onTaken?: () => void }) {
  useLayoutEffect(() => {
    showTerminal({ projectId, branchName, workerLabel, sessionId }, terminalId);
    onTaken?.();
  }, [branchName, onTaken, projectId, sessionId, terminalId, workerLabel]);
  return <ShellLoading />;
}

/**
 * A branch's terminal on a worker or remote. It opens a shell by itself, or finds this tab's last one again, once the
 * worker is there; what it waits for, and how a shell ended, it says in a notice of its own (ShellNotice.tsx), never
 * in the terminal, which holds only what its shells printed and, above a shell that replaced another, how that one
 * ended.
 */
function ShellTerminal({ projectId, branchName, workerLabel, sessionId }: ShellViewProps) {
  const [shell, setShell] = useState<Shell>({ state: "opening" });
  // Whether the terminal shows anything: until then the notice has its place.
  const [printed, setPrinted] = useState(false);
  // Whether something typed while the worker was away is lost, until something is typed again.
  const [inputLost, setInputLost] = useState(false);
  const [settingsOf, setSettingsOf] = useState<string | null>(null);
  // Each increment asks for one more shell once the transport is connected.
  const [openGeneration, setOpenGeneration] = useState(0);
  const terminalHostRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  /** The shell's output as this terminal shows it, at its own width. */
  const outputRef = useRef<(output: string) => string>((output) => output);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const ptyIdRef = useRef<string | null>(null);
  const resizeFrameRef = useRef<number | null>(null);
  const lastObservedSizeRef = useRef<{ width: number; height: number } | null>(null);
  const lastSentSizeRef = useRef<{ cols: number; rows: number } | null>(null);
  const openRequestedRef = useRef(false);
  const automaticOpenRef = useRef(false);
  const autoOpenedAtRef = useRef<number | null>(null);
  const printedRef = useRef(false);
  const connectedRef = useRef(false);
  const sendRef = useRef<ReturnType<typeof useProductTerminal>["send"]>(() => {});

  const { machine: worker, pending: workerPending } = useAccountMachine(workerLabel);
  const { team } = useAccount();
  // What it is stays known once it was removed.
  const [remote, setRemote] = useState(false);
  if (worker && !!worker.remote !== remote) setRemote(!!worker.remote);
  const workerAway = worker === null || worker?.live === false;
  // Since when it is away, once for each absence. One that was removed doesn't come back.
  const [awaySince, setAwaySince] = useState<number | null>(null);
  if (workerAway !== (awaySince !== null)) setAwaySince(workerAway ? (worker ? Date.now() - (worker.silentMs ?? 0) : 0) : null);

  /** A line of the page's own for the terminal, apart from what stands above it. */
  const aside = useCallback((text: string, style = "\x1b[2m") => `${printedRef.current ? "\r\n" : ""}${style}${text}\x1b[0m\r\n`, []);

  const opening = useCallback(() => {
    setShell({ state: "opening" });
    setOpenGeneration((value) => value + 1);
  }, []);

  /** The shell is gone (or was never opened). Its replacement opens by itself
   * when the transport says so or the worker ended the shell, and otherwise
   * on request. */
  const shellEnded = useCallback(
    (reopen: boolean, over: Extract<Shell, { text: string }>) => {
      ptyIdRef.current = null;
      lastSentSizeRef.current = null;
      openRequestedRef.current = false;
      const autoOpenedAt = autoOpenedAtRef.current;
      autoOpenedAtRef.current = null;
      terminalRef.current?.write(outputRef.current(SHELL_OVER));
      if (reopen && (autoOpenedAt === null || Date.now() - autoOpenedAt >= AUTO_REOPEN_MIN_LIFETIME_MS)) {
        automaticOpenRef.current = true;
        terminalRef.current?.write(aside(over.text));
        opening();
      } else {
        automaticOpenRef.current = false;
        setShell(over);
      }
    },
    [aside, opening],
  );

  const sendResize = useCallback(() => {
    const term = terminalRef.current;
    const ptyId = ptyIdRef.current;
    if (!term || !ptyId) {
      return;
    }
    fitNow(fitAddonRef.current);
    const cols = clampTerminalSize(term.cols, 80);
    const rows = clampTerminalSize(term.rows, 24);
    const lastSentSize = lastSentSizeRef.current;
    if (lastSentSize?.cols === cols && lastSentSize.rows === rows) {
      return;
    }
    lastSentSizeRef.current = { cols, rows };
    sendRef.current({
      type: "shell_pty_resize",
      ptyId,
      cols,
      rows,
    });
  }, []);

  const handleMessage = useCallback(
    (message: TerminalMessage) => {
      if (message.type === "shell_pty_opened") {
        openRequestedRef.current = true;
        ptyIdRef.current = message.ptyId;
        autoOpenedAtRef.current = automaticOpenRef.current ? Date.now() : null;
        automaticOpenRef.current = false;
        terminalRef.current?.write(SHOW_CURSOR);
        setShell({ state: "running" });
        sendResize();
        return;
      }

      if (message.type === "shell_pty_output") {
        if (message.ptyId === ptyIdRef.current) {
          const shows = () => {
            printedRef.current = true;
            setPrinted(true);
          };
          const output = typeof message.data === "string" ? message.data : utf8.decode(message.data);
          terminalRef.current?.write(outputRef.current(output), printedRef.current ? undefined : shows);
        }
        return;
      }

      if (message.type === "shell_pty_input_lost") {
        setInputLost(true);
        return;
      }

      if (message.type === "shell_pty_exit") {
        if (message.ptyId === ptyIdRef.current) {
          // A shell the person ended stays ended. So does one whose branch
          // was deleted, or whose copy this worker retired: no checkout is
          // left here to open another shell in. The person decides.
          shellEnded(!endedByPerson(message) && message.reason !== "checkout_deleted" && message.reason !== "checkout_retired", {
            state: "ended",
            text: formatTerminalExit(message),
          });
        }
        return;
      }

      if (message.type === "shell_pty_notice") {
        // Input the shell could not take: said once, and the shell goes on.
        if (!message.ptyId || message.ptyId === ptyIdRef.current) terminalRef.current?.write(aside(terminalSafeText(message.message), "\x1b[33m"));
        return;
      }

      if (message.type === "shell_pty_error") {
        // A refusal for an earlier shell (an input or resize that crossed its
        // end) says nothing about the one opening now.
        if (!message.ptyId || message.ptyId === ptyIdRef.current) {
          const text = terminalSafeText(message.message);
          shellEnded(message.reopen === true, message.ptyId || message.reopen ? { state: "ended", text } : { state: "refused", code: message.code, text });
        }
      }
    },
    [aside, sendResize, shellEnded],
  );

  const { send, link, lastExit, forgetExit } = useProductTerminal({
    projectId,
    branchName,
    workerLabel,
    sessionId,
    awaySince,
    onMessage: handleMessage,
  });
  const isConnected = link.state === "connected";
  sendRef.current = send;
  connectedRef.current = isConnected;

  const offered = shell.state === "ended" || shell.state === "refused";
  const openNewShell = useCallback(() => {
    // The person asks for it: how the last shell ended no longer holds it back.
    forgetExit();
    automaticOpenRef.current = false;
    setInputLost(false);
    if (shell.state === "ended" && printedRef.current) terminalRef.current?.write(aside(shell.text));
    opening();
    terminalRef.current?.focus();
  }, [aside, forgetExit, opening, shell]);

  useEffect(() => {
    const host = terminalHostRef.current;
    if (!host) {
      return;
    }

    const term = new Terminal({
      cursorBlink: true,
      convertEol: true,
      fontFamily: "'SFMono-Regular', 'Cascadia Code', 'Liberation Mono', Menlo, monospace",
      fontSize: 13,
      theme: {
        background: TERMINAL_BACKGROUND,
        foreground: "#e5e5e5",
        cursor: "#e5e5e5",
      },
      // A link a program prints. Its text can say anything, so the question names where it leads. The terminal's own way of
      // opening one starts with an empty window, which the desktop app doesn't open.
      linkHandler: {
        activate: (_event, address) => {
          if (window.confirm(`Open ${address}?`)) window.open(address, "_blank", "noopener,noreferrer");
        },
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(host);
    terminalRef.current = term;
    outputRef.current = followShellRedraws(term);
    fitAddonRef.current = fitAddon;

    const fitToHost = () => {
      resizeFrameRef.current = null;
      if (!terminalRef.current || !fitAddonRef.current) {
        return;
      }
      fitAddonRef.current.fit();
    };

    const scheduleFit = (size?: { width: number; height: number }) => {
      const width = Math.floor(size?.width ?? host.clientWidth);
      const height = Math.floor(size?.height ?? host.clientHeight);
      if (width <= 0 || height <= 0) {
        return;
      }
      const lastObservedSize = lastObservedSizeRef.current;
      if (lastObservedSize?.width === width && lastObservedSize.height === height) {
        return;
      }
      lastObservedSizeRef.current = { width, height };
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current);
      }
      resizeFrameRef.current = requestAnimationFrame(fitToHost);
    };

    scheduleFit();

    const dataDisposable = term.onData((input) => {
      // Live keystrokes are not retained for a retry: a new release
      // reloads this tab only after shell input has paused.
      noteReloadActivity();
      const ptyId = ptyIdRef.current;
      const typed = !NOT_TYPED.test(input);
      if (!ptyId) {
        // Under a lost shell's lines, the one that takes its place isn't there yet.
        if (typed && automaticOpenRef.current && printedRef.current) setInputLost(true);
        return;
      }
      // Out of reach, a click would arrive on another screen than the one it was meant for.
      if (!typed && !connectedRef.current) return;
      if (typed && connectedRef.current) setInputLost(false);
      sendRef.current({
        type: "shell_pty_input",
        ptyId,
        data: input,
        ...(typed ? {} : { typed: false }),
        // Full-screen programs need raw key timing. Ordinary shell input uses
        // the transport's bounded micro-batch and renders only the real PTY
        // echo, so delayed output can never erase or corrupt typed text.
        ...(term.buffer.active.type === "alternate" ? { immediate: true } : {}),
      });
    });

    const resizeDisposable = term.onResize(({ cols, rows }) => {
      const ptyId = ptyIdRef.current;
      // Out of reach, the shell gets its size once it is back.
      if (!ptyId || !connectedRef.current) {
        return;
      }
      const nextSize = {
        cols: clampTerminalSize(cols, 80),
        rows: clampTerminalSize(rows, 24),
      };
      const lastSentSize = lastSentSizeRef.current;
      if (lastSentSize?.cols === nextSize.cols && lastSentSize.rows === nextSize.rows) {
        return;
      }
      lastSentSizeRef.current = nextSize;
      sendRef.current({
        type: "shell_pty_resize",
        ptyId,
        cols: nextSize.cols,
        rows: nextSize.rows,
      });
    });

    const observer = new ResizeObserver((entries) => {
      const entry = entries.find((candidate) => candidate.target === host) ?? entries[0];
      scheduleFit(entry?.contentRect);
    });
    observer.observe(host);

    return () => {
      // The runtime retains the PTY across route changes and reloads. Reattach
      // to its acknowledged handle instead of closing or rerunning the shell.
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
      observer.disconnect();
      resizeDisposable.dispose();
      dataDisposable.dispose();
      term.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
      ptyIdRef.current = null;
      lastObservedSizeRef.current = null;
      lastSentSizeRef.current = null;
      openRequestedRef.current = false;
      automaticOpenRef.current = false;
      autoOpenedAtRef.current = null;
      printedRef.current = false;
      setPrinted(false);
      setInputLost(false);
      setShell({ state: "opening" });
    };
  }, [projectId, branchName, workerLabel, sessionId]);

  const workerOpensShells = !workerPending && opensShells(worker);
  useEffect(() => {
    // While a new shell is offered, only the person opens one.
    if (!isConnected || offered) {
      return;
    }

    const term = terminalRef.current;
    if (!term || openRequestedRef.current) {
      return;
    }

    // The person ended this tab's last shell, before a reload or while the
    // page was away: it stays ended until they open another.
    const exit = lastExit();
    if (exit && endedByPerson(exit)) {
      setShell({ state: "ended", text: formatTerminalExit(exit) });
      return;
    }

    // It opens by itself once the worker is there.
    if (!workerOpensShells) {
      return;
    }

    openRequestedRef.current = true;
    fitNow(fitAddonRef.current);
    const initialSize = {
      cols: clampTerminalSize(term.cols, 80),
      rows: clampTerminalSize(term.rows, 24),
    };
    lastSentSizeRef.current = initialSize;
    setShell({ state: "opening", asked: true });
    send({
      type: "shell_pty_open",
      cols: initialSize.cols,
      rows: initialSize.rows,
    });
  }, [branchName, isConnected, lastExit, offered, openGeneration, projectId, send, workerLabel, workerOpensShells]);

  useEffect(() => {
    if (isConnected) sendResize();
  }, [isConnected, sendResize]);

  // What refused the shell is over once the worker opens shells again.
  const refused = shell.state === "refused";
  const refusedRef = useRef(refused);
  refusedRef.current = refused;
  useEffect(() => {
    if (workerOpensShells && refusedRef.current) opening();
  }, [opening, workerOpensShells]);

  // An opened shell has its terminal shown with its first output.
  const running = shell.state === "running";
  const silent = useLasting(running && !printed, FIRST_OUTPUT_MS);
  useEffect(() => {
    if (!silent) return;
    printedRef.current = true;
    setPrinted(true);
  }, [silent]);

  const status = shellStatus({ shell: running && !printed ? { state: "opening" } : shell, link, label: workerLabel, worker, remote, whose: team ? `${team.name}'s` : undefined, inputLost });
  const slow = useLasting(!printed && status?.tone === "working", SLOW_OPENING_MS);
  const outOfReach = running && printed && !isConnected;
  const noticeable = useLasting(outOfReach, RECONNECT_NOTICE_MS);
  const bar = printed && status && (!outOfReach || noticeable || status.tone === "away") ? status : null;

  const act = (action: ShellAction) => {
    if (action === "reconnect") setSettingsOf(workerLabel ?? null);
    else openNewShell();
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <div className="relative min-h-0 flex-1 overflow-hidden" style={{ backgroundColor: TERMINAL_BACKGROUND }}>
        <div className={cn("absolute inset-0 px-3.5 py-2 transition-opacity duration-300", outOfReach && bar && "opacity-60")}>
          {/* The PTY keeps what was typed; focus here does not block an automatic reload. */}
          <div ref={terminalHostRef} className="size-full overflow-hidden" data-reload-safe="" />
        </div>
        <ShellNotice status={printed ? null : status} remote={remote} onAction={act}>
          {slow ? (
            <>
              {status?.slow} <Elapsed from={SLOW_OPENING_MS} />
            </>
          ) : null}
        </ShellNotice>
      </div>
      {bar ? <ShellBar status={bar} remote={remote} onAction={act} /> : null}
      <MachineSettingsDialog label={settingsOf} onOpenChange={(open) => !open && setSettingsOf(null)} />
    </div>
  );
}
