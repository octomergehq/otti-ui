/**
 * Settings → MCP servers: remote MCP servers whose tools become agent
 * tools. Servers are compact rows with their enabled switch and a ⋯ menu; a row
 * opens its details in a sheet, and Add server opens in a sheet. The OAuth
 * callback returns to this page, which shows the result at its top.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { rewriteAddress } from "@/app/navigation/app-history";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  CompactList,
  EmptyState,
  ErrorState,
  LoadingState,
  MoreDetails,
  ResponsiveSheet,
  SettingsSection,
  TOUCH_BUTTON,
  TOUCH_ICON_BUTTON,
  useConfirm,
} from "@/app/settings/settings-ui";
import type { McpServerCreate, McpServerList, McpServerView } from "../../../shared/mcp-servers";
import { McpServerCard } from "./mcp-settings/McpServerCard";
import { McpServerCreateForm } from "./mcp-settings/McpServerCreateForm";
import { McpServerRow } from "./mcp-settings/McpServerRow";
import type { McpProjectOption } from "./mcp-settings/McpProjectScopeField";
import {
  isServerView,
  mcpErrorMessage,
  OAUTH_RESULT_MESSAGES,
  readOAuthResult,
  stripOAuthResultParams,
  type McpActionOutcome,
  type McpDetailsMode,
  type McpFeedback,
  type McpServerAction,
  type RunMcpServerAction,
} from "./mcp-settings/mcp-settings-model";
import { PRODUCT_NAME } from "@/app/product-name";

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

/** The Settings index counts servers from this query; changes here mark it stale. */
const markIndexStale = () => void queryClient.invalidateQueries({ queryKey: ["listMcpServers"] });

type ServerRef = Pick<McpServerView, "id" | "name">;
/** Which server's details are open, and in which mode; `nonce` reopens them fresh. */
type DetailsRequest = { id: string; mode: McpDetailsMode; nonce: number };

