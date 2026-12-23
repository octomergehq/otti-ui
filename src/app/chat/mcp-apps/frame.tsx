import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { AppBridge, buildAllowAttribute, type McpUiDisplayMode, type McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
import { ProtocolError } from "@modelcontextprotocol/client";
import { Layers, Maximize2, Minimize2, PictureInPicture2, X } from "lucide-react";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { McpAppView } from "../../../../shared/mcp-apps";
import { fetchMcpAppToolCall, fetchMcpAppView, mcpAppRpc, McpAppsApiError } from "./api";
import type { McpAppsToolState } from "./context";
import {
  buildHostContext,
  containerDimensionsFor,
  FRAME_HEADER_HEIGHT,
  HOST_CAPABILITIES,
  HOST_DISPLAY_MODES,
  HOST_INFO,
  INLINE_MAX_HEIGHT,
  PIP_SIZE,
  viewDisplayModes,
} from "./host-context";
import { protocolErrorFor } from "./protocol-errors";
import type { McpAppsStore, McpAppViewEntry } from "./store";
import { SandboxFrameTransport } from "./transport";
import { PromptTargetSelectors, usePromptTargetChoice, type PromptTarget } from "../prompt-target";
import { PRODUCT_NAME } from "@/app/product-name";

type AvailableView = Extract<McpAppView, { available: true }>;
type PromptRequest = { kind: "open-link"; url: string } | { kind: "message"; text: string };
/** The user's answer: go ahead or not, and for a message the model and worker it is sent with. */
type PromptAnswer = { allowed: boolean; target: PromptTarget | null };
type PendingPrompt = PromptRequest & { resolve: (answer: PromptAnswer) => void };
const DENIED: PromptAnswer = { allowed: false, target: null };

const TEARDOWN_TIMEOUT_MS = 2000;
const MESSAGE_MAX_CHARS = 8000;
const MIN_INLINE_HEIGHT = 48;

function textOfContent(content: unknown): string | null {
  if (!Array.isArray(content) || content.length === 0) return null;
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object" || (block as { type?: unknown }).type !== "text") return null;
    const text = (block as { text?: unknown }).text;
    if (typeof text !== "string") return null;
    parts.push(text);
  }
  return parts.join("\n\n");
}

function frameStyle(mode: McpUiDisplayMode, contentHeight: number): { className: string; style: CSSProperties } {
  // Fullscreen shares the dialogs' layer, so confirmation dialogs (portaled later) stay on top.
  if (mode === "fullscreen") return { className: "fixed inset-0 z-50 flex flex-col bg-background", style: {} };
  if (mode === "pip")
    return {
      // Beside the page's scrollbar place, so it stays put when the scrollbar comes and goes, and beside the chat's
      // sidebar on a large desktop (`--chat-sidebar-width`), which would cover it.
      className:
        "fixed right-[calc(1rem+var(--scrollbar-compensation)+var(--chat-sidebar-width))] z-40 flex flex-col overflow-hidden rounded-lg border border-border bg-background shadow-xl",
      style: { width: `min(${PIP_SIZE.width}px, calc(100vw - 2rem))`, height: PIP_SIZE.height, bottom: "var(--mcp-apps-pip-bottom, 1rem)" },
    };
  return { className: "absolute flex flex-col", style: { height: FRAME_HEADER_HEIGHT + contentHeight } };
}

/**
 * One live MCP App view: the sandbox proxy iframe (created once and never
 * moved) and the `AppBridge` that speaks the host side of SEP-1865 to it.
 *
 * The view gets the stored tool input and result of its call; nothing here
 * ever re-executes the model's tool call. Requests the view makes are either
 * proxied to r5d's server (`tools/call`, `resources/read`), answered after
 * explicit user confirmation (`ui/open-link`, `ui/message`), declined and
 * shown (`ui/update-model-context`), or refused.
 */
