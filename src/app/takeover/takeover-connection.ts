/**
 * The viewer's side of a remote takeover: one WebSocket to the server for the
 * page that shows a live picture, of a browser's tab or a computer's screen.
 * It sends the viewer's settings first, which starts the stream; it receives
 * the pictures, decodes the newest and acknowledges each, so the source sends
 * the next one only when this page has shown one. The other frames are the
 * page's (`frame`).
 *
 * A socket that drops for a reason that passes (the source or the server
 * reconnecting, a network change) is opened again with backoff; an end the
 * person or the source decided (Done, the tab closed, another window took
 * the tab over) is final until the page asks again.
 */
import { TAKEOVER_HEARTBEAT_MS, TAKEOVER_KEPT_FRAMES, decodeTakeoverFrame, type TakeoverEnd } from "@ricsam/r5d-api/takeover-protocol";

export type TakeoverStatus =
  /** `code`: why, as the server said it; null when the socket just dropped. */
  | { phase: "connecting"; attempt: number; code: string | null; message: string | null }
  | { phase: "starting" }
  | { phase: "live" }
  | { phase: "ended"; code: string; message: string };

/** A picture to draw: `width` and `height` are the space its input is in, `window` which of a tab's windows it shows. */
export type TakeoverPicture = { bitmap: ImageBitmap; width: number; height: number; window?: string };

/** What the connection reads of the server's frames itself. */
type ServerFrame = { type: string } | ({ type: "ended" } & TakeoverEnd);

export type TakeoverConnectionOptions<Configuration, Frame extends ServerFrame> = {
  /** The stream's address on this origin, read at every connect. */
  path: () => string;
  configuration: Configuration;
  /** A takeover that cannot connect this long gives up; null: it tries for as long as the page shows. */
  retryBudgetMs: number | null;
  /** What the page says then: why, by what the server said last (null: it wasn't reached), and what to do. */
  gaveUp?(last: TakeoverEnd | null): string;
  status(status: TakeoverStatus): void;
  picture(picture: TakeoverPicture): void;
  frame(frame: Frame): void;
  /** A socket opened and has the settings: what else it hears first. */
  opened?(): void;
};

/** The end of a takeover that couldn't connect for too long. */
export const GAVE_UP = "gave_up";
/** The sign-in that the socket was opened with no longer allows it. */
const ACCESS_ENDED = "access_ended";
const SIGNED_OUT = "You were signed out. Sign in again to continue.";
/** Reconnect delays; the last one repeats. */
const RETRY_DELAYS_MS = [500, 1_000, 2_000, 3_000, 4_000, 5_000];

type Arrived = Omit<TakeoverPicture, "bitmap"> & { image: Uint8Array; frame: number };

export class TakeoverConnection<Configuration, Frame extends ServerFrame, Sent extends object> {
  private socket?: WebSocket;
  private configuration: Configuration;
  private paused = false;
  private ended = false;
  /** It ended because the person was signed out here. */
  private signedOut = false;
  private attempt = 0;
  private failingSince?: number;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private watchdog?: ReturnType<typeof setTimeout>;
  /** The server told why it ends this socket; null when the socket just dropped. */
  private endFrame: TakeoverEnd | null = null;
  private decoding = false;
  private waiting: Arrived | null = null;
  /** The last images, which a later picture may name instead of bringing its own. */
  private kept: { frame: number; image: Uint8Array }[] = [];
  private started = false;

  constructor(private readonly options: TakeoverConnectionOptions<Configuration, Frame>) {
    this.configuration = options.configuration;
  }

  /** Whether the source streams to this page now. Input goes only then, and is never queued for later. */
  get live(): boolean {
    return this.started && !this.paused;
  }

