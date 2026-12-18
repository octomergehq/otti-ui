/**
 * Open LLM Router's window for the onboarding's Models step, in front of the
 * router's connection flow: Start, the router's consent page, its callback and
 * the flow's preview (Finish or Cancel).
 *
 * - Add providers opens a blank window in its click, so popup blockers allow
 *   it: a centred popup on desktop, a tab on phones and narrow screens. Once
 *   Start answers (with `returnTo: "onboarding"`), the window goes to the
 *   router's consent page. A blocked window leaves a link that opens that page
 *   in a new tab.
 * - The router's callback brings the window back to `/onboarding` with
 *   `routerFlow` (or `routerResult`). There it hands the callback to the page
 *   that started the flow (a BroadcastChannel, and `postMessage` to its opener
 *   as a fallback) and closes once that page took it. When no page takes it,
 *   or the window can't close, it carries on as the onboarding itself, and
 *   says so to the page that waits.
 * - The page that took it opens the flow's preview (Finish or Cancel), or says what
 *   the callback's result means. While it waits, it watches its window: one
 *   closed without a callback has the server say what became of the flow.
 */
import { useEffect, useRef, useState } from "react";
import { api, client, isErrorResponse } from "@/api/client";
import { OPEN_LLM_ROUTER_RESULTS, type OpenLlmRouterResult, type OpenLlmRouterState } from "../../../shared/open-llm-router";
import { clearRouterCallback, readRouterCallback, refreshRouterQueries, requestRouterAuthorization } from "@/app/settings/models/router-api";

/** The router's window: one at a time, so opening it again reuses it. */
const WINDOW_NAME = "r5d-open-llm-router";
const CHANNEL_NAME = "r5d.open-llm-router";
/** How long the window back from the router waits for the page that started the flow to take its callback. */
const HANDOFF_MS = 1500;
/** A callback older than this is left to its window: its answer would come after the window stopped waiting. */
const TAKE_MS = 1000;
/** How long after starting a flow a page takes a callback that names no flow (a refusal): the flow's 10 minutes. */
const FLOW_MS = 10 * 60_000;
const FLOW_ID = /^[A-Za-z0-9_-]{1,200}$/;

export type RouterCallback = { flowId: string | null; result: OpenLlmRouterResult | null };

/** What the step says beside Add providers. */
export type RouterNotice =
  /** The browser didn't open the window: a link opens the consent page in a new tab. */
  | { kind: "blocked"; authorizationUrl: string }
  /** The window closed before the router sent it back. */
  | { kind: "closed" }
  /** The callback's refusal, in the words of `ROUTER_RESULT_TEXT`. */
  | { kind: "result"; result: OpenLlmRouterResult }
  /** The preview was finished, cancelled or expired elsewhere. */
  | { kind: "gone" }
  /** Start failed. */
  | { kind: "failed"; message: string };

export type RouterPhase = "idle" | "starting" | "waiting";

/** True when the router opens in a tab rather than a popup window: phones, touch screens and narrow screens or windows. */
export function routerOpensInTab(): boolean {
  return Math.min(window.screen.availWidth, window.innerWidth) < 760 || window.matchMedia("(pointer: coarse)").matches;
}

/**
 * Opens the router's window in the click that asked for it, blank until Start
 * answers: a centred popup, or a tab where `routerOpensInTab`. Reuses the one
 * already open. Null when the browser blocked it.
 */
