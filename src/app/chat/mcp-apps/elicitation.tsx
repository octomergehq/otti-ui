import { useEffect, useState } from "react";
import { validateMcpFormContent, type McpFormContent } from "../../../../shared/mcp-elicitation-form";
import { McpElicitationForm } from "./elicitation-form";
import { AlertTriangle, ExternalLink, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { McpElicitationAction, McpElicitationView } from "../../../../shared/mcp-elicitations";
import { fetchMcpElicitations, McpAppsApiError, respondMcpElicitation } from "./api";
import { useMcpApps } from "./context";
import { keepFocusClear } from "../page-covers";
import { requestState, usePendingRequests } from "../pending-requests";
import { PRODUCT_NAME } from "@/app/product-name";
import { inDesktop } from "@/app/desktop/bridge";

/**
 * An MCP server's URL-mode elicitation: the server asks the user to open a
 * web page (third-party sign-in, payment, a secret) before it can complete a
 * tool call.
 *
 * The card names the server, shows its message as plain untrusted text and
 * the full URL with the host highlighted (with a warning for punycode
 * hosts). The page opens only when the user clicks Open, in a new tab without
 * an opener or referrer; r5d never fetches, previews or embeds it. Continue,
 * Decline and Cancel answer the server. The agent goes on while the request
 * is open; the call continues at its next step once the user answers,
 * and a call that is still open (2025-11-25 in-request elicitation) receives
 * the answer directly.
 */
const TERMINAL = new Set<McpElicitationView["state"]>(["settled", "superseded", "expired"]);
const DURABLE_POLL_MS = 4_000;
const IN_REQUEST_POLL_MS = 1_500;

export type ElicitationUrlParts =
  | { ok: true; before: string; host: string; after: string; punycode: boolean; insecure: boolean }
  | { ok: false };

/** Splits a URL for display: the host is highlighted so look-alike hosts stand out. */
export function elicitationUrlParts(url: string): ElicitationUrlParts {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false };
  }
  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || parsed.username || parsed.password) return { ok: false };
  const before = `${parsed.protocol}//`;
  const href = parsed.href;
  if (!href.startsWith(`${before}${parsed.host}`)) return { ok: false };
  return {
    ok: true,
    before,
    host: parsed.host,
    after: href.slice(before.length + parsed.host.length),
    punycode: parsed.hostname.split(".").some((label) => label.startsWith("xn--")),
    insecure: parsed.protocol === "http:",
  };
}

const ANSWERED: Record<McpElicitationAction, string> = { accept: "You chose Continue.", decline: "You declined.", cancel: "You cancelled." };

/** What happened to a request, in words. */
export function elicitationStatus(view: Pick<McpElicitationView, "state" | "action" | "kind">): string {
  switch (view.state) {
    case "pending":
      return view.kind === "in_request" ? "The server is waiting for your answer." : "The call continues when you answer.";
    case "accepted":
    case "declined":
    case "cancelled":
      return `${ANSWERED[view.action ?? "cancel"]} ${view.kind === "in_request" ? "The server received your answer." : "The chat continues the call."}`;
    case "continuing":
      return `${view.action ? ANSWERED[view.action] : ""} Continuing the call…`.trim();
    case "settled":
      return view.action ? ANSWERED[view.action] : "Answered.";
    case "superseded":
      return "The chat continued without an answer.";
    case "expired":
      return `Not answered in time, so ${PRODUCT_NAME} cancelled the request.`;
  }
}

function ElicitationRequest({ request, serverName, pending, onOpen }: { request: McpElicitationView["requests"][number]; serverName: string; pending: boolean; onOpen: () => void }) {
  const parts = elicitationUrlParts(request.url);
  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-3">
      {request.message && (
        <div className="space-y-0.5">
          <p className="text-[11px] font-medium text-muted-foreground">Message from {serverName}</p>
          <p className="whitespace-pre-wrap break-words text-sm text-foreground">{request.message}</p>
        </div>
      )}
      <div className="space-y-1">
        <p className="text-[11px] font-medium text-muted-foreground">Page address</p>
        {parts.ok ? (
          <p className="break-all font-mono text-xs text-muted-foreground" data-mcp-elicitation-url>
            {parts.before}
            <strong className="font-semibold text-foreground">{parts.host}</strong>
            {parts.after}
          </p>
        ) : (
          <p className="text-xs text-destructive">{PRODUCT_NAME} cannot open this address.</p>
        )}
        {parts.ok && parts.punycode && (
          <p className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            The host is an internationalized name (xn--). Check that it is the site you expect.
          </p>
        )}
        {parts.ok && parts.insecure && (
          <p className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            This page is not served over HTTPS.
          </p>
        )}
      </div>
      {pending && parts.ok && (
        <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onOpen}>
          <ExternalLink className="h-3.5 w-3.5" />
          Open page
        </Button>
      )}
    </div>
  );
}