  connect(): void {
    if (this.ended) return;
    clearTimeout(this.retryTimer);
    const url = new URL(this.options.path(), location.origin);
    url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
    let socket: WebSocket;
    try {
      socket = new WebSocket(url.toString());
    } catch {
      return this.retry(null);
    }
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    const last = this.endFrame;
    this.endFrame = null;
    this.started = false;
    this.kept = [];
    this.options.status({ phase: "connecting", attempt: this.attempt, code: last?.code ?? null, message: this.attempt ? (last?.message ?? null) : null });
    let opened = false;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      opened = true;
      this.control({ type: "configure", configuration: this.configuration });
      if (this.paused) this.control({ type: "pause" });
      this.options.opened?.();
      clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => this.control({ type: "ping" }), TAKEOVER_HEARTBEAT_MS);
      this.armWatchdog(socket);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.armWatchdog(socket);
      if (typeof event.data === "string") this.handle(event.data);
      else if (event.data instanceof ArrayBuffer) this.arrive(new Uint8Array(event.data));
    };
    socket.onerror = () => {};
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.started = false;
      clearInterval(this.heartbeat);
      clearTimeout(this.watchdog);
      if (this.ended) return;
      const end = this.endFrame;
      // A page that isn't let in isn't told why: its socket closes before it opens.
      if (end?.code === ACCESS_ENDED || !opened) return void this.askSignIn(end);
      if (end && !end.retry) return this.finish(end.code, end.message);
      this.retry(end);
    };
  }

  /** Ends the page when its person was signed out: the server ended its socket for that (`end`), or let it in no more as
   * it connected again. The page may be signed in all the same: its person confirmed that it's them by signing in again,
   * in another tab, and that gave the browser another cookie. Then it connects again, with that one. */
  private async askSignIn(end: TakeoverEnd | null) {
    const answered = await fetch("/api/auth/session", { credentials: "same-origin" }).then((response) => response.status, () => null);
    // The page left, or connected again, meanwhile.
    if (this.ended || this.socket) return;
    // Without the server's word (`end`), only a definite no counts: it may be away itself.
    if (answered === 401 || (end && answered !== 200)) return this.finish(ACCESS_ENDED, SIGNED_OUT);
    // Nobody was signed out here, so nothing says so while it connects.
    this.endFrame = null;
    this.retry(null);
  }

  private armWatchdog(socket: WebSocket) {
    clearTimeout(this.watchdog);
    // A socket the network lost without a close: try again.
    this.watchdog = setTimeout(() => {
      if (this.socket === socket) socket.close();
    }, TAKEOVER_HEARTBEAT_MS * 3);
  }

  private retry(end: TakeoverEnd | null) {
    if (this.ended) return;
    const { code = null, message = null } = end ?? {};
    // A page nobody looks at (a phone's other app in front) connects again once it is shown.
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      this.options.status({ phase: "connecting", attempt: this.attempt, code, message });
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
    const { retryBudgetMs } = this.options;
    if (retryBudgetMs !== null && Date.now() - this.failingSince > retryBudgetMs) return this.finish(GAVE_UP, this.options.gaveUp?.(end) ?? message ?? "");
    const delay = RETRY_DELAYS_MS[Math.min(this.attempt, RETRY_DELAYS_MS.length - 1)]!;
    this.attempt++;
    this.options.status({ phase: "connecting", attempt: this.attempt, code, message });
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  private finish(code: string, message: string) {
    if (this.ended) return;
    this.ended = true;
    this.signedOut = code === ACCESS_ENDED;
    clearTimeout(this.retryTimer);
    this.options.status({ phase: "ended", code, message });
  }

  private handle(text: string) {
    let frame: Frame;
    try {
      frame = JSON.parse(text) as Frame;
    } catch {
      return;
    }
    switch (frame.type) {
      case "ping":
        return this.control({ type: "pong" });
      case "pong":
        return;
      case "ended": {
        const { code, message, retry } = frame as TakeoverEnd;
        this.endFrame = { code, message, retry };
        return;
      }
      case "attached":
        this.options.frame(frame);
        return this.options.status({ phase: "starting" });
      case "started":
        this.started = true;
        this.attempt = 0;
        this.failingSince = undefined;
        this.options.frame(frame);
        return this.options.status({ phase: "live" });
      default:
        this.options.frame(frame);
    }
  }

  /** Decodes the newest picture; one that arrives while another decodes waits, replacing an older one. */
  private arrive(bytes: Uint8Array) {
    const decoded = decodeTakeoverFrame(bytes);
    if (!decoded) return;
    const { frame, width, height, same, window } = decoded.header;
    const image = same === undefined ? decoded.image : this.kept.find((entry) => entry.frame === same)?.image;
    // It names a picture this page no longer has: it is sent anew.
    if (!image) return this.control({ type: "ack", frame, missed: true });
    if (same === undefined) this.kept = [...this.kept.slice(-(TAKEOVER_KEPT_FRAMES - 1)), { frame, image }];
    const next = { image, width, height, window, frame };
    if (this.decoding) {
      // Never shown: acknowledged at once, so the source keeps sending.
      if (this.waiting) this.control({ type: "ack", frame: this.waiting.frame });
      this.waiting = next;
      return;
    }
    void this.decode(next);
  }

  private async decode(next: Arrived) {
    this.decoding = true;
    try {
      const bitmap = await createImageBitmap(new Blob([next.image as BlobPart], { type: "image/jpeg" }));
      if (!this.ended) this.options.picture({ bitmap, width: next.width, height: next.height, window: next.window });
      else bitmap.close();
    } catch {
      /* A picture that does not decode is skipped. */
    } finally {
      this.control({ type: "ack", frame: next.frame });
      this.decoding = false;
    }
    const waiting = this.waiting;
    this.waiting = null;
    if (waiting) void this.decode(waiting);
  }

  private control(frame: object) {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify(frame));
    } catch {
      /* Closing: its close handler reconnects. */
    }
  }
  send(frame: Sent): void {
    this.control(frame);
  }

  configure(configuration: Configuration): void {
    this.configuration = configuration;
    this.control({ type: "configure", configuration });
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.control({ type: paused ? "pause" : "resume" });
  }

  /** Done: the person ends the takeover; the source stops streaming. */
  end(): void {
    if (this.ended) return;
    this.control({ type: "end" });
    // Let the end frame go out before the close.
    this.leave((socket) => setTimeout(() => socket.close(1000, "ended"), 50));
  }

  /** The page went away without Done: the socket closes, which ends the takeover too. */
  dispose(): void {
    this.leave((socket) => socket.close(1000, "closed"));
  }

  private leave(close: (socket: WebSocket) => void) {
    this.ended = true;
    this.started = false;
    clearTimeout(this.retryTimer);
    clearInterval(this.heartbeat);
    clearTimeout(this.watchdog);
    const socket = this.socket;
    this.socket = undefined;
    if (socket) close(socket);
  }

  /** Takes over again after an end. A page that was signed out loads again, which asks to sign in. */
  restart(): void {
    if (this.signedOut) return location.reload();
    this.ended = false;
    this.attempt = 0;
    this.failingSince = undefined;
    this.endFrame = null;
    this.connect();
  }
}
