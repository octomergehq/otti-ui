import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { Button } from "@/components/ui/button";
import { followShellRedraws } from "@/lib/shell-redraw";
import { showTerminal, useProductTerminal } from "@/platform-hooks/use-product-terminal";
import { noteReloadActivity } from "@/platform-lib/frontend-release";
import type { TerminalExit, TerminalMessage } from "@/platform-lib/product-terminal";
import { formatTerminalExit, terminalSafeText } from "@ricsam/r5d-api/terminal-exit";
import "@xterm/xterm/css/xterm.css";

interface ShellViewProps {
  projectId: string;
  branchName: string;
  workerLabel?: string;
  /** The chat whose shell this is: the chat's side panel, or the Shell page a chat's link opened (by default the
   * chat whose page shows). The same chat, worker and branch attach the same shell. */
  sessionId?: string;
  /** The machine is a remote: no checkout, a plain shell in its working directory. */
  remote?: boolean;
  /** A remote that signed in without Full access: its shells get none of your credentials. */
  restricted?: boolean;
  /** When the worker last checked in, for a page that knows that it is away; null while it is connected. */
  awaySince?: number | null;
}

/** Streamed output arrives in whole characters. */
const utf8 = new TextDecoder();

/** A shell the page opened by itself that ends sooner than this is not opened
 * again by itself: a shell that cannot stay up must not loop. */
const AUTO_REOPEN_MIN_LIFETIME_MS = 10_000;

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
  return <div className="h-full min-h-0 w-full bg-black" />;
}