function openBlankWindow(): Window | null {
  let opened: Window | null = null;
  try {
    if (routerOpensInTab()) opened = window.open("", WINDOW_NAME);
    else {
      const { availWidth, availHeight } = window.screen;
      const { availLeft = 0, availTop = 0 } = window.screen as Screen & { availLeft?: number; availTop?: number };
      const width = Math.min(1120, availWidth - 40);
      const height = Math.min(820, availHeight - 60);
      const left = Math.round((availWidth - width) / 2 + availLeft);
      const top = Math.round((availHeight - height) / 2 + availTop);
      opened = window.open("", WINDOW_NAME, `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
    }
  } catch {
    opened = null;
  }
  if (!opened || opened.closed) return null;
  try {
    // A new window is blank: say what comes. One still on the router's page from an earlier attempt can't be read, and keeps its page.
    if (opened.location.href === "about:blank") {
      opened.document.title = "Open LLM Router";
      opened.document.body.textContent = "Opening Open LLM Router…";
      opened.document.body.style.cssText = "font: 14px/1.5 system-ui, sans-serif; margin: 32px; color: #666;";
    }
  } catch {
    // Another origin's page.
  }
  return opened;
}

function closeQuietly(win: Window | null | undefined) {
  try {
    win?.close();
  } catch {
    // Already gone.
  }
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
const randomId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// --- Messages between the router's window and the page that started the flow.

type CallbackMessage = { type: "r5d.olr.callback"; id: string; sentAt: number; flowId: string | null; result: OpenLlmRouterResult | null; kept: boolean };
type TakenMessage = { type: "r5d.olr.taken"; id: string };
type RouterMessage = CallbackMessage | TakenMessage;

/** A message of this protocol, validated; anything else is null. */
function parseMessage(data: unknown): RouterMessage | null {
  if (!data || typeof data !== "object") return null;
  const value = data as Record<string, unknown>;
  if (typeof value.id !== "string" || value.id.length > 100) return null;
  if (value.type === "r5d.olr.taken") return { type: "r5d.olr.taken", id: value.id };
  if (value.type !== "r5d.olr.callback" || typeof value.sentAt !== "number" || typeof value.kept !== "boolean") return null;
  const flowId = typeof value.flowId === "string" && FLOW_ID.test(value.flowId) ? value.flowId : null;
  const result = (OPEN_LLM_ROUTER_RESULTS as readonly unknown[]).includes(value.result) ? (value.result as OpenLlmRouterResult) : null;
  if (!flowId && !result) return null;
  return { type: "r5d.olr.callback", id: value.id, sentAt: value.sentAt, flowId, result, kept: value.kept };
}

function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null;
  } catch {
    return null;
  }
}

/**
 * Router messages from this origin's other windows: on the channel, and posted
 * to this window. Each message comes both ways, and is handled once. `reply`
 * answers both ways.
 */
function listen(handler: (message: RouterMessage, reply: (answer: RouterMessage) => void) => void): () => void {
  const channel = openChannel();
  const seen = new Set<string>();
  const receive = (data: unknown, source: MessageEventSource | null) => {
    const message = parseMessage(data);
    if (!message || seen.has(`${message.type}:${message.id}`)) return;
    seen.add(`${message.type}:${message.id}`);
    handler(message, (answer) => {
      channel?.postMessage(answer);
      try {
        (source as Window | null)?.postMessage(answer, window.location.origin);
      } catch {
        // Not a window, or gone.
      }
    });
  };
  const fromChannel = (event: MessageEvent) => receive(event.data, null);
  const fromWindow = (event: MessageEvent) => {
    if (event.origin === window.location.origin) receive(event.data, event.source);
  };
  channel?.addEventListener("message", fromChannel);
  window.addEventListener("message", fromWindow);
  return () => {
    channel?.removeEventListener("message", fromChannel);
    channel?.close();
    window.removeEventListener("message", fromWindow);
  };
}

/** The window that opened this one, when it is this origin's: not a link opened without one, nor another site. */
function sameOriginOpener(): Window | null {
  try {
    const opener = window.opener as Window | null;
    return opener && !opener.closed && opener.location.origin === window.location.origin ? opener : null;
  } catch {
    return null;
  }
}

/**
 * The window back from the router hands its callback to the page that
 * started the flow: on the BroadcastChannel, and posted to its opener as well
 * when it has one of this origin. True once that page took it. Without an
 * answer within HANDOFF_MS it keeps the callback, and says so to a page still
 * waiting, which then stops.
 */
async function handOff(callback: RouterCallback): Promise<boolean> {
  const opener = sameOriginOpener();
  const channel = openChannel();
  if (!opener && !channel) return false;
  const message = (kept: boolean): CallbackMessage => ({ type: "r5d.olr.callback", id: randomId(), sentAt: Date.now(), flowId: callback.flowId, result: callback.result, kept });
  const send = (value: CallbackMessage) => {
    channel?.postMessage(value);
    try {
      opener?.postMessage(value, window.location.origin);
    } catch {
      // The opener went away.
    }
  };
  const sent = message(false);
  const taken = await new Promise<boolean>((resolve) => {
    const stop = listen((answer) => {
      if (answer.type !== "r5d.olr.taken" || answer.id !== sent.id) return;
      window.clearTimeout(timer);
      stop();
      resolve(true);
    });
    const timer = window.setTimeout(() => {
      stop();
      resolve(false);
    }, HANDOFF_MS);
    send(sent);
  });
  if (!taken) send(message(true));
  channel?.close();
  return taken;
}

type FlowStatus = "authorizing" | "previewing" | "finished" | "gone" | "unknown";
/** What became of a flow whose window closed: the server's view of it. */
async function flowStatus(flowId: string): Promise<FlowStatus> {
  try {
    const response = await client.getOpenLlmRouterFlow({ params: { flowId } });
    return response.payload.status;
  } catch (error) {
    if (isErrorResponse(error) && error.status === 409) return "finished";
    if (isErrorResponse(error) && error.status === 404) return "gone";
    return "unknown";
  }
}

function landingCallback(): RouterCallback | null {
  const { flowId, result } = readRouterCallback(window.location.search);
  const flow = flowId && FLOW_ID.test(flowId) ? flowId : null;
  return flow || result ? { flowId: result ? null : flow, result } : null;
}

export type RouterWindow = {
  /** The router on this r5d (configured, its connections and previews); null while it loads or when it can't be read. */
  state: OpenLlmRouterState | null;
  loading: boolean;
  phase: RouterPhase;
  notice: RouterNotice | null;
  /** The flow whose preview is open. */
  preview: string | null;
  /** This window came back from the router and is handing its callback over. */
  handingOff: boolean;
  /** The page opened with the router's callback. */
  landed: boolean;
  /** Add providers: opens the window. Call it in the click. */
  open: () => void;
  /** Brings the window back, or opens it again when it is closed. */
  reopen: () => void;
  /** Stops waiting, closes the window and cancels the flow. */
  cancel: () => void;
  /** The blocked window's link was followed: wait for that tab. */
  openedInTab: () => void;
  dismissNotice: () => void;
  review: (flowId: string) => void;
  closePreview: () => void;
};

/**
 * The checklist's side of the router's window, for the whole page, so a
 * callback that arrives while another step is open still reaches the Models
 * step (`onCallback` opens it). `enabled` once signed in.
 */
export function useRouterWindow({ enabled, onCallback }: { enabled: boolean; onCallback: () => void }): RouterWindow {
  const routerQuery = api.getOpenLlmRouter.useQuery({ queryKey: ["getOpenLlmRouter"], queryData: {}, enabled, refetchOnWindowFocus: "always" });
  const state = routerQuery.data?.status === 200 ? routerQuery.data.payload : null;
  const [phase, setPhaseState] = useState<RouterPhase>("idle");
  const [notice, setNotice] = useState<RouterNotice | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [landing] = useState(landingCallback);
  const [handingOff, setHandingOff] = useState(landing !== null);

  const phaseRef = useRef<RouterPhase>("idle");
  const popup = useRef<Window | null>(null);
  /** The flows this page started, with when. */
  const started = useRef(new Map<string, number>());
  /** The flow the window shows. */
  const current = useRef<string | null>(null);
  const landed = useRef(false);
  const latest = useRef({ refetch: routerQuery.refetch, onCallback });
  latest.current = { refetch: routerQuery.refetch, onCallback };

  const setPhase = (next: RouterPhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  };
  const stopWaiting = () => {
    popup.current = null;
    setPhase("idle");
  };

  /** Shows a callback: its preview once the server has it, or what its result means. */
  const deliver = async (callback: RouterCallback) => {
    latest.current.onCallback();
    if (callback.result) {
      setPreview(null);
      setNotice({ kind: "result", result: callback.result });
      return;
    }
    if (!callback.flowId) return;
    const fresh = await latest.current.refetch();
    const payload = fresh.data?.status === 200 ? fresh.data.payload : null;
    if (!payload?.configured) return;
    if (payload.flows.some((flow) => flow.flowId === callback.flowId)) {
      setNotice(null);
      setPreview(callback.flowId);
    } else setNotice({ kind: "gone" });
  };

  // Back from the router in this window: hand the callback over and close, else carry on here.
  useEffect(() => {
    if (!landing || landed.current) return;
    landed.current = true;
    clearRouterCallback();
    void (async () => {
      if (await handOff(landing)) {
        closeQuietly(window);
        await sleep(500);
        if (window.closed) return;
      }
      // Carrying on as the onboarding: the next Add providers opens a window of its own, not this one.
      if (window.name === WINDOW_NAME) window.name = "";
      setHandingOff(false);
      await deliver(landing);
    })();
    // Once, for the address the page opened with.
  }, [landing]);

  // A callback for a flow this page started, from its window or another one.
  useEffect(
    () =>
      listen((message, reply) => {
        if (message.type !== "r5d.olr.callback") return;
        const startedAt = message.flowId ? started.current.get(message.flowId) : Math.max(0, ...started.current.values());
        if (!startedAt || (!message.flowId && Date.now() - startedAt > FLOW_MS)) return;
        if (message.kept || Date.now() - message.sentAt > TAKE_MS) {
          // The window keeps it and carries on as the onboarding there.
          if (phaseRef.current === "waiting") stopWaiting();
          setNotice(null);
          void refreshRouterQueries();
          return;
        }
        reply({ type: "r5d.olr.taken", id: message.id });
        const win = popup.current;
        stopWaiting();
        // The window closes itself; this page opened it, so it can close it too.
        if (!message.flowId || message.flowId === current.current) closeQuietly(win);
        void deliver(message);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // While waiting: a window closed without a callback has the server say what became of its flow.
  useEffect(() => {
    if (phase !== "waiting") return;
    let settle: number | undefined;
    const timer = window.setInterval(() => {
      const win = popup.current;
      if (!win || !win.closed) return;
      window.clearInterval(timer);
      // A callback posts its message just before its window closes: give it a moment to land.
      settle = window.setTimeout(() => {
        if (phaseRef.current !== "waiting" || popup.current !== win) return;
        stopWaiting();
        const flowId = current.current;
        void (async () => {
          const status = flowId ? await flowStatus(flowId) : "unknown";
          if (status === "previewing" && flowId) await deliver({ flowId, result: null });
          else if (status === "finished") await refreshRouterQueries();
          else setNotice({ kind: "closed" });
        })();
      }, 700);
    }, 500);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(settle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // A preview finished or cancelled elsewhere, or expired, closes.
  useEffect(() => {
    if (preview && state && !state.flows.some((flow) => flow.flowId === preview)) setPreview(null);
  }, [preview, state]);

  const open = () => {
    if (phaseRef.current === "starting") return;
    const win = openBlankWindow();
    setNotice(null);
    setPhase("starting");
    void (async () => {
      try {
        const { flowId, authorizationUrl } = await requestRouterAuthorization({ returnTo: "onboarding" });
        started.current.set(flowId, Date.now());
        current.current = flowId;
        if (!win) {
          setPhase("idle");
          setNotice({ kind: "blocked", authorizationUrl });
          return;
        }
        if (win.closed) {
          // Closed while Start ran.
          setPhase("idle");
          setNotice({ kind: "closed" });
          return;
        }
        win.location.replace(authorizationUrl);
        popup.current = win;
        setPhase("waiting");
      } catch (error) {
        closeQuietly(win);
        setPhase("idle");
        setNotice({ kind: "failed", message: error instanceof Error ? error.message : "Connecting could not be started" });
      }
    })();
  };

  return {
    state,
    loading: routerQuery.isLoading,
    phase,
    notice,
    preview,
    handingOff,
    landed: landing !== null,
    open,
    reopen: () => {
      const win = popup.current;
      if (win && !win.closed) {
        try {
          win.focus();
        } catch {
          // The browser keeps focus here.
        }
        return;
      }
      open();
    },
    cancel: () => {
      const win = popup.current;
      stopWaiting();
      closeQuietly(win);
      setNotice(null);
      const flowId = current.current;
      current.current = null;
      if (!flowId) return;
      started.current.delete(flowId);
      void client.cancelOpenLlmRouterFlow({ params: { flowId } }).catch(() => undefined);
    },
    openedInTab: () => {
      popup.current = null;
      setNotice(null);
      setPhase("waiting");
    },
    dismissNotice: () => setNotice(null),
    review: (flowId) => {
      setNotice(null);
      setPreview(flowId);
    },
    closePreview: () => setPreview(null),
  };
}
