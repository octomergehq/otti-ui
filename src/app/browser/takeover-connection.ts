/**
 * The viewer's side of a remote takeover: one
 * WebSocket to /api/user/browser/tabs/<tabId>/takeover/stream. It sends the
 * viewer's settings first, which starts the stream, then input; it receives
 * the tab's state and its pictures, decodes the newest and acknowledges each,
 * so the browser sends the next one only when this page has shown one.
 *
 * A socket that drops for a reason that passes (the browser or the server
 * reconnecting, a network change) is opened again with backoff; an end the
 * person or the browser decided (Done, the tab closed, another window took
 * the tab over) is final until the page asks again.
 */
import {
  TAKEOVER_HEARTBEAT_MS,
  decodeTakeoverFrame,
  type ServerToViewerTakeoverFrame,
  type TakeoverConfiguration,
  type TakeoverInput,
  type TakeoverTabState,
  type ViewerToServerTakeoverFrame,
} from "@ricsam/r5d-api/browser-takeover-protocol";

export type TakeoverStatus =
  | { phase: "connecting"; attempt: number; message: string | null }
  | { phase: "starting" }
  | { phase: "live" }
  | { phase: "ended"; code: string; message: string };

export type TakeoverPicture = { bitmap: ImageBitmap; width: number; height: number };

export type TakeoverListener = {
  status(status: TakeoverStatus): void;
  attached(info: { browser: { id: string; label: string; platform?: string | null; front?: boolean }; title: string | null; url: string | null }): void;
  state(state: TakeoverTabState): void;
  picture(picture: TakeoverPicture): void;
};

/** Reconnect delays; the last one repeats until the retry budget is spent. */
const RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000, 10_000];
/** A takeover that cannot reconnect this long ends. */
const RETRY_BUDGET_MS = 3 * 60_000;

export class TakeoverConnection {
  private socket?: WebSocket;
  private configuration: TakeoverConfiguration;
  private paused = false;
  private ended = false;
  private attempt = 0;
  private failingSince?: number;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private watchdog?: ReturnType<typeof setTimeout>;
  /** The server told why it ends this socket; null when the socket just dropped. */
  private endFrame: { code: string; message: string; retry: boolean } | null = null;
  private decoding = false;
  private waiting: { image: Uint8Array; width: number; height: number; frame: number } | null = null;
  private started = false;

  constructor(
    private readonly tabId: string,
    configuration: TakeoverConfiguration,
    private readonly listener: TakeoverListener,
  ) {
    this.configuration = configuration;
  }

