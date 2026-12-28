/**
 * One MCP server's actions and details. `mcpServerActions` serves the
 * row's ⋯ menu and the details alike; `McpServerCard` is the details sheet's
 * content: URL, authentication, projects, health, credentials, instructions,
 * tools and the edit form.
 */
import { useRef, useState } from "react";
import { ChevronDown, ChevronRight, KeyRound, Link2, Link2Off, Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { client } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { StatusBadge, TOUCH_BUTTON, TOUCH_SWITCH, type ConfirmOptions } from "@/app/settings/settings-ui";
import type { McpServerUpdate, McpServerView } from "../../../../shared/mcp-servers";
import type { McpProjectOption } from "./McpProjectScopeField";
import { McpServerEditForm } from "./McpServerEditForm";
import { McpServerTools } from "./McpServerTools";
import { McpThirdPartyWarning } from "./McpThirdPartyWarning";
import {
  AUTH_TYPE_LABELS,
  describeProjectScope,
  describeProtocol,
  describeServerSoftware,
  formatMcpTime,
  HEALTH_LABELS,
  HEALTH_TONES,
  safeAuthorizationUrl,
  toggleDisabledTool,
  type McpDetailsMode,
  type McpFeedback,
  type McpServerAction,
  type RunMcpServerAction,
} from "./mcp-settings-model";
import { PRODUCT_NAME } from "@/app/product-name";

/** Where the OAuth callback returns; the MCP servers page reads the result parameters. */
const OAUTH_RETURN_TO = "/settings/mcp-servers";

export type McpConfirm = (options: ConfirmOptions) => Promise<boolean>;

/** A server's requests, each through `run` (one at a time per server), with the confirmations destructive ones need. */
export function mcpServerActions(server: McpServerView, run: RunMcpServerAction, confirm: McpConfirm) {
  const params = { id: server.id };
  const update = (action: McpServerAction, body: McpServerUpdate, messages: { failure: string; success?: string }) =>
    run(action, async () => (await client.updateMcpServer({ params, body })).payload, messages);
  const refresh = () =>
    run("refresh", async () => (await client.refreshMcpServer({ params, body: {} })).payload, { failure: "Could not refresh the server." });
  const setEnabled = (enabled: boolean) =>
    update("enabled", { enabled }, { failure: enabled ? "Could not enable the server." : "Could not disable the server." });
  const saveToken = (token: string) =>
    run("token", async () => (await client.setMcpServerBearerToken({ params, body: { token } })).payload, {
      failure: "Could not save the token.",
      success: "Token saved.",
    });
  const removeToken = () =>
    run("token", async () => (await client.setMcpServerBearerToken({ params, body: { token: null } })).payload, {
      failure: "Could not remove the token.",
      success: "Token removed.",
    });
  const connectOAuth = () =>
    run(
      "oauth",
      async () => {
        const { payload } = await client.startMcpServerOAuth({ params, body: { returnTo: OAUTH_RETURN_TO } });
        if (payload.status === "authorized") return payload.server;
        const url = safeAuthorizationUrl(payload.authorizationUrl);
        if (!url) throw new Error("The authorization server returned an unsupported authorization URL.");
        window.location.assign(url);
        return { redirecting: true };
      },
      { failure: "Could not start the OAuth connection." },
    );
  const disconnectOAuth = () =>
    run("disconnect", async () => (await client.disconnectMcpServerOAuth({ params })).payload, {
      failure: "Could not disconnect OAuth.",
      success: "OAuth disconnected.",
    });
  const remove = () =>
    run(
      "delete",
      async () => {
        await client.deleteMcpServer({ params });
        return { deleted: true };
      },
      { failure: "Could not remove the server." },
    );

  return {
    update,
    refresh,
    setEnabled,
    saveToken,
    removeToken,
    connectOAuth,
    async confirmRemoveToken() {
      const confirmed = await confirm({
        title: `Remove the token for ${server.name}?`,
        description: <p>Agents cannot use this server until you add a token again. Revoke the token at its issuer if it was exposed.</p>,
        confirmLabel: "Remove token",
        destructive: true,
      });
      if (confirmed) await removeToken();
    },
    async confirmDisconnect() {
      const confirmed = await confirm({
        title: `Disconnect OAuth for ${server.name}?`,
        description: <p>{PRODUCT_NAME} deletes its stored authorization. Agents cannot use this server until you connect again.</p>,
        confirmLabel: "Disconnect",
      });
      if (confirmed) await disconnectOAuth();
    },
    async confirmRemove() {
      const confirmed = await confirm({
        title: `Remove ${server.name}?`,
        description: (
          <p>
            Agents can no longer call the tools of <code className="break-all">{server.slug}</code>, and {PRODUCT_NAME} deletes the saved credentials for this server.
            Revoke tokens at their issuer if they were exposed.
          </p>
        ),
        confirmLabel: "Remove server",
        destructive: true,
      });
      if (confirmed) await remove();
    },
  };
}

interface McpServerCardProps {
  server: McpServerView;
  servers: McpServerView[];
  projects: McpProjectOption[] | null;
  projectLabels: ReadonlyMap<string, string>;
  projectsError: string | null;
  pending: McpServerAction | null;
  feedback: McpFeedback | null;
  run: RunMcpServerAction;
  confirm: McpConfirm;
  /** Edit opens the edit form; Add token opens the token form. */
  initialMode: McpDetailsMode;
}

/** A server's details, shown in a sheet when its row opens. */
export function McpServerCard({ server, servers, projects, projectLabels, projectsError, pending, feedback, run, confirm, initialMode }: McpServerCardProps) {
  const [editing, setEditing] = useState(initialMode === "edit");
  const [tokenDraft, setTokenDraft] = useState<string | null>(initialMode === "token" && server.authType === "bearer" ? "" : null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const busy = pending !== null;
  // On a phone Back is a form's Cancel, to the details it was opened from. One the sheet opened with closes with the sheet.
  const detailsShown = useRef(false);
  if (!editing && tokenDraft === null) detailsShown.current = true;
  useBackCloses(detailsShown.current && editing, () => {
    if (!busy) setEditing(false);
  });
  useBackCloses(detailsShown.current && !editing && tokenDraft !== null, () => {
    if (!busy) setTokenDraft(null);
  });
  const credential = server.credential;
  // The last request with the saved authorization was refused (Health says why): it isn't called connected meanwhile.
  const oauthRefused = credential.oauthConnected && server.health === "auth_required";
  const oauthWorks = credential.oauthConnected && !oauthRefused;
  const checkedAt = formatMcpTime(server.healthCheckedAt);
  const software = server.protocol ? describeServerSoftware(server.protocol) : null;
  const actions = mcpServerActions(server, run, confirm);

  async function saveEdit(body: McpServerUpdate) {
    const saved = await actions.update("save", body, { failure: "Could not save the server.", success: "Changes saved." });
    if (!saved) return false;
    setEditing(false);
    if (body.url !== undefined || body.authType !== undefined) await actions.refresh();
    return true;
  }

  async function saveToken(token: string) {
    if (await actions.saveToken(token)) setTokenDraft(null);
  }

  return (
    <article aria-label={server.name} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={HEALTH_TONES[server.health]}>{HEALTH_LABELS[server.health]}</StatusBadge>
          {!server.enabled && <StatusBadge>Disabled</StatusBadge>}
        </div>
        <div className="flex items-center gap-2">
          <span aria-hidden className="text-sm text-muted-foreground">
            {server.enabled ? "Enabled" : "Disabled"}
          </span>
          <Switch
            aria-label={`Enable ${server.name}`}
            className={TOUCH_SWITCH}
            checked={server.enabled}
            disabled={busy}
            onCheckedChange={(enabled) => void actions.setEnabled(enabled)}
          />
        </div>
      </div>

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn("rounded-md border p-3 text-sm", feedback.kind === "error" ? "border-destructive/40 bg-destructive/5 text-destructive" : "bg-muted/40")}
        >
          {feedback.text}
        </p>
      )}

      {editing ? (
        <McpServerEditForm
          server={server}
          servers={servers}
          projects={projects}
          projectsError={projectsError}
          busy={busy}
          onSubmit={saveEdit}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <dl className="grid min-w-0 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
            <dt className="text-muted-foreground">URL</dt>
            <dd className="min-w-0 break-all font-mono text-xs leading-5">{server.url}</dd>
            <dt className="text-muted-foreground">Authentication</dt>
            <dd>{AUTH_TYPE_LABELS[server.authType]}</dd>
            <dt className="text-muted-foreground">Projects</dt>
            <dd className="min-w-0 break-words">{describeProjectScope(server, projectLabels)}</dd>
            <dt className="text-muted-foreground">Health</dt>
            <dd className="min-w-0 break-words">
              {server.healthDetail ?? HEALTH_LABELS[server.health]}
              <span className="text-muted-foreground">{checkedAt ? ` · checked ${checkedAt}` : " · not checked yet"}</span>
            </dd>
            {server.protocol && (
              <>
                <dt className="text-muted-foreground">Protocol</dt>
                <dd className="min-w-0 break-words">
                  {describeProtocol(server.protocol)}
                  {software && <span className="text-muted-foreground"> · {software}</span>}
                </dd>
              </>
            )}
          </dl>

          {server.authType === "bearer" && (
            <div className="space-y-2 rounded-md border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm">
                  <KeyRound className="h-4 w-4 text-muted-foreground" />
                  {credential.bearerConfigured ? "Token saved" : "No token saved"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} disabled={busy || tokenDraft !== null} onClick={() => setTokenDraft("")}>
                    {credential.bearerConfigured ? "Replace token" : "Add token"}
                  </Button>
                  {credential.bearerConfigured && (
                    <Button type="button" size="sm" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={() => void actions.confirmRemoveToken()}>
                      Remove token
                    </Button>
                  )}
                </div>
              </div>
              {!credential.bearerConfigured && (
                <p className="text-xs text-muted-foreground">Add the bearer token this server issued. Without it, requests are unauthenticated.</p>
              )}
              {tokenDraft !== null && (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (tokenDraft) void saveToken(tokenDraft);
                  }}
                >
                  <Label htmlFor={`mcp-token-${server.id}`}>{credential.bearerConfigured ? "New bearer token" : "Bearer token"}</Label>
                  <Input
                    id={`mcp-token-${server.id}`}
                    type="password"
                    autoFocus
                    value={tokenDraft}
                    maxLength={16384}
                    autoComplete="new-password"
                    spellCheck={false}
                    required
                    disabled={busy}
                    onChange={(event) => setTokenDraft(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Stored encrypted and never shown again.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" size="sm" className={TOUCH_BUTTON} disabled={busy || !tokenDraft}>
                      {pending === "token" && <Loader2 className="h-4 w-4 animate-spin" />}
                      Save token
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={() => setTokenDraft(null)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          {server.authType === "oauth" && (
            <div className="space-y-2 rounded-md border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm">
                  {oauthWorks ? <Link2 className="h-4 w-4 text-muted-foreground" /> : <Link2Off className="h-4 w-4 text-muted-foreground" />}
                  {oauthWorks ? "OAuth connected" : oauthRefused ? "OAuth needs reconnecting" : credential.oauthPending ? "Authorization in progress" : "OAuth not connected"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={oauthWorks ? "outline" : "default"}
                    className={TOUCH_BUTTON}
                    disabled={busy}
                    onClick={() => void actions.connectOAuth()}
                  >
                    {pending === "oauth" && <Loader2 className="h-4 w-4 animate-spin" />}
                    {credential.oauthConnected || credential.oauthPending ? "Reconnect" : "Connect"}
                  </Button>
                  {(credential.oauthConnected || credential.oauthPending) && (
                    <Button type="button" size="sm" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={() => void actions.confirmDisconnect()}>
                      Disconnect
                    </Button>
                  )}
                </div>
              </div>
              {oauthWorks && (credential.oauthIssuer || credential.oauthScope || credential.oauthExpiresAt) && (
                <dl className="grid min-w-0 gap-x-4 gap-y-1 text-xs sm:grid-cols-[max-content_minmax(0,1fr)]">
                  {credential.oauthIssuer && (
                    <>
                      <dt className="text-muted-foreground">Issuer</dt>
                      <dd className="min-w-0 break-all">{credential.oauthIssuer}</dd>
                    </>
                  )}
                  {credential.oauthScope && (
                    <>
                      <dt className="text-muted-foreground">Scope</dt>
                      <dd className="min-w-0 break-all">{credential.oauthScope}</dd>
                    </>
                  )}
                  {credential.oauthExpiresAt && (
                    <>
                      <dt className="text-muted-foreground">Access token expires</dt>
                      <dd>{formatMcpTime(credential.oauthExpiresAt)} (refreshed automatically when possible)</dd>
                    </>
                  )}
                </dl>
              )}
              {pending === "oauth" && (
                <p role="status" className="text-xs text-muted-foreground">
                  Starting the OAuth connection…
                </p>
              )}
            </div>
          )}

          {server.authType !== "bearer" && credential.bearerConfigured && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
              <span>A bearer token is still saved but unused while authentication is {AUTH_TYPE_LABELS[server.authType]}.</span>
              <Button type="button" size="sm" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={() => void actions.removeToken()}>
                Remove token
              </Button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} disabled={busy} onClick={() => void actions.refresh()} aria-label={`Refresh ${server.name}`}>
              <RefreshCw className={cn("h-4 w-4", pending === "refresh" && "animate-spin")} />
              {pending === "refresh" ? "Refreshing…" : "Refresh"}
            </Button>
            <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} disabled={busy} onClick={() => setEditing(true)} aria-label={`Edit ${server.name}`}>
              <Pencil className="h-4 w-4" />
              Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={cn(TOUCH_BUTTON, "text-destructive hover:text-destructive")}
              disabled={busy}
              aria-label={`Remove ${server.name}`}
              onClick={() => void actions.confirmRemove()}
            >
              {pending === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Remove
            </Button>
          </div>
        </>
      )}

      <McpThirdPartyWarning />

      {server.instructions && (
        <Collapsible open={instructionsOpen} onOpenChange={setInstructionsOpen} className="rounded-md border bg-muted/20">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start gap-2 px-3 py-2 text-left md:min-h-9">
              {instructionsOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
              <span className="font-medium">Server instructions</span>
              <span className="truncate text-xs font-normal text-muted-foreground">provided by the server, untrusted</span>
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t px-3 py-3">
            <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-sm text-muted-foreground">{server.instructions}</p>
          </CollapsibleContent>
        </Collapsible>
      )}

      <McpServerTools
        server={server}
        busy={busy}
        onToggleTool={(toolName, enabled) =>
          void actions.update(
            "tools",
            { disabledTools: toggleDisabledTool(server.disabledTools, toolName, enabled) },
            { failure: enabled ? `Could not enable ${toolName}.` : `Could not disable ${toolName}.` },
          )
        }
      />
    </article>
  );
}