function ShellTerminal({ projectId, branchName, workerLabel, sessionId, remote = false, restricted = false, awaySince }: ShellViewProps) {
  const [openingDetails, setOpeningDetails] = useState<string | null>(null);
  const [openingSeconds, setOpeningSeconds] = useState(0);
  // Each increment asks for one more shell once the transport is connected.
  const [openGeneration, setOpenGeneration] = useState(0);
  const [reopenOffered, setReopenOffered] = useState(false);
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
  const openingStatusRef = useRef(false);
  const hasConnectedRef = useRef(false);
  const automaticOpenRef = useRef(false);
  const autoOpenedAtRef = useRef<number | null>(null);
  const sendRef = useRef<ReturnType<typeof useProductTerminal>["send"]>(() => {});

  const writeLine = useCallback((line: string) => {
    terminalRef.current?.writeln(line);
  }, []);

  /** The shell is gone (or was never opened). Its replacement opens by itself
   * when the transport says so or the worker ended the shell, and otherwise
   * on request. */
  const shellEnded = useCallback((reopen: boolean) => {
    ptyIdRef.current = null;
    lastSentSizeRef.current = null;
    openRequestedRef.current = false;
    const autoOpenedAt = autoOpenedAtRef.current;
    autoOpenedAtRef.current = null;
    if (reopen && (autoOpenedAt === null || Date.now() - autoOpenedAt >= AUTO_REOPEN_MIN_LIFETIME_MS)) {
      automaticOpenRef.current = true;
      setReopenOffered(false);
      setOpenGeneration((value) => value + 1);
    } else {
      automaticOpenRef.current = false;
      setReopenOffered(true);
    }
  }, []);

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
      if (message.type === "shell_pty_status") {
        if (!ptyIdRef.current) setOpeningDetails(message.message);
        return;
      }
      if (message.type === "shell_pty_opened") {
        setOpeningDetails(null);
        setReopenOffered(false);
        openRequestedRef.current = true;
        ptyIdRef.current = message.ptyId;
        autoOpenedAtRef.current = automaticOpenRef.current ? Date.now() : null;
        automaticOpenRef.current = false;
        if (openingStatusRef.current) {
          terminalRef.current?.write("\r\x1b[2K");
          openingStatusRef.current = false;
        }
        writeLine(remote
          ? restricted
            ? `\x1b[2mConnected to restricted remote ${message.workerLabel}. It holds no workspace and gets none of your credentials: this shell starts in its working directory.\x1b[0m`
            : `\x1b[2mConnected to remote ${message.workerLabel}. It holds no workspace: this shell starts in its working directory.\x1b[0m`
          : `\x1b[2mConnected to worker ${message.workerLabel}. Shell edits are manual git only.\x1b[0m`);
        sendResize();
        return;
      }

      if (message.type === "shell_pty_output") {
        if (message.ptyId === ptyIdRef.current) {
          terminalRef.current?.write(outputRef.current(typeof message.data === "string" ? message.data : utf8.decode(message.data)));
        }
        return;
      }

      if (message.type === "shell_pty_exit") {
        if (message.ptyId === ptyIdRef.current) {
          writeLine(`\r\n\x1b[2m${formatTerminalExit(message)}\x1b[0m`);
          // A shell the person ended stays ended. So does one whose branch
          // was deleted, or whose copy this worker retired: no checkout is
          // left here to open another shell in. The person decides.
          shellEnded(!endedByPerson(message) && message.reason !== "checkout_deleted" && message.reason !== "checkout_retired");
        }
        return;
      }

      if (message.type === "shell_pty_notice") {
        // Input the shell could not take: said once, and the shell goes on.
        if (!message.ptyId || message.ptyId === ptyIdRef.current) writeLine(`\r\n\x1b[33m${terminalSafeText(message.message)}\x1b[0m`);
        return;
      }

      if (message.type === "shell_pty_error") {
        // A refusal for an earlier shell (an input or resize that crossed its
        // end) says nothing about the one opening now.
        if (!message.ptyId || message.ptyId === ptyIdRef.current) {
          setOpeningDetails(null);
          if (openingStatusRef.current) {
            terminalRef.current?.write("\r\x1b[2K");
            openingStatusRef.current = false;
          }
          writeLine(`\r\n\x1b[31m${terminalSafeText(message.message)}\x1b[0m`);
          shellEnded(message.reopen === true);
        }
      }
    },
    [remote, restricted, sendResize, shellEnded, writeLine],
  );

  const { send, state, isConnected, lastExit, forgetExit } = useProductTerminal({
    projectId,
    branchName,
    workerLabel,
    sessionId,
    awaySince,
    onMessage: handleMessage,
  });
  sendRef.current = send;

  const openNewShell = useCallback(() => {
    // The person asks for it: how the last shell ended no longer holds it back.
    forgetExit();
    automaticOpenRef.current = false;
    setReopenOffered(false);
    setOpenGeneration((value) => value + 1);
    terminalRef.current?.focus();
  }, [forgetExit]);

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
        background: "#0a0a0a",
        foreground: "#e5e5e5",
        cursor: "#e5e5e5",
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
      if (!ptyId) {
        return;
      }
      sendRef.current({
        type: "shell_pty_input",
        ptyId,
        data: input,
        // Full-screen programs need raw key timing. Ordinary shell input uses
        // the transport's bounded micro-batch and renders only the real PTY
        // echo, so delayed output can never erase or corrupt typed text.
        ...(term.buffer.active.type === "alternate" ? { immediate: true } : {}),
      });
    });

    const resizeDisposable = term.onResize(({ cols, rows }) => {
      const ptyId = ptyIdRef.current;
      if (!ptyId) {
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
      openingStatusRef.current = false;
      automaticOpenRef.current = false;
      autoOpenedAtRef.current = null;
      setReopenOffered(false);
    };
  }, [projectId, branchName, workerLabel, sessionId]);

  useEffect(() => {
    // While a new shell is offered, only the person opens one.
    if (state !== "connected" || reopenOffered) {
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
      term.writeln(`\x1b[2m${formatTerminalExit(exit)}\x1b[0m`);
      setReopenOffered(true);
      return;
    }

    openRequestedRef.current = true;
    fitNow(fitAddonRef.current);
    const initialSize = {
      cols: clampTerminalSize(term.cols, 80),
      rows: clampTerminalSize(term.rows, 24),
    };
    lastSentSizeRef.current = initialSize;
    openingStatusRef.current = true;
    setOpeningDetails(
      remote
        ? "Opening a shell on the remote."
        : "Preparing the branch on the worker. New branches may need checkout preparation and file synchronization before the shell opens.",
    );
    term.write("\x1b[2mOpening worker shell...\x1b[0m");
    send({
      type: "shell_pty_open",
      cols: initialSize.cols,
      rows: initialSize.rows,
    });
  }, [branchName, lastExit, openGeneration, projectId, remote, reopenOffered, send, state, workerLabel]);

  useEffect(() => {
    if (isConnected) {
      hasConnectedRef.current = true;
      return;
    }

    if (hasConnectedRef.current) {
      terminalRef.current?.writeln("\r\n\x1b[2mDisconnected. Reconnecting...\x1b[0m");
    }
  }, [isConnected]);

  const opening = openingDetails !== null;
  useEffect(() => {
    setOpeningSeconds(0);
    if (!opening) return;
    const started = Date.now();
    const timer = setInterval(() => setOpeningSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [opening, projectId, branchName, workerLabel]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-black p-2">
      {openingDetails && (
        <div role="status" className="shrink-0 border-b border-white/15 px-2 py-2 text-xs text-white/70">
          {openingDetails}{" "}
          <span className="whitespace-nowrap" aria-hidden="true">
            {openingSeconds}s elapsed
          </span>
        </div>
      )}
      {reopenOffered && !openingDetails && (
        <div className="flex shrink-0 items-center gap-3 border-b border-white/15 px-2 py-2 text-xs text-white/70">
          <span>No shell is running.</span>
          <Button type="button" variant="secondary" size="xs" onClick={openNewShell}>
            Open new shell
          </Button>
        </div>
      )}
      {/* The PTY keeps what was typed; focus here does not block an automatic reload. */}
      <div ref={terminalHostRef} className="min-h-0 flex-1 overflow-hidden" data-reload-safe="" />
    </div>
  );
}