  connect(): void {
    if (this.ended) return;
    clearTimeout(this.retryTimer);
    const url = new URL(`/api/user/browser/tabs/${encodeURIComponent(this.tabId)}/takeover/stream`, location.origin);
    url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
    let socket: WebSocket;
    try {
      socket = new WebSocket(url.toString());
    } catch {
      return this.retry(null);
    }
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    this.endFrame = null;
    this.started = false;
    this.listener.status({ phase: "connecting", attempt: this.attempt, message: null });
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.send({ type: "configure", configuration: this.configuration });
      if (this.paused) this.send({ type: "pause" });
      clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => this.send({ type: "ping" }), TAKEOVER_HEARTBEAT_MS);
      this.armWatchdog(socket);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.armWatchdog(socket);
      if (typeof event.data === "string") this.handle(event.data);
      else if (event.data instanceof ArrayBuffer) this.picture(new Uint8Array(event.data));
    };
    socket.onerror = () => {};
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      clearInterval(this.heartbeat);
      clearTimeout(this.watchdog);
      if (this.ended) return;
      const end = this.endFrame;
      if (end && !end.retry) return this.finish(end.code, end.message);
      this.retry(end?.message ?? null);
    };
  }

  private armWatchdog(socket: WebSocket) {
    clearTimeout(this.watchdog);
    // A socket the network lost without a close: try again.
    this.watchdog = setTimeout(() => {
      if (this.socket === socket) socket.close();
    }, TAKEOVER_HEARTBEAT_MS * 3);
  }

  private retry(message: string | null) {
    if (this.ended) return;
    // A page nobody looks at (a phone's other app in front) connects again once it is shown.
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      this.listener.status({ phase: "connecting", attempt: this.attempt, message });
      const shown = () => {
        if (document.visibilityState === "hidden") return;
        document.removeEventListener("visibilitychange", shown);
        this.failingSince = undefined;
        if (!this.ended) this.connect();
      };
      document.addEventListener("visibilitychange", shown);
      return;
    }
    this.failingSince ??= Date.now();
    if (Date.now() - this.failingSince > RETRY_BUDGET_MS)
      return this.finish("unavailable", message ?? "Couldn't reach your browser for a few minutes. Check that otti-browser is running, then take over again.");
    const delay = RETRY_DELAYS_MS[Math.min(this.attempt, RETRY_DELAYS_MS.length - 1)]!;
    this.attempt++;
    this.listener.status({ phase: "connecting", attempt: this.attempt, message });
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  private finish(code: string, message: string) {
    if (this.ended) return;
    this.ended = true;
    clearTimeout(this.retryTimer);
    this.listener.status({ phase: "ended", code, message });
  }

  private handle(text: string) {
    let frame: ServerToViewerTakeoverFrame;
    try {
      frame = JSON.parse(text) as ServerToViewerTakeoverFrame;
    } catch {
      return;
    }
    switch (frame.type) {
      case "ping":
        return this.send({ type: "pong" });
      case "pong":
        return;
      case "attached":
        this.listener.attached({ browser: frame.browser, title: frame.title, url: frame.url });
        return this.listener.status({ phase: "starting" });
      case "started":
        this.started = true;
        this.attempt = 0;
        this.failingSince = undefined;
        this.listener.state(frame.state);
        return this.listener.status({ phase: "live" });
      case "state":
        return this.listener.state(frame.state);
      case "ended":
        this.endFrame = { code: frame.code, message: frame.message, retry: frame.retry };
        return;
    }
  }

  /** Decodes the newest picture; one that arrives while another decodes waits, replacing an older one. */
  private picture(bytes: Uint8Array) {
    const decoded = decodeTakeoverFrame(bytes);
    if (!decoded) return;
    const next = { image: decoded.image, width: decoded.header.width, height: decoded.header.height, frame: decoded.header.frame };
    if (this.decoding) {
      // Never shown: acknowledged at once, so the browser keeps sending.
      if (this.waiting) this.send({ type: "ack", frame: this.waiting.frame });
      this.waiting = next;
      return;
    }
    void this.decode(next);
  }

  private async decode(next: { image: Uint8Array; width: number; height: number; frame: number }) {
    this.decoding = true;
    try {
      const bitmap = await createImageBitmap(new Blob([next.image as BlobPart], { type: "image/jpeg" }));
      if (!this.ended) this.listener.picture({ bitmap, width: next.width, height: next.height });
      else bitmap.close();
    } catch {
      /* A picture that does not decode is skipped. */
    } finally {
      this.send({ type: "ack", frame: next.frame });
      this.decoding = false;
    }
    const waiting = this.waiting;
    this.waiting = null;
    if (waiting) void this.decode(waiting);
  }

  private send(frame: ViewerToServerTakeoverFrame) {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify(frame));
    } catch {
      /* Closing: its close handler reconnects. */
    }
  }

  /** Input, while the stream runs; dropped otherwise, never queued for later. */
  input(event: TakeoverInput): void {
    if (this.started && !this.paused) this.send({ type: "input", event });
  }

  configure(configuration: TakeoverConfiguration): void {
    this.configuration = configuration;
    this.send({ type: "configure", configuration });
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.send({ type: paused ? "pause" : "resume" });
  }

  answerDialog(dialogId: string, decision: "accept" | "dismiss", promptText?: string): void {
    this.send({ type: "dialog", dialogId, decision, ...(promptText !== undefined ? { promptText } : {}) });
  }

  /** Answers the tab's HTTP sign-in: with the username and password
   * the person typed, which go to their browser and the site only, or
   * without them to cancel it. Nothing keeps them. */
  answerHttpAuth(dialogId: string, credentials: { username: string; password: string } | null): void {
    this.send(credentials ? { type: "dialog", dialogId, decision: "accept", username: credentials.username, password: credentials.password } : { type: "dialog", dialogId, decision: "dismiss" });
  }

  /** Done: the person ends the takeover; the browser stops streaming. */
  end(): void {
    if (this.ended) return;
    this.send({ type: "end" });
    this.ended = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.heartbeat);
    clearTimeout(this.watchdog);
    const socket = this.socket;
    this.socket = undefined;
    // Let the end frame go out before the close.
    setTimeout(() => socket?.close(1000, "ended"), 50);
  }

  /** The page went away without Done: the socket closes, which ends the takeover too. */
  dispose(): void {
    this.ended = true;
    clearTimeout(this.retryTimer);
    clearInterval(this.heartbeat);
    clearTimeout(this.watchdog);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close(1000, "closed");
  }

  /** Takes over again after an end. */
  restart(): void {
    this.ended = false;
    this.attempt = 0;
    this.failingSince = undefined;
    this.connect();
  }
}