export function McpAppFrame({
  entry,
  sessionId,
  toolState,
  store,
  sendAppMessage,
  registerContainer,
}: {
  entry: McpAppViewEntry;
  sessionId: string;
  toolState: McpAppsToolState | undefined;
  store: McpAppsStore;
  sendAppMessage?: (text: string, target: PromptTarget | null) => Promise<void>;
  registerContainer: (toolCallId: string, element: HTMLDivElement | null) => void;
}) {
  const { toolCallId } = entry;
  const hostRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<AvailableView | null>(null);
  const [initialized, setInitialized] = useState(false);
  /** The modes r5d may put this view in (`viewDisplayModes`); only inline until the view declared its own. */
  const [modes, setModes] = useState<McpUiDisplayMode[]>(["inline"]);
  const [prompt, setPrompt] = useState<PendingPrompt | null>(null);
  const [contextNotice, setContextNotice] = useState<string | null>(null);
  const promptRef = useRef<PendingPrompt | null>(null);
  const runtime = useRef({
    bridge: null as AppBridge | null,
    iframe: null as HTMLIFrameElement | null,
    initialized: false,
    resultSent: false,
    cancelledSent: false,
    tornDown: false,
  });
  const latest = useRef({ entry, sendAppMessage, label: entry.label });
  latest.current = { entry, sendAppMessage, label: entry.label };

  const containerRef = useCallback((element: HTMLDivElement | null) => registerContainer(toolCallId, element), [registerContainer, toolCallId]);

  /** Ask the user; one question per view at a time, so a view cannot queue dialogs. */
  const ask = useCallback((next: PromptRequest): Promise<PromptAnswer> => {
    if (promptRef.current) return Promise.resolve(DENIED);
    return new Promise<PromptAnswer>((resolve) => {
      const pending = {
        ...next,
        resolve: (answer: PromptAnswer) => {
          promptRef.current = null;
          setPrompt(null);
          resolve(answer);
        },
      } as PendingPrompt;
      promptRef.current = pending;
      setPrompt(pending);
    });
  }, []);

  const hostContext = useCallback(
    (loaded: AvailableView, mode: McpUiDisplayMode): McpUiHostContext => {
      const width = hostRef.current?.getBoundingClientRect().width || 600;
      return buildHostContext({
        tool: loaded.toolCall.tool as NonNullable<McpUiHostContext["toolInfo"]>["tool"],
        toolCallId,
        displayMode: mode,
        // What r5d supports; which of them r5d uses depends on what the view declares (all of them when it declares none).
        availableDisplayModes: HOST_DISPLAY_MODES,
        containerDimensions: containerDimensionsFor(mode, width),
      });
    },
    [toolCallId],
  );

  // Load the view descriptor, then the sandbox, then speak SEP-1865 to it.
  useEffect(() => {
    const abort = new AbortController();
    const state = runtime.current;
    let disposed = false;
    void (async () => {
      let loaded: McpAppView;
      try {
        loaded = await fetchMcpAppView(sessionId, toolCallId, abort.signal);
      } catch (error) {
        if (!disposed) store.setFailure(toolCallId, error instanceof McpAppsApiError ? error.message : "The view could not be loaded");
        return;
      }
      if (disposed) return;
      if (!loaded.available) {
        store.setFailure(toolCallId, loaded.message);
        return;
      }
      const host = hostRef.current;
      if (!host) return;
      setView(loaded);
      const iframe = document.createElement("iframe");
      iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
      const allow = buildAllowAttribute(loaded.resource.permissions);
      if (allow) iframe.setAttribute("allow", allow);
      // Chromium: no cookies and an ephemeral storage partition for the whole view.
      iframe.setAttribute("credentialless", "");
      iframe.setAttribute("referrerpolicy", "no-referrer");
      iframe.setAttribute("title", `${latest.current.label} (sandboxed MCP App view)`);
      iframe.setAttribute("data-mcp-app-sandbox", toolCallId);
      iframe.style.cssText = "display:block;width:100%;height:100%;border:0;background:transparent";
      host.appendChild(iframe);
      state.iframe = iframe;
      // A view cannot move focus into itself; a user who clicks into it is using it.
      const onBlur = () => {
        if (document.activeElement === iframe) store.pin(toolCallId);
      };
      window.addEventListener("blur", onBlur);
      abort.signal.addEventListener("abort", () => window.removeEventListener("blur", onBlur));

      const bridge = new AppBridge(null, HOST_INFO, HOST_CAPABILITIES, { hostContext: hostContext(loaded, latest.current.entry.displayMode) });
      state.bridge = bridge;
      let resourceSent = false;
      bridge.addEventListener("sandboxready", () => {
        // The proxy announces itself once. Another announcement means the
        // sandbox document was replaced (reloaded or navigated): stop the view.
        if (resourceSent) {
          store.setFailure(toolCallId, "The view reloaded unexpectedly and was stopped.");
          return;
        }
        resourceSent = true;
        void bridge.sendSandboxResourceReady({ html: loaded.resource.html, csp: loaded.resource.csp, permissions: loaded.resource.permissions });
      });
      bridge.addEventListener("initialized", () => {
        const available = viewDisplayModes(bridge.getAppCapabilities()?.availableDisplayModes);
        setModes(available);
        bridge.setHostContext(hostContext(loaded, latest.current.entry.displayMode));
        void bridge.sendToolInput({ arguments: loaded.toolCall.input });
        if (loaded.toolCall.status === "completed" && loaded.toolCall.result) {
          state.resultSent = true;
          void bridge.sendToolResult(loaded.toolCall.result as Parameters<AppBridge["sendToolResult"]>[0]);
        } else if (loaded.toolCall.status === "cancelled" || loaded.toolCall.status === "unknown") {
          state.cancelledSent = true;
          void bridge.sendToolCancelled({ reason: loaded.toolCall.status === "cancelled" ? "The tool call was cancelled" : "The tool call's outcome is unknown" });
        }
        setInitialized(true);
        state.initialized = true;
      });
      bridge.addEventListener("sizechange", ({ height }) => {
        if (typeof height === "number" && Number.isFinite(height)) store.setHeight(toolCallId, Math.min(INLINE_MAX_HEIGHT, Math.max(MIN_INLINE_HEIGHT, height)));
      });
      bridge.addEventListener("requestteardown", () => store.close(toolCallId, { dismiss: true }));
      bridge.oncalltool = async (params, extra) => {
        if (typeof params.name !== "string") throw new ProtocolError(-32602, "Tool name required");
        try {
          const result = await mcpAppRpc(sessionId, toolCallId, "tools/call", { name: params.name, arguments: params.arguments ?? {} }, extra.mcpReq.signal);
          return result as Awaited<ReturnType<NonNullable<AppBridge["oncalltool"]>>>;
        } catch (error) {
          throw protocolErrorFor(error);
        }
      };
      bridge.onreadresource = async (params, extra) => {
        if (typeof params.uri !== "string") throw new ProtocolError(-32602, "Resource URI required");
        try {
          const result = await mcpAppRpc(sessionId, toolCallId, "resources/read", { uri: params.uri }, extra.mcpReq.signal);
          return result as Awaited<ReturnType<NonNullable<AppBridge["onreadresource"]>>>;
        } catch (error) {
          throw protocolErrorFor(error);
        }
      };
      bridge.onopenlink = async ({ url }) => {
        let parsed: URL;
        try {
          parsed = new URL(url);
        } catch {
          throw new ProtocolError(-32602, "Invalid URL");
        }
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new ProtocolError(-32602, "Only http and https links can be opened");
        if (!(await ask({ kind: "open-link", url: parsed.href })).allowed) throw new ProtocolError(-32000, "Link opening denied by user");
        window.open(parsed.href, "_blank", "noopener,noreferrer");
        return {};
      };
      bridge.onmessage = async ({ role, content }) => {
        const text = textOfContent(content);
        if (role !== "user" || text === null || !text.trim()) throw new ProtocolError(-32602, "Only text messages from the user role are supported");
        if (text.length > MESSAGE_MAX_CHARS) throw new ProtocolError(-32602, "Message is too long");
        const send = latest.current.sendAppMessage;
        if (!send) throw new ProtocolError(-32000, "Messages cannot be sent from here");
        const answer = await ask({ kind: "message", text });
        if (!answer.allowed) throw new ProtocolError(-32000, "Message sending denied");
        try {
          await send(text, answer.target);
        } catch {
          throw new ProtocolError(-32000, "The message could not be sent");
        }
        return {};
      };
      bridge.onupdatemodelcontext = async ({ content, structuredContent }) => {
        // Never fed to the model silently: shown to the user and declined.
        const text = textOfContent(content ?? []) ?? (structuredContent ? JSON.stringify(structuredContent) : "");
        setContextNotice(text.slice(0, 2000) || "(empty)");
        throw new ProtocolError(-32000, `Context update declined: ${PRODUCT_NAME} shows app context to the user but does not add it to the model`);
      };
      bridge.onrequestdisplaymode = async ({ mode }) => {
        const available = viewDisplayModes(bridge.getAppCapabilities()?.availableDisplayModes);
        const current = latest.current.entry.displayMode;
        if (!available.includes(mode)) return { mode: current };
        return { mode: store.setDisplayMode(toolCallId, mode) };
      };
      bridge.onloggingmessage = () => {};
      if (disposed) return;
      const transport = new SandboxFrameTransport(iframe, loaded.sandbox.origin);
      await bridge.connect(transport);
      if (disposed) return;
      iframe.src = loaded.sandbox.url;
    })();
    return () => {
      disposed = true;
      abort.abort();
      const { bridge, iframe } = state;
      if (bridge && !state.tornDown) {
        // Best effort when the chat itself goes away: announce the teardown
        // (only to an initialized view) before the frame disappears.
        state.tornDown = true;
        try {
          if (state.initialized) void bridge.teardownResource({}).catch(() => {});
          void bridge.close().catch(() => {});
        } catch {}
      }
      iframe?.remove();
      state.bridge = null;
      state.iframe = null;
    };
  }, [hostContext, sessionId, store, toolCallId, ask]);

  // The transcript learned how the call ended: deliver the stored result (never a re-execution).
  useEffect(() => {
    const state = runtime.current;
    const bridge = state.bridge;
    if (!initialized || !bridge || !toolState || state.resultSent || state.cancelledSent) return;
    const abort = new AbortController();
    void (async () => {
      let status: string | undefined;
      let result: Record<string, unknown> | null = null;
      try {
        const call = await fetchMcpAppToolCall(sessionId, toolCallId, abort.signal);
        status = call.status;
        result = call.result;
      } catch {
        status = undefined;
      }
      if (abort.signal.aborted || state.resultSent || state.cancelledSent) return;
      if (status === "completed" && result) {
        state.resultSent = true;
        void bridge.sendToolResult(result as Parameters<AppBridge["sendToolResult"]>[0]);
      } else if (toolState.state === "error" || status === "cancelled" || status === "unknown") {
        state.cancelledSent = true;
        void bridge.sendToolCancelled({ reason: toolState.error ?? "The tool call did not complete" });
      }
    })();
    return () => abort.abort();
  }, [initialized, sessionId, toolCallId, toolState]);

  // Display mode, theme and container changes reach the view as host context updates.
  useEffect(() => {
    const bridge = runtime.current.bridge;
    if (!initialized || !bridge || !view) return;
    bridge.setHostContext(hostContext(view, entry.displayMode));
  }, [entry.displayMode, hostContext, initialized, view]);
  useEffect(() => {
    if (!initialized || !view) return;
    const update = () => runtime.current.bridge?.setHostContext(hostContext(view, latest.current.entry.displayMode));
    const themeObserver = new MutationObserver(update);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    const host = hostRef.current;
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (host) resizeObserver?.observe(host);
    window.addEventListener("resize", update);
    return () => {
      themeObserver.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [hostContext, initialized, view]);

  // Closing: ask the view to tear down, wait briefly for its answer, then remove it.
  useEffect(() => {
    if (!entry.closing) return;
    const state = runtime.current;
    let cancelled = false;
    promptRef.current?.resolve(DENIED);
    void (async () => {
      const bridge = state.bridge;
      if (bridge && !state.tornDown) {
        state.tornDown = true;
        // The spec forbids messages before `initialized`; an unready view just goes away.
        if (state.initialized)
          await Promise.race([
            Promise.resolve()
              .then(() => bridge.teardownResource({}))
              .catch(() => undefined),
            new Promise((resolve) => setTimeout(resolve, TEARDOWN_TIMEOUT_MS)),
          ]);
        await bridge.close().catch(() => undefined);
      }
      if (!cancelled) store.remove(toolCallId);
    })();
    return () => {
      cancelled = true;
    };
  }, [entry.closing, store, toolCallId]);

  // Escape leaves fullscreen, and on a phone Back does.
  useBackCloses(entry.displayMode === "fullscreen", () => store.setDisplayMode(toolCallId, "inline"));
  useEffect(() => {
    if (entry.displayMode !== "fullscreen") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") store.setDisplayMode(toolCallId, "inline");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entry.displayMode, store, toolCallId]);

  const mode = entry.displayMode;
  const { className, style } = frameStyle(mode, entry.height);
  const bordered = view?.resource.prefersBorder !== false;
  const switchMode = (next: McpUiDisplayMode) => {
    store.pin(toolCallId);
    store.setDisplayMode(toolCallId, next);
  };

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={`${entry.label} view`}
      data-mcp-app-frame={toolCallId}
      data-display-mode={mode}
      className={cn("pointer-events-auto", className, entry.closing && "opacity-60")}
      style={style}
    >
      <div
        className={cn(
          "flex h-8 shrink-0 items-center gap-1.5 px-2 text-[11px] text-muted-foreground",
          mode === "inline" ? "rounded-t-lg border border-b-0 border-border bg-muted/30" : "border-b border-border bg-muted/30",
        )}
      >
        <Layers className="h-3 w-3 shrink-0" />
        <span className="min-w-0 truncate font-medium text-foreground">{entry.label}</span>
        <span className="shrink-0 text-muted-foreground/60" title={`The view runs code from the MCP server in an isolated sandbox without access to ${PRODUCT_NAME}`}>
          · sandboxed view
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {mode !== "pip" && modes.includes("pip") && (
            <FrameButton label="Picture in picture" onClick={() => switchMode("pip")}>
              <PictureInPicture2 className="h-3 w-3" />
            </FrameButton>
          )}
          {mode !== "fullscreen" && modes.includes("fullscreen") && (
            <FrameButton label="Fullscreen" onClick={() => switchMode("fullscreen")}>
              <Maximize2 className="h-3 w-3" />
            </FrameButton>
          )}
          {mode !== "inline" && (
            <FrameButton label="Back to the conversation" onClick={() => switchMode("inline")}>
              <Minimize2 className="h-3 w-3" />
            </FrameButton>
          )}
          <FrameButton label="Close view" onClick={() => store.close(toolCallId, { dismiss: true })}>
            <X className="h-3 w-3" />
          </FrameButton>
        </div>
      </div>
      <div
        ref={hostRef}
        className={cn(
          "relative min-h-0 flex-1 overflow-hidden",
          mode === "inline" && (bordered ? "rounded-b-lg border border-border bg-background" : "rounded-b-lg"),
        )}
      />
      {contextNotice !== null && (
        <div role="status" className="flex items-start gap-2 border-t border-border bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground">
          <span className="min-w-0 flex-1 truncate" title={contextNotice}>
            The view offered context for the agent. It was not shared: {contextNotice}
          </span>
          <button type="button" className="shrink-0 underline" onClick={() => setContextNotice(null)}>
            Dismiss
          </button>
        </div>
      )}
      <AlertDialog open={prompt !== null} onOpenChange={(open) => !open && prompt?.resolve(DENIED)}>
        <AlertDialogContent>
          {prompt?.kind === "open-link" && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Open a link from {entry.label}?</AlertDialogTitle>
                <AlertDialogDescription>
                  The view asks to open <strong>{new URL(prompt.url).host}</strong> in a new tab. Views are third-party content; open the link only if you trust
                  it.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <p className="break-all rounded-md bg-muted px-3 py-2 font-mono text-xs">{prompt.url}</p>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={() => prompt.resolve(DENIED)}>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => prompt.resolve({ allowed: true, target: null })}>Open link</AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
          {prompt?.kind === "message" && <AppMessageConfirmation label={entry.label} text={prompt.text} onAnswer={prompt.resolve} />}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The confirmation of a view's `ui/message`: the message, and the model and worker it is sent with, the composer's until chosen here. */
function AppMessageConfirmation({ label, text, onAnswer }: { label: string; text: string; onAnswer: (answer: PromptAnswer) => void }) {
  const choice = usePromptTargetChoice();
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Send a message from {label}?</AlertDialogTitle>
        <AlertDialogDescription>The view wants to send this as your message to the agent.</AlertDialogDescription>
      </AlertDialogHeader>
      <p className="max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{text}</p>
      <PromptTargetSelectors choice={choice} subject="This message" what="this message" side="bottom" />
      <AlertDialogFooter>
        <AlertDialogCancel onClick={() => onAnswer(DENIED)}>Don&apos;t send</AlertDialogCancel>
        <AlertDialogAction onClick={() => onAnswer({ allowed: true, target: choice.target })}>Send message</AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

function FrameButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-6 cursor-pointer items-center justify-center rounded-md hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}