/** Account MCP servers: remote MCP servers whose tools become agent tools. */
export function McpServersSettings() {
  const [list, setList] = useState<McpServerList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [details, setDetails] = useState<DetailsRequest | null>(null);
  const [pending, setPending] = useState<Record<string, McpServerAction>>({});
  const [feedback, setFeedback] = useState<Record<string, McpFeedback>>({});
  const pendingRef = useRef(new Set<string>());
  const detailsNonce = useRef(0);
  const { confirm, dialog } = useConfirm();
  // The OAuth callback returns to /settings/mcp-servers?mcpOAuth=<code>&mcpServer=<id>.
  // The result shows at the top of the page, in view on arrival.
  const [oauthResult, setOauthResult] = useState(() => (typeof window === "undefined" ? null : readOAuthResult(window.location.search)));
  const oauthRefreshStarted = useRef(false);

  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo<McpProjectOption[] | null>(() => {
    if (projectsQuery.data?.status !== 200) return null;
    return projectsQuery.data.payload
      .map((project) => ({ id: project.id, label: project.slug }))
      .sort((first, second) => first.label.localeCompare(second.label));
  }, [projectsQuery.data]);
  const projectLabels = useMemo(() => new Map((projects ?? []).map((project) => [project.id, project.label])), [projects]);
  const projectsError = projectsQuery.isError ? "Could not load your projects." : null;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { payload } = await client.listMcpServers({});
      setList(payload);
    } catch (cause) {
      setLoadError(mcpErrorMessage(cause, "Could not load MCP servers."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const stripped = stripOAuthResultParams(window.location.href);
    if (stripped !== null) rewriteAddress(stripped);
  }, []);

  const openDetails = useCallback((id: string, mode: McpDetailsMode) => {
    detailsNonce.current += 1;
    setDetails({ id, mode, nonce: detailsNonce.current });
  }, []);

  const upsert = useCallback((view: McpServerView) => {
    setList((current) => {
      if (!current) return current;
      const exists = current.servers.some((server) => server.id === view.id);
      return {
        ...current,
        servers: exists ? current.servers.map((server) => (server.id === view.id ? view : server)) : [...current.servers, view],
      };
    });
  }, []);

  const runAction = useCallback(
    async (
      server: ServerRef,
      action: McpServerAction,
      request: () => Promise<McpActionOutcome>,
      messages: { failure: string; success?: string },
    ): Promise<boolean> => {
      const serverId = server.id;
      // One mutation per server at a time; the ref guards clicks before the next render.
      if (pendingRef.current.has(serverId)) return false;
      pendingRef.current.add(serverId);
      setPending((current) => ({ ...current, [serverId]: action }));
      // A refresh keeps the previous notice (for example "Changes saved.") but clears errors.
      setFeedback((current) => (action === "refresh" && current[serverId]?.kind !== "error" ? current : without(current, serverId)));
      let keepPending = false;
      try {
        const outcome = await request();
        if (outcome && "deleted" in outcome) {
          setList((current) => current && { ...current, servers: current.servers.filter((entry) => entry.id !== serverId) });
          setFeedback((current) => without(current, serverId));
          setDetails((current) => (current?.id === serverId ? null : current));
          toast(`Removed ${server.name}`);
        } else if (outcome && "redirecting" in outcome) {
          keepPending = true;
        } else if (isServerView(outcome)) {
          upsert(outcome);
        }
        if (!keepPending) markIndexStale();
        const success = messages.success;
        if (success) {
          setFeedback((current) => ({ ...current, [serverId]: { kind: "notice", text: success } }));
          toast(`${server.name}: ${success}`);
        }
        return true;
      } catch (cause) {
        const text = mcpErrorMessage(cause, messages.failure);
        setFeedback((current) => ({ ...current, [serverId]: { kind: "error", text } }));
        toast.error(`${server.name}: ${messages.failure}`, text === messages.failure ? undefined : text);
        return false;
      } finally {
        if (!keepPending) {
          pendingRef.current.delete(serverId);
          setPending((current) => without(current, serverId));
        }
      }
    },
    [upsert],
  );

  const refreshServer = useCallback(
    (server: ServerRef, failure: string) =>
      runAction(server, "refresh", async () => (await client.refreshMcpServer({ params: { id: server.id }, body: {} })).payload, { failure }),
    [runAction],
  );

  const servers = list?.servers ?? [];
  const oauthServer = oauthResult?.serverId ? servers.find((server) => server.id === oauthResult.serverId) : undefined;
  const oauthTitle = oauthResult
    ? `${oauthServer ? `${oauthServer.name}: ` : ""}${oauthResult.code === "connected" ? "OAuth connected" : "OAuth connection failed"}`
    : "";

  // After a successful OAuth connection, check the server with its new credential once.
  useEffect(() => {
    if (oauthResult?.code !== "connected" || !oauthServer || oauthRefreshStarted.current) return;
    oauthRefreshStarted.current = true;
    void refreshServer(oauthServer, "Could not check the server after connecting.");
  }, [oauthResult, oauthServer, refreshServer]);

  async function createServer(body: McpServerCreate): Promise<string | null> {
    setCreateBusy(true);
    try {
      const { payload } = await client.createMcpServer({ body });
      upsert(payload);
      markIndexStale();
      setCreating(false);
      const text = payload.authType === "oauth" ? "Server added. Choose Connect to finish setting up OAuth." : "Server added.";
      setFeedback((current) => ({ ...current, [payload.id]: { kind: "notice", text } }));
      toast(`${payload.name}: ${text}`);
      // Its details show what was added, and Connect for OAuth.
      openDetails(payload.id, "view");
      void refreshServer(payload, "The server was added, but checking it failed. Refresh to try again.");
      return null;
    } catch (cause) {
      return mcpErrorMessage(cause, "Could not add the server.");
    } finally {
      setCreateBusy(false);
    }
  }

  const runFor = (server: McpServerView): RunMcpServerAction => (action, request, messages) => runAction(server, action, request, messages);
  const detailsServer = details ? servers.find((server) => server.id === details.id) : undefined;
  const hasOAuthServers = servers.some((server) => server.authType === "oauth");

  return (
    <>
      {oauthResult && (
        <Alert
          role={oauthResult.code === "connected" ? "status" : "alert"}
          variant={oauthResult.code === "connected" ? "default" : "destructive"}
          className="pr-14"
          data-oauth-result={oauthResult.code}
        >
          <AlertTitle>{oauthTitle}</AlertTitle>
          <AlertDescription>{OAUTH_RESULT_MESSAGES[oauthResult.code]}</AlertDescription>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={cn(TOUCH_ICON_BUTTON, "absolute right-1 top-1")}
            aria-label="Dismiss OAuth result"
            onClick={() => setOauthResult(null)}
          >
            <X className="h-4 w-4" />
          </Button>
        </Alert>
      )}

      <SettingsSection
        title="Servers"
        actions={
          <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={!list} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" />
            Add server
          </Button>
        }
      >
        <MoreDetails summary="Tool names and credentials">
          <p>
            Agents in the projects you choose look up a server's tools and call them by its slug and the tools' own names. {PRODUCT_NAME} servers make every MCP
            request; server credentials are stored encrypted, never shown again, and never sent to workers.
          </p>
        </MoreDetails>

        {loading && !list ? (
          <LoadingState label="Loading MCP servers…" />
        ) : loadError && !list ? (
          <ErrorState message={loadError} onRetry={loading ? undefined : () => void load()} />
        ) : (
          <CompactList
            items={servers}
            label="MCP servers"
            getKey={(server) => server.id}
            search={{ placeholder: "Search servers", text: (server) => `${server.name} ${server.slug} ${server.url}` }}
            empty={<EmptyState>No MCP servers yet. Add a server by its URL.</EmptyState>}
            renderItem={(server) => (
              <McpServerRow
                server={server}
                projectLabels={projectLabels}
                pending={pending[server.id] ?? null}
                run={runFor(server)}
                confirm={confirm}
                onOpen={(mode) => openDetails(server.id, mode)}
              />
            )}
          />
        )}

        {list && hasOAuthServers && (
          <MoreDetails summary="OAuth client details" className="text-xs">
            <p className="break-all text-xs">
              Redirect URI: <code>{list.oauth.redirectUri}</code>
            </p>
            <p className="break-all text-xs">
              {list.oauth.clientMetadataUrl ? (
                <>
                  Client ID metadata document: <code>{list.oauth.clientMetadataUrl}</code>
                </>
              ) : (
                `This installation's origin cannot publish a Client ID Metadata Document because it is not served over HTTPS, so authorization servers must support Dynamic Client Registration.`
              )}
            </p>
          </MoreDetails>
        )}
      </SettingsSection>

      <ResponsiveSheet
        open={creating && list !== null}
        onOpenChange={setCreating}
        title="Add MCP server"
        description={`Any remote MCP server: its URL, how ${PRODUCT_NAME} authenticates to it, and the projects whose agents may use it.`}
        dismissible={!createBusy}
        wide
      >
        {list ? (
          <McpServerCreateForm
            servers={servers}
            projects={projects}
            projectsError={projectsError}
            busy={createBusy}
            onSubmit={createServer}
            onCancel={() => setCreating(false)}
          />
        ) : null}
      </ResponsiveSheet>

      <ResponsiveSheet
        open={detailsServer !== undefined}
        onOpenChange={(open) => {
          if (!open) setDetails(null);
        }}
        title={detailsServer?.name ?? "MCP server"}
        description={
          detailsServer ? (
            <>
              Slug <code>{detailsServer.slug}</code> · agents call its tools by this slug
            </>
          ) : undefined
        }
        wide
      >
        {detailsServer && details ? (
          <McpServerCard
            key={`${details.id}:${details.nonce}`}
            server={detailsServer}
            servers={servers}
            projects={projects}
            projectLabels={projectLabels}
            projectsError={projectsError}
            pending={pending[detailsServer.id] ?? null}
            feedback={feedback[detailsServer.id] ?? null}
            run={runFor(detailsServer)}
            confirm={confirm}
            initialMode={details.mode}
          />
        ) : null}
      </ResponsiveSheet>
      {dialog}
    </>
  );
}
