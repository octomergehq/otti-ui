import { workspaceSessionHeaders } from "./workspace-request-context";
import { readJsonResponse } from "../../shared/http-response";
export type TerminalAction = {
  id: string;
  method: "open" | "input" | "resize" | "close";
  ptyId?: string;
  cols?: number;
  rows?: number;
  data?: string;
};
/** How a shell ended. `reason` is the worker's stop reason; a shell that
 * exited by itself (`exit`, Ctrl-D, a command that ended it) has none. */
export type TerminalExit = { exitCode: number | null; signal?: number | string; reason?: string | null };
/** What a shell out of reach waits for: an answer of the server, which a
 * network gap or a deployment holds back; its worker, which isn't connected;
 * the worker's update, or its switch of releases; or the end of a maintenance
 * pause, which holds new shells back. */
export type TerminalWait = "server" | "worker" | "update" | "maintenance";
/** Whether the shell answers (or none is there to), and while it doesn't what
 * it waits for: null while it only takes its time. `keysWait`: whether what is
 * typed now still reaches the shell once its worker is back. */
export type TerminalLink = { state: "connected" | "connecting"; wait: TerminalWait | null; keysWait: boolean };
export type TerminalMessage =
  | { type: "shell_pty_opened"; ptyId: string; workerLabel: string }
  /** Polled output arrives decoded; streamed output arrives as the PTY's raw
   * bytes, in whole characters. */
  | { type: "shell_pty_output"; ptyId: string; data: string | Uint8Array }
  | ({ type: "shell_pty_exit"; ptyId: string } & TerminalExit)
  /** `reopen`: the previous shell is gone and nothing is open, so the page
   * opens a new shell. Without it the refusal is final until the person asks.
   * `code`: the server's, for a refusal. */
  | { type: "shell_pty_error"; ptyId?: string; code?: string; message: string; reopen?: true }
  /** What was typed while the worker was away will not reach its shell. */
  | { type: "shell_pty_input_lost" }
  /** Something the person should know about input to a shell that goes on:
   * a keystroke it could not take. */
  | { type: "shell_pty_notice"; ptyId?: string; message: string };
/** `exit`: how the tab's last shell ended, kept until another one is opened,
 * so a reload or a return to the page still knows it. */