/** The newest request of one tool call, refreshed while it can still change. */
export function McpElicitationCard({ sessionId, toolCallId, live }: { sessionId: string; toolCallId: string; live: boolean }) {
  const [views, setViews] = useState<McpElicitationView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Kept until the next answer: a refresh must not hide why an answer failed.
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const latest = views?.[0];
  const [formValues, setFormValues] = useState<Record<string, McpFormContent>>({});
  const contentKey = (key: string) => `${latest?.id}:${key}`;
  // A durable round is answerable while its request is open on the
  // conversation's current branch; an open call's own request
  // (in-request elicitation) has no result there yet.
  const requests = usePendingRequests();

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (typeof document !== "undefined" && document.hidden) {
        timer = setTimeout(() => void load(), DURABLE_POLL_MS);
        return;
      }
      try {
        const next = await fetchMcpElicitations(sessionId, toolCallId, abort.signal);
        if (abort.signal.aborted) return;
        setViews(next);
        setLoadError(null);
        const newest = next[0];
        if (live && (!newest || !TERMINAL.has(newest.state)))
          timer = setTimeout(() => void load(), newest?.kind === "in_request" ? IN_REQUEST_POLL_MS : DURABLE_POLL_MS);
      } catch (caught) {
        if (abort.signal.aborted) return;
        setLoadError(caught instanceof McpAppsApiError ? caught.message : "The request could not be loaded.");
        if (live) timer = setTimeout(() => void load(), DURABLE_POLL_MS);
      }
    };
    void load();
    return () => {
      abort.abort();
      if (timer) clearTimeout(timer);
    };
  }, [live, reload, sessionId, toolCallId]);

  const answer = async (action: McpElicitationAction) => {
    if (!latest) return;
    const content: Record<string, McpFormContent> = {};
    if (action === "accept") for (const form of latest.forms) {
      const checked = validateMcpFormContent(form.schema, formValues[contentKey(form.key)] ?? {});
      if (!checked.ok) { setAnswerError(checked.error); return; }
      content[form.key] = checked.content;
    }
    setBusy(true);
    setAnswerError(null);
    try {
      const view = await respondMcpElicitation(sessionId, latest.id, action, Object.keys(content).length ? content : undefined);
      setViews((current) => [view, ...(current ?? []).filter((entry) => entry.id !== view.id)]);
      setFormValues({});
    } catch (caught) {
      setAnswerError(caught instanceof McpAppsApiError ? caught.message : "Your answer could not be sent.");
    } finally {
      setBusy(false);
      // Pick up what changed meanwhile (another tab, the conversation moving on).
      setReload((value) => value + 1);
    }
  };

  const open = (url: string) => {
    if (!elicitationUrlParts(url).ok) return;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (!latest) return loadError ? <p className="text-xs text-muted-foreground">{loadError}</p> : null;
  const closed = latest.state === "pending" && latest.kind !== "in_request" && requestState(requests, toolCallId) === "closed";
  const pending = latest.state === "pending" && !closed;
  const error = answerError ?? loadError;
  return (
    <div
      role="group"
      aria-label={`Request from ${latest.serverName}`}
      ref={keepFocusClear}
      // The banner's Answer brings the card up and gives it the focus (use-transcript-jump.ts).
      tabIndex={-1}
      data-answers={toolCallId}
      data-mcp-elicitation={latest.id}
      className="space-y-3 rounded-xl border border-border bg-muted/30 p-4 outline-none"
    >
      <div className="flex items-start gap-2">
        <Globe className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            {latest.serverName}{latest.forms.length ? " asks for your input" : ` asks you to open ${latest.requests.length === 1 ? "a web page" : `${latest.requests.length} web pages`}`}
          </p>
          <p className="text-xs text-muted-foreground">{closed ? "This request is closed: the chat's current branch no longer asks it." : elicitationStatus(latest)}</p>
        </div>
      </div>
      {latest.requests.map((request, index) => (
        <ElicitationRequest key={`${latest.id}-${index}`} request={request} serverName={latest.serverName} pending={pending} onOpen={() => open(request.url)} />
      ))}
      {pending && latest.forms.map((form) => (
        <div key={`${latest.id}:${form.key}`} className="rounded-lg border p-3 space-y-2">
          <p className="whitespace-pre-wrap text-sm">{form.message}</p>
          <McpElicitationForm schema={form.schema} value={formValues[contentKey(form.key)] ?? {}} disabled={busy}
            onChange={(value) => setFormValues((current) => ({ ...current, [contentKey(form.key)]: value }))} />
        </div>
      ))}
      {latest.declined.length > 0 && (
        <p className="text-xs text-muted-foreground">{PRODUCT_NAME} answered other requests of the server itself: {[...new Set(latest.declined.map((entry) => entry.reason))].join(" ")}</p>
      )}
      {pending && (
        <div className="space-y-2 pt-1">
          <p className="text-xs text-muted-foreground">{latest.forms.length ? "Review your answers before sending them to this server. Do not enter secrets." : `After you finish on the page, choose Continue. ${PRODUCT_NAME} cannot see what happens there.`}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => void answer("accept")}>
              Continue
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void answer("decline")}>
              Decline
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void answer("cancel")}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/**
 * A 2025-11-25 server may ask during an open call (in-request elicitation):
 * while the run is active, a running MCP call checks for such a request and
 * shows it. Nothing is fetched for finished runs, nor inside the desktop app,
 * where an MCP server's requests are a browser session's.
 */
export function McpRunningCallElicitation({ toolCallId }: { toolCallId: string }) {
  const apps = useMcpApps();
  const sessionId = apps?.sessionId;
  const running = apps?.agentRunning === true;
  const [present, setPresent] = useState(false);
  useEffect(() => {
    if (inDesktop || !sessionId || !running || present) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const probe = async () => {
      try {
        const views = await fetchMcpElicitations(sessionId, toolCallId, abort.signal);
        if (abort.signal.aborted) return;
        if (views.some((view) => view.kind === "in_request")) setPresent(true);
        else timer = setTimeout(() => void probe(), IN_REQUEST_POLL_MS);
      } catch {
        if (!abort.signal.aborted) timer = setTimeout(() => void probe(), DURABLE_POLL_MS);
      }
    };
    // Most calls finish at once: ask only once one has been running for a moment.
    timer = setTimeout(() => void probe(), 1_000);
    return () => {
      abort.abort();
      if (timer) clearTimeout(timer);
    };
  }, [present, running, sessionId, toolCallId]);
  if (!sessionId || !present) return null;
  return <McpElicitationCard sessionId={sessionId} toolCallId={toolCallId} live={running} />;
}