type StoredTerminal = { ptyId?: string; workerLabel?: string; pending: TerminalAction[]; exit?: TerminalExit };
type Listener = { message: (message: TerminalMessage) => void; connection: (link: TerminalLink) => void };
type Call = (url: string, init?: RequestInit) => Promise<Response>;
/** The live channel: what this transport needs of a WebSocket. */
export type StreamSocket = {
  onopen: ((event?: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event?: unknown) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
};
export type StreamFactory = (url: string) => StreamSocket;
type Stream = { socket: StreamSocket; ptyId: string; attached: boolean; attachTimer?: ReturnType<typeof setTimeout> };
const INPUT_BATCH_DELAY_MS = 40;
const MAX_INPUT_LENGTH = 100_000;
const STREAM_ATTACH_TIMEOUT_MS = 10_000;
const STREAM_RETRY_MAX_MS = 30_000;
/** Refusals that admit nothing and end on their own, with what the shell waits
 * for: a worker switching releases holds new shells back, as do an authority
 * rotation, a worker's start and a maintenance pause of the server. The same
 * action is retried until the worker takes it. */
const RETRYABLE_TERMINAL_REFUSALS = new Map<string, TerminalWait | null>([
  ["personal_worker_updating", "update"],
  ["personal_worker_authority_rotating", "update"],
  ["personal_worker_initializing", null],
  ["maintenance_paused", "maintenance"],
]);
/** The selected worker is briefly not live while it restarts or switches
 * releases: it registers again and reports startup before it is ready. Or it
 * is away for longer. This refusal admits nothing, so a shell that is asked
 * for is retried under the same identity until the worker is back. It says
 * nothing about a shell, so a retained shell id is never given up on it. */
const WORKER_UNAVAILABLE = "selected_worker_unavailable";
/** What a request is refused with while its worker, or its remote, isn't connected. */
const WORKER_GONE = new Set([WORKER_UNAVAILABLE, "personal_resource_disconnected"]);
/** How long keys wait for a worker that is away. Kept for longer, they would
 * run whenever it comes back, perhaps hours later. */
const KEYS_WAIT_MS = 30_000;
/** What keys or a new size are refused with when they crossed the shell's end. The end itself, which a poll reads, says
 * why and decides whether the page opens another shell. */
const SHELL_ENDED = new Set(["run_not_running", "stdin_closed", "run_not_found", "terminal_not_found"]);
/** Answers to an output poll that say the worker is away or between
 * processes, never that a shell is gone: it is not live yet, still starting,
 * switching releases or rotating its authority. A page reloaded during a
 * worker switch probes its saved shell through all of them and
 * reattaches once the worker answers. */
const WORKER_AWAY_POLL_REFUSALS = new Set([
  WORKER_UNAVAILABLE,
  "personal_resource_disconnected",
  "personal_worker_initializing",
  "personal_worker_updating",
  "personal_worker_authority_rotating",
]);
/** What fails is asked again after 1.5 s at first, and less and less often once that went on for a while: a page can stay
 * open for hours on a shell whose worker is away. */
const RETRY_MS = 1500;
/** An answer comes at once while the worker is there. One that went away without a word shows as such after this, long
 * before the request gives up on it. */
const SLOW_POLL_MS = 2000;
const RETRY_MAX_MS = 15_000;
const TRIES_PER_DELAY = 20;
/** Polls a retained but unconfirmed PTY id gets before the transport stops
 * trusting it. The worker normally answers run_not_found at once; this bound
 * is for a worker that answers anything else, so a page never polls a dead
 * id forever (one lost open once drew more than 80 refused polls). */
const UNCONFIRMED_PTY_POLL_LIMIT = 10;
/** Input with NUL (Ctrl-Space, Ctrl-@) that the worker cannot deliver yet:
 * refused before anything of it was sent, while the shell goes on.
 * A refusal over the durable transport says why itself; one over the live
 * channel is a bare code. */
const NUL_INPUT_UNSUPPORTED = "nul_input_unsupported";
const NUL_INPUT_UNSUPPORTED_NOTICE =
  "Ctrl-Space or Ctrl-@ (NUL) was not sent: this worker cannot deliver it to a terminal yet. The shell is unaffected, and other keys still reach it. The worker can once it is updated, then restarted while none of its commands run.";

/** A request that is tried again, with what the shell waits for meanwhile. */
class TerminalRetry extends Error {
  constructor(readonly wait: TerminalWait | null) {
    super("Terminal request to be retried");
  }
}
/** What a failure without a refusal of its own says: the server names what it
 * could not do with a code, such as a worker that isn't connected or didn't
 * answer in time, and anything else is a server that isn't there (a proxy's
 * answer, no network). */
const waitForCode = (code = ""): TerminalWait | null => (WORKER_GONE.has(code) ? "worker" : /^[a-z]+(_[a-z]+)+$/.test(code) ? null : "server");
/** The answer that didn't come in time says nothing: a branch's first shell
 * waits for its files, a busy worker answers late. */
const waitAfter = (error: unknown): TerminalWait | null =>
  error instanceof TerminalRetry ? error.wait : (error as { name?: unknown } | null)?.name === "AbortError" ? null : "server";
const PREVIOUS_SHELL_GONE = "The previous shell has ended.";
/** The words for a refusal the server sent without any. */
const refusalText = (code: string | undefined) => (code ? `The server refused it (${code}).` : "The server refused it.");

/** Browsers open the live channel next to the page; nothing else (tests, SSR) has a page. */
function defaultStreamFactory(): StreamFactory | undefined {
  if (typeof WebSocket === "undefined" || typeof location === "undefined") return undefined;
  return (url) => {
    const target = new URL(url, location.origin);
    target.protocol = target.protocol === "http:" ? "ws:" : "wss:";
    return new WebSocket(target.toString()) as unknown as StreamSocket;
  };
}
function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function callWithTimeout(call: Call, url: string, init: RequestInit, timeoutMs = 20_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await call(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function withTerminalQuery(url: string, values: Record<string, string | number>): string {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${Object.entries(values)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&")}`;
}

function canBatchInput(data: string): boolean {
  if (!data) return false;
  for (const char of data) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

/** Two transports share one durable PTY and one byte cursor.
 *
 * The durable transport persists every write before sending it and keeps its
 * action identity until acknowledged; it polls output through the relay. It is
 * how a shell is opened and closed, and how it survives while the live channel
 * is absent.
 *
 * The live channel is a socket to the same PTY at the same cursor: keystrokes
 * go straight to it, bytes come straight back, and nothing is retained or
 * retried — the person at the keyboard is the retry, exactly as over ssh. When
 * the channel drops, polling resumes from the last streamed offset and the
 * channel is retried with backoff. */
export class ProductTerminal {
  private saved: StoredTerminal;
  private stream?: Stream;
  private streamFailures = 0;
  private streamRetryTimer?: ReturnType<typeof setTimeout>;
  private listeners = new Set<Listener>();
  private pumping = false;
  private polling = false;
  private confirmedPty = false;
  private unconfirmedPolls = 0;
  /** The requests that failed since the worker last answered. */
  private failures = 0;
  /** When requests began to fail since the worker last answered. */
  private failingSince?: number;
  /** What the listeners were told last, but for whether keys wait. */
  private link: Pick<TerminalLink, "state" | "wait"> = { state: "connecting", wait: null };
  /** Whether what is typed still reaches the shell once its worker is back, as the listeners were told last. */
  private keysWait = true;
  /** Whether keys among the queued actions waited while the shell didn't answer. */
  private keysHeld = false;
  /** When something typed last went over the live channel, until the shell prints anything. A worker that was gone by
   * then never got it. */
  private unansweredAt?: number;
  /** Whether keys were lost while no view showed the shell: the next one says so. */
  private lostUnseen = false;
  private keysTimer?: ReturnType<typeof setTimeout>;
  /** When the worker last checked in, while the page knows that it is away. */
  private awaySince: number | null = null;
  private cursor = 0;
  private pollEpoch = 0;
  private activeActionId?: string;
  /** The open under way that `show` put another shell in place of. */
  private givenUp?: TerminalAction;
  private inputTimer?: ReturnType<typeof setTimeout>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private pollTimer?: ReturnType<typeof setTimeout>;
  private readonly key: string;
  constructor(
    readonly url: string,
    private readonly call: Call = fetch,
    private readonly storage: Pick<Storage, "getItem" | "setItem"> | undefined = typeof sessionStorage === "undefined" ? undefined : sessionStorage,
    readonly sessionId?: string,
    private readonly streamFactory: StreamFactory | undefined = defaultStreamFactory(),
    private readonly now: () => number = Date.now,
  ) {
    this.key = `r5d:terminal:${url}${sessionId ? `:session:${sessionId}` : ""}`;
    try {
      const value = JSON.parse(this.storage?.getItem(this.key) ?? "null");
      this.saved = value && Array.isArray(value.pending) ? value : { pending: [] };
    } catch { this.saved = { pending: [] }; }
    this.keysHeld = this.holdsKeys();
  }
  private persist() {
    // A write that cannot be persisted is not safe to submit: a reload could duplicate it.
    this.storage?.setItem(this.key, JSON.stringify(this.saved));
  }
  private emit(message: TerminalMessage) { for (const listener of this.listeners) listener.message(message); }
  /** The worker answered: the next absence counts from its own start. */
  private workerAnswered() {
    this.unansweredAt = undefined;
    this.failingSince = undefined;
    this.failures = 0;
  }
  /** How much longer keys wait for a worker that is away. */
  private keysWaitMs() {
    return this.failingSince === undefined ? Infinity : this.failingSince + KEYS_WAIT_MS - this.now();
  }
  /** The page heard that the worker is away, and checked in last at `since`, or that it is back (null). A computer that
   * sleeps or lost its network closes nothing: its live channel would go on taking keys that never reach the shell. */
  workerAway(since: number | null) {
    if (this.awaySince === since) return;
    this.awaySince = since;
    if (since !== null) {
      this.failingSince = Math.min(this.failingSince ?? since, since);
      this.stopStream();
      if (!this.pumping) this.giveUpLate();
      if (this.unansweredAt !== undefined && this.unansweredAt >= since) this.sayKeysLost();
      this.unansweredAt = undefined;
    } else {
      // Nothing was asked of it: the next absence counts from its own start.
      if (!this.saved.ptyId) this.workerAnswered();
      if (this.listeners.size) {
        void this.flush();
        this.startStream();
      }
    }
    this.startPolling();
    this.report();
  }
  private retryDelay() {
    this.failingSince ??= this.now();
    return Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** Math.floor(this.failures++ / TRIES_PER_DELAY));
  }
  private connection(state: "connected" | "connecting", wait: TerminalWait | null = null) {
    this.link = { state, wait };
    if (state === "connecting") this.keysHeld ||= this.holdsKeys();
    this.report();
  }
  /** Tells the listeners how the shell can be reached, and again once keys don't wait for its worker any longer. */
  private report() {
    clearTimeout(this.keysTimer);
    const left = this.keysWaitMs();
    // Those typed in time wait until the server refuses them: it may still deliver what it was sent.
    this.keysWait = left > 0 || (this.keysWait && this.holdsKeys());
    for (const listener of this.listeners) listener.connection({ ...this.link, keysWait: this.keysWait });
    if (left > 0 && left < Infinity && this.listeners.size) this.keysTimer = setTimeout(() => this.report(), left);
  }
  private holdsKeys() { return this.saved.pending.some((action) => action.method === "input"); }
  /** Gives up the queued actions that `lost` names, and says so of keys among them, if they `waited` for the worker. */
  private giveUp(lost: (action: TerminalAction) => boolean, waited: boolean) {
    const said = waited && this.saved.pending.some((action) => action.method === "input" && lost(action));
    this.saved.pending = this.saved.pending.filter((action) => !lost(action));
    this.keysHeld &&= this.holdsKeys();
    this.persist();
    this.activeActionId = undefined;
    this.report();
    if (said) this.sayKeysLost();
  }
  private sayKeysLost() {
    if (this.listeners.size) this.emit({ type: "shell_pty_input_lost" });
    else this.lostUnseen = true;
  }
  /** Gives up the keys among the queued actions once their worker is away for longer than they wait, and says whether it
   * did: only while no request under way may still deliver them. The size still counts when the worker is back, and so
   * does a shell that is asked for. One to be closed is hung up without a word, as nobody is attached to it. */
  private giveUpLate(): boolean {
    const late = ({ method }: TerminalAction) => method === "input" || method === "close";
    if (this.keysWaitMs() > 0 || !this.saved.pending.some(late)) return false;
    this.giveUp(late, true);
    return true;
  }
  private scheduleInputFlush() {
    // Bound latency from the first queued byte. Resetting this timer for every
    // keystroke turns batching into an idle debounce, so continuous typing can
    // remain local indefinitely and outrun terminal echo reconciliation.
    if (this.inputTimer) return;
    this.inputTimer = setTimeout(() => {
      this.inputTimer = undefined;
      void this.flush();
    }, INPUT_BATCH_DELAY_MS);
  }
  attach(listener: Listener) {
    if (this.listeners.size === 0) {
      this.cursor = 0;
      this.pollEpoch++;
      this.confirmedPty = !this.saved.ptyId;
      this.link = { state: this.confirmedPty ? "connected" : "connecting", wait: null };
    }
    this.listeners.add(listener);
    this.report();
    if (this.lostUnseen) {
      this.lostUnseen = false;
      listener.message({ type: "shell_pty_input_lost" });
    }
    if (this.saved.ptyId && this.confirmedPty)
      listener.message({ type: "shell_pty_opened", ptyId: this.saved.ptyId, workerLabel: this.saved.workerLabel ?? "Workspace" });
    if (this.confirmedPty) void this.flush();
    this.startPolling();
    this.startStream();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) { this.pollEpoch++; clearTimeout(this.pollTimer); clearTimeout(this.keysTimer); this.stopStream(); }
    };
  }
  /** Whether keystrokes currently bypass the durable queue. */
  get streaming() { return this.stream?.attached === true; }
  /** How this tab's last shell ended, while no shell runs and none is being
   * opened. */
  get lastExit(): TerminalExit | undefined {
    if (this.saved.ptyId || this.saved.pending.some(action => action.method === "open")) return undefined;
    const exit = this.saved.exit;
    return exit && typeof exit === "object" ? exit : undefined;
  }
  /** Shows the shell `ptyId` in place of this tab's: one of the chat's that a person chose among its commands, which
   * another tab, another device or the CLI may have opened. The one shown before goes on without this tab. */
  show(ptyId: string, workerLabel?: string) {
    if (this.saved.ptyId === ptyId) return;
    this.stopStream();
    this.pollEpoch++;
    clearTimeout(this.pollTimer);
    // A shell this tab was opening would take the chosen one's place.
    const [first] = this.saved.pending;
    if (first?.method === "open" && first.id === this.activeActionId) this.givenUp = first;
    this.saved.pending = this.saved.pending.filter(action => action.method !== "open");
    this.saved.ptyId = ptyId;
    this.saved.workerLabel = workerLabel;
    delete this.saved.exit;
    this.confirmedPty = false;
    this.unconfirmedPolls = 0;
    this.cursor = 0;
    try { this.persist(); } catch { /* Shown all the same; a reload forgets the choice. */ }
    if (!this.listeners.size) return;
    this.connection("connecting");
    this.startPolling();
  }
  /** The person opens another shell: the last one's end no longer decides. */
  forgetExit() {
    if (!this.saved.exit) return;
    delete this.saved.exit;
    try { this.persist(); } catch { /* The open that follows reports a storage failure. */ }
  }
  /** `typed: false`: input that the terminal sends by itself, such as where the mouse is. */
  send(message: { type: string; ptyId?: string; cols?: number; rows?: number; data?: string; immediate?: boolean; typed?: false }) {
    const method = message.type.replace("shell_pty_", "") as TerminalAction["method"];
    if (!["open", "input", "resize", "close"].includes(method)) return;
    if (method === "open") {
      if (this.saved.ptyId) {
        if (this.confirmedPty)
          this.emit({ type: "shell_pty_opened", ptyId: this.saved.ptyId, workerLabel: this.saved.workerLabel ?? "Workspace" });
        this.startPolling();
        return;
      }
      if (this.saved.pending.some(action => action.method === "open")) { void this.flush(); return; }
    }
    if ((method === "input" || method === "resize") && this.stream?.attached && this.stream.ptyId === message.ptyId && !this.saved.pending.length) {
      // Live: no persistence, no batching, no receipt. Anything queued durably
      // before the channel attached still drains first, in order.
      if (method === "input" && message.typed !== false) this.unansweredAt = this.now();
      this.stream.socket.send(JSON.stringify(method === "input" ? { type: "input", data: message.data ?? "" } : { type: "resize", cols: message.cols, rows: message.rows }));
      return;
    }
    if (method === "close") this.stopStream();
    // A new shell: how the previous one ended no longer applies.
    if (method === "open") delete this.saved.exit;
    if (method === "input") {
      if (this.link.state === "connecting") this.keysHeld = true;
      const tail = this.saved.pending.at(-1);
      const data = message.data ?? "";
      // Input with NUL is an action of its own: a worker that cannot
      // deliver NUL refuses the whole action, and the keys around it must
      // still arrive.
      const withNul = data.includes("\0") || !!tail?.data?.includes("\0");
      if (tail?.method === "input" && tail.ptyId === message.ptyId && tail.id !== this.activeActionId && !withNul) {
        const combined = `${tail.data ?? ""}${data}`;
        if (combined.length <= MAX_INPUT_LENGTH) {
          const previous = tail.data;
          tail.data = combined;
          try { this.persist(); } catch {
            tail.data = previous;
            this.emit({ type: "shell_pty_error", ptyId: message.ptyId, message: "Could not retain this terminal action for safe retry. Check browser storage and reopen the terminal." });
            return;
          }
          if (!message.immediate && canBatchInput(data)) this.scheduleInputFlush();
          else void this.flush();
          return;
        }
      }
    }
    const action: TerminalAction = {
      id: crypto.randomUUID(), method,
      ...(message.ptyId ? { ptyId: message.ptyId } : {}),
      ...(message.cols !== undefined ? { cols: message.cols } : {}),
      ...(message.rows !== undefined ? { rows: message.rows } : {}),
      ...(message.data !== undefined ? { data: message.data } : {}),
    };
    this.saved.pending.push(action);
    try { this.persist(); } catch {
      this.saved.pending.pop();
      this.emit({ type: "shell_pty_error", message: "Could not retain this terminal action for safe retry. Check browser storage and reopen the terminal." });
      return;
    }
    if (method === "input" && !message.immediate && canBatchInput(message.data ?? "")) this.scheduleInputFlush();
    else void this.flush();
  }
  async flush() {
    if (this.pumping) return;
    if (this.saved.ptyId && !this.confirmedPty) {
      this.startPolling();
      return;
    }
    clearTimeout(this.inputTimer);
    this.inputTimer = undefined;
    clearTimeout(this.retryTimer);
    this.pumping = true;
    try {
      while (this.saved.pending.length) {
        const action = this.saved.pending[0]!;
        this.activeActionId = action.id;
        const response = await callWithTimeout(this.call, this.url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", ...workspaceSessionHeaders(this.sessionId ?? "") }, body: JSON.stringify(action) });
        const result = await readJsonResponse<{ id?: string; ptyId?: string; workerLabel?: string; error?: string; message?: string; rejectedBeforeAdmission?: boolean }>(response, "Terminal temporarily unavailable");
        if (this.givenUp === action) {
          // Nobody sees the shell it opened: it ends.
          this.givenUp = undefined;
          if (response.ok && result.ptyId) {
            this.saved.pending.unshift({ id: crypto.randomUUID(), method: "close", ptyId: result.ptyId });
            this.persist();
          }
          continue;
        }
        if (!response.ok) {
          const keysOrSize = action.method === "input" || action.method === "resize";
          if (keysOrSize && SHELL_ENDED.has(result.error ?? "")) {
            this.giveUp((queued) => queued.ptyId === action.ptyId && queued.method !== "close", this.keysHeld);
            continue;
          }
          if (WORKER_GONE.has(result.error ?? "")) {
            this.failingSince ??= this.now();
            if (!this.giveUpLate()) throw new TerminalRetry("worker");
            continue;
          }
          const waitsFor = RETRYABLE_TERMINAL_REFUSALS.get(result.error ?? "");
          if (result.rejectedBeforeAdmission === true && waitsFor !== undefined) throw new TerminalRetry(waitsFor);
          if (result.rejectedBeforeAdmission === true) {
            this.saved.pending.shift();
            this.persist();
            // Input the worker could not take leaves its shell running;
            // any other refusal ends what the page shows of it.
            if (action.method === "input" && result.error === NUL_INPUT_UNSUPPORTED)
              this.emit({ type: "shell_pty_notice", ptyId: action.ptyId, message: result.message ?? NUL_INPUT_UNSUPPORTED_NOTICE });
            // The worker's own reason when it gave one, such as its terminal limit.
            else this.emit({ type: "shell_pty_error", ptyId: action.ptyId, code: result.error, message: result.message ?? refusalText(result.error) });
            this.activeActionId = undefined;
            continue;
          }
          if (action.method === "open" && result.error === "action_unknown") {
            // The relay cannot safely repeat an open whose acknowledgement was
            // lost. Probe the run that the original action would have created:
            // a successful poll reattaches it, while run_not_found below proves
            // that a replacement can be opened without creating a second PTY.
            this.saved.ptyId = action.id;
            delete this.saved.workerLabel;
            this.confirmedPty = false;
            this.unconfirmedPolls = 0;
            this.cursor = 0;
            this.saved.pending.shift();
            this.persist();
            this.activeActionId = undefined;
            this.connection("connecting");
            this.startPolling();
            return;
          }
          if (action.method === "resize" && result.error === "action_unknown") {
            // Geometry is replaceable state, not user input. Never replay an
            // ambiguous resize, but do not let an obsolete layout update block
            // a retained or replacement PTY either.
            this.saved.pending.shift();
            this.persist();
            this.activeActionId = undefined;
            continue;
          }
          throw new TerminalRetry(waitForCode(result.error));
        }
        this.workerAnswered();
        if (result.id !== action.id) throw new Error("Terminal receipt does not match the pending action");
        if (action.method === "open") {
          if (typeof result.ptyId !== "string" || !result.ptyId) throw new Error("Invalid terminal receipt");
          this.saved.ptyId = result.ptyId;
          this.saved.workerLabel = result.workerLabel ?? "Workspace";
          this.confirmedPty = true;
          this.unconfirmedPolls = 0;
          // Poll offsets belong to one PTY's output stream. A replacement PTY
          // must start at zero even when it is opened by the same cached client.
          this.cursor = 0;
        } else if (action.method === "close" && this.saved.ptyId === action.ptyId) {
          delete this.saved.ptyId;
          this.confirmedPty = false;
        }
        this.saved.pending.shift();
        if (action.method === "input") this.keysHeld = false;
        this.persist();
        this.activeActionId = undefined;
        this.connection("connected");
        if (action.method === "open") this.emit({ type: "shell_pty_opened", ptyId: this.saved.ptyId!, workerLabel: this.saved.workerLabel! });
        // A channel still attached to an earlier shell would hold back this one's.
        if (this.stream && this.stream.ptyId !== this.saved.ptyId) this.stopStream();
        this.startPolling();
        this.startStream();
      }
    } catch (error) {
      const delay = this.retryDelay();
      if (this.givenUp) this.givenUp = undefined;
      else this.connection("connecting", waitAfter(error));
      // A shell nobody looks at any more is asked for again once somebody does, and told its size.
      if (this.listeners.size || this.saved.pending.some(({ method }) => method === "input" || method === "close"))
        this.retryTimer = setTimeout(() => void this.flush(), delay);
    } finally { this.activeActionId = undefined; this.pumping = false; }
  }
  private startPolling() {
    if (this.polling || !this.listeners.size || !this.saved.ptyId || this.stream) return;
    clearTimeout(this.pollTimer);
    void this.poll(this.pollEpoch);
  }
  private streamUrl(ptyId: string) {
    const [path, query] = this.url.split("?", 2);
    const params = new URLSearchParams(query ?? "");
    params.set("ptyId", ptyId);
    params.set("after", String(this.cursor));
    if (this.sessionId) params.set("sessionId", this.sessionId);
    return `${path}/stream?${params.toString()}`;
  }
  private startStream() {
    if (!this.streamFactory || this.stream || this.awaySince !== null || !this.listeners.size || !this.saved.ptyId || !this.confirmedPty) return;
    clearTimeout(this.streamRetryTimer);
    this.streamRetryTimer = undefined;
    const ptyId = this.saved.ptyId;
    let socket: StreamSocket;
    try { socket = this.streamFactory(this.streamUrl(ptyId)); } catch { this.retryStream(); return; }
    const stream: Stream = { socket, ptyId, attached: false };
    this.stream = stream;
    // From here the cursor belongs to the channel: a poll still in flight must
    // not advance it, or the attach at this cursor would replay its bytes.
    this.pollEpoch++;
    clearTimeout(this.pollTimer);
    stream.attachTimer = setTimeout(() => { if (this.stream === stream && !stream.attached) this.dropStream(stream); }, STREAM_ATTACH_TIMEOUT_MS);
    socket.onopen = null;
    socket.onerror = () => {};
    socket.onclose = () => { if (this.stream === stream) this.dropStream(stream); };
    socket.onmessage = (event) => {
      if (this.stream !== stream) return;
      // The shell this channel attached to ended or was replaced meanwhile:
      // its frames must not move the current shell's cursor (a page
      // returning to a shell that was hung up opens its replacement at once).
      if (this.saved.ptyId !== ptyId) {
        this.stopStream();
        this.startPolling();
        this.startStream();
        return;
      }
      let frame: { type?: string; offset?: number; base64?: string; exitCode?: number; signal?: string | null; reason?: string | null; code?: string } | null;
      try { frame = JSON.parse(String(event.data)); } catch { this.dropStream(stream); return; }
      if (frame?.type === "attached" && typeof frame.offset === "number" && Number.isSafeInteger(frame.offset)) {
        stream.attached = true;
        clearTimeout(stream.attachTimer);
        this.streamFailures = 0;
        this.workerAnswered();
        this.cursor = frame.offset;
        this.connection("connected");
        return;
      }
      if (frame?.type === "output" && typeof frame.offset === "number" && Number.isSafeInteger(frame.offset) && typeof frame.base64 === "string") {
        this.unansweredAt = undefined;
        this.cursor = frame.offset;
        this.emit({ type: "shell_pty_output", ptyId, data: decodeBase64(frame.base64) });
        return;
      }
      if (frame?.type === "exit") {
        const exit: TerminalExit = { exitCode: typeof frame.exitCode === "number" ? frame.exitCode : null, signal: frame.signal ?? undefined, reason: frame.reason };
        if (this.saved.ptyId === ptyId) { delete this.saved.ptyId; this.saved.exit = exit; this.confirmedPty = false; this.persist(); }
        this.stopStream();
        this.emit({ type: "shell_pty_exit", ptyId, ...exit });
        return;
      }
      if (frame?.type === "ping") { socket.send(JSON.stringify({ type: "pong" })); return; }
      // A keystroke with NUL the worker could not take: nothing of it
      // was sent, and the channel and its shell go on.
      if (frame?.type === "error" && frame.code === NUL_INPUT_UNSUPPORTED) {
        this.emit({ type: "shell_pty_notice", ptyId, message: NUL_INPUT_UNSUPPORTED_NOTICE });
        return;
      }
      if (frame?.type === "error" && (frame.code === "run_not_found" || frame.code === "terminal_not_found")) {
        this.stopStream();
        if (this.saved.ptyId === ptyId) {
          delete this.saved.ptyId;
          delete this.saved.workerLabel;
          this.confirmedPty = false;
          this.cursor = 0;
          this.persist();
          this.emit({ type: "shell_pty_error", message: PREVIOUS_SHELL_GONE, reopen: true });
          this.connection("connected");
        }
        return;
      }
      // Anything else (unavailable here, a refused or failed input, an unknown
      // frame) hands the shell back to the durable transport at this cursor.
      if (frame?.type === "pong") return;
      this.dropStream(stream);
    };
  }
  private dropStream(stream: Stream) {
    if (this.stream !== stream) return;
    clearTimeout(stream.attachTimer);
    stream.socket.onmessage = null;
    stream.socket.onclose = null;
    try { stream.socket.close(); } catch { /* already closed */ }
    this.stream = undefined;
    this.streamFailures++;
    if (!this.listeners.size || !this.saved.ptyId) return;
    this.startPolling();
    this.retryStream();
  }
  private retryStream() {
    if (this.streamRetryTimer || !this.streamFactory) return;
    const delay = Math.min(STREAM_RETRY_MAX_MS, 2000 * 2 ** Math.max(0, this.streamFailures - 1));
    this.streamRetryTimer = setTimeout(() => { this.streamRetryTimer = undefined; this.startStream(); }, delay);
  }
  private stopStream() {
    clearTimeout(this.streamRetryTimer);
    this.streamRetryTimer = undefined;
    const stream = this.stream;
    if (!stream) return;
    clearTimeout(stream.attachTimer);
    stream.socket.onmessage = null;
    stream.socket.onclose = null;
    this.stream = undefined;
    try { stream.socket.close(); } catch { /* already closed */ }
  }
  private async poll(epoch: number) {
    const ptyId = this.saved.ptyId;
    if (!ptyId || !this.listeners.size || epoch !== this.pollEpoch || this.polling) return;
    this.polling = true;
    let delay = 200;
    const slow = setTimeout(() => { if (epoch === this.pollEpoch) this.connection("connecting", this.link.wait); }, SLOW_POLL_MS);
    try {
      const response = await callWithTimeout(this.call, withTerminalQuery(this.url, { ptyId, after: this.cursor }), { credentials: "same-origin", headers: workspaceSessionHeaders(this.sessionId ?? "") });
      const result = await readJsonResponse<{ events?: Array<{ type: string; data?: string; exitCode?: number | null; signal?: number | string | null; reason?: string | null }>; nextCursor?: number; error?: string }>(response, "Could not read terminal output");
      // Asked before the channel took over, or about a shell this tab no longer shows (`show`).
      if (epoch !== this.pollEpoch) return;
      if (!response.ok) {
        const gone = result.error === "run_not_found" || result.error === "terminal_not_found";
        const rejectedBeforeAdmission = (result as { rejectedBeforeAdmission?: unknown }).rejectedBeforeAdmission === true;
        if (WORKER_AWAY_POLL_REFUSALS.has(result.error ?? "")) {
          // The worker is away, not the shell: a shell carried across a worker
          // restart or release switch reattaches once the worker is back.
          throw new TerminalRetry(RETRYABLE_TERMINAL_REFUSALS.get(result.error ?? "") ?? waitForCode(result.error));
        }
        // An unconfirmed id is a probe, not a shell: a definite refusal, or a
        // bounded run of any other failure, proves that nothing is attached.
        const abandoned = !this.confirmedPty && (rejectedBeforeAdmission || ++this.unconfirmedPolls >= UNCONFIRMED_PTY_POLL_LIMIT);
        if (gone || abandoned) {
          if (gone) this.workerAnswered();
          delete this.saved.ptyId;
          delete this.saved.workerLabel;
          this.confirmedPty = false;
          this.unconfirmedPolls = 0;
          this.cursor = 0;
          this.persist();
          this.emit({
            type: "shell_pty_error",
            message: gone ? PREVIOUS_SHELL_GONE : `The previous shell can't be reached (${result.error ?? `HTTP ${response.status}`}).`,
            reopen: true,
          });
          this.connection("connected");
          return;
        }
        throw new TerminalRetry(waitForCode(result.error));
      }
      this.unconfirmedPolls = 0;
      this.workerAnswered();
      if (!Array.isArray(result.events) || typeof result.nextCursor !== "number" || !Number.isSafeInteger(result.nextCursor) || result.nextCursor < this.cursor) throw new Error("Invalid terminal cursor");
      const confirming = !this.confirmedPty && !!this.saved.ptyId;
      if (confirming) {
        this.confirmedPty = true;
        this.emit({ type: "shell_pty_opened", ptyId, workerLabel: this.saved.workerLabel ?? "Workspace" });
      }
      let exited = false;
      for (const event of result.events) {
        if (event.type === "output") this.emit({ type: "shell_pty_output", ptyId, data: event.data ?? "" });
        else if (event.type === "exit") {
          // Forget the shell before announcing its exit: a listener may open
          // its replacement straight away.
          const exit: TerminalExit = { exitCode: event.exitCode ?? null, signal: event.signal ?? undefined, reason: event.reason };
          delete this.saved.ptyId;
          this.saved.exit = exit;
          this.confirmedPty = false;
          if (this.stream?.ptyId === ptyId) this.stopStream();
          this.persist();
          exited = true;
          this.emit({ type: "shell_pty_exit", ptyId, ...exit });
        }
      }
      this.cursor = result.nextCursor;
      this.connection("connected");
      // A reattached shell's live channel continues where this answer ended:
      // opened at the old cursor, it repeated every byte the poll had just
      // shown. A shell whose end this answer reported needs no channel.
      if (confirming && !exited) this.startStream();
      void this.flush();
    } catch (error) {
      delay = this.retryDelay();
      // Keys typed before a reload wait for their shell to be found again, and no request holds them.
      if (!this.pumping && error instanceof TerminalRetry && error.wait === "worker") this.giveUpLate();
      if (epoch === this.pollEpoch) this.connection("connecting", waitAfter(error));
    } finally {
      clearTimeout(slow);
      this.polling = false;
      if (this.listeners.size && this.saved.ptyId && !this.stream) this.pollTimer = setTimeout(() => this.startPolling(), delay);
    }
  }
  dispose() { this.listeners.clear(); this.pollEpoch++; clearTimeout(this.inputTimer); clearTimeout(this.retryTimer); clearTimeout(this.pollTimer); clearTimeout(this.keysTimer); this.stopStream(); }
}
