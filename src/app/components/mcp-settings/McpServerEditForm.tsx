import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { TOUCH_BUTTON, TOUCH_SWITCH } from "@/app/settings/settings-ui";
import { mcpServerUpdateSchema, type McpAuthType, type McpServerUpdate, type McpServerView } from "../../../../shared/mcp-servers";
import { McpProjectScopeField, type McpProjectOption, type McpProjectScopeValue } from "./McpProjectScopeField";
import { AUTH_TYPE_LABELS, firstIssueMessage, sameMembers } from "./mcp-settings-model";

type EditDraft = McpProjectScopeValue & {
  name: string;
  slug: string;
  url: string;
  authType: McpAuthType;
  enabled: boolean;
};

const EDIT_FIELD_LABELS: Record<string, string> = {
  name: "Name",
  slug: "Slug",
  url: "Server URL",
  authType: "Authentication",
  projectIds: "Projects",
};

/** Only the changed fields; an empty object means nothing changed. */
export function mcpServerUpdateBody(server: McpServerView, draft: EditDraft): McpServerUpdate {
  const body: McpServerUpdate = {};
  if (draft.name.trim() !== server.name) body.name = draft.name;
  if (draft.slug.trim() !== server.slug) body.slug = draft.slug.trim();
  if (draft.url.trim() !== server.url) body.url = draft.url;
  if (draft.authType !== server.authType) body.authType = draft.authType;
  if (draft.enabled !== server.enabled) body.enabled = draft.enabled;
  if (draft.projectScope !== server.projectScope) body.projectScope = draft.projectScope;
  if (draft.projectScope === "selected" && !sameMembers(draft.projectIds, server.projectIds)) body.projectIds = draft.projectIds;
  return body;
}

interface McpServerEditFormProps {
  server: McpServerView;
  servers: McpServerView[];
  projects: McpProjectOption[] | null;
  projectsError: string | null;
  busy: boolean;
  onSubmit: (body: McpServerUpdate) => Promise<boolean>;
  onCancel: () => void;
}

export function McpServerEditForm({ server, servers, projects, projectsError, busy, onSubmit, onCancel }: McpServerEditFormProps) {
  const [draft, setDraft] = useState<EditDraft>(() => ({
    name: server.name,
    slug: server.slug,
    url: server.url,
    authType: server.authType,
    enabled: server.enabled,
    projectScope: server.projectScope,
    projectIds: server.projectIds,
  }));
  const [error, setError] = useState<string | null>(null);
  const idPrefix = `mcp-edit-${server.id}`;
  const slugOwner = servers.find((other) => other.id !== server.id && other.slug === draft.slug.trim());
  const connectionChanged = draft.url.trim() !== server.url || draft.authType !== server.authType;
  const slugChanged = draft.slug.trim() !== server.slug;

  function update(patch: Partial<EditDraft>) {
    setError(null);
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function submit() {
    setError(null);
    if (slugOwner) {
      setError(`Slug: "${draft.slug.trim()}" is already used by ${slugOwner.name}. Choose another slug.`);
      return;
    }
    const body = mcpServerUpdateBody(server, draft);
    if (Object.keys(body).length === 0) {
      onCancel();
      return;
    }
    const parsed = mcpServerUpdateSchema.safeParse(body);
    if (!parsed.success) {
      setError(firstIssueMessage(parsed.error.issues, EDIT_FIELD_LABELS));
      return;
    }
    await onSubmit(parsed.data);
  }

  return (
    <form
      aria-label={`Edit ${server.name}`}
      className="space-y-4 rounded-md border bg-muted/30 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor={`${idPrefix}-name`}>Name</Label>
          <Input
            id={`${idPrefix}-name`}
            autoFocus
            value={draft.name}
            maxLength={80}
            required
            disabled={busy}
            onChange={(event) => update({ name: event.target.value })}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor={`${idPrefix}-slug`}>Slug</Label>
          <Input
            id={`${idPrefix}-slug`}
            value={draft.slug}
            maxLength={16}
            required
            disabled={busy}
            spellCheck={false}
            autoCapitalize="off"
            aria-describedby={`${idPrefix}-slug-help`}
            aria-invalid={slugOwner ? true : undefined}
            onChange={(event) => update({ slug: event.target.value })}
          />
          <p id={`${idPrefix}-slug-help`} className="text-xs text-muted-foreground">
            {slugOwner ? (
              <span className="text-destructive">Already used by {slugOwner.name}.</span>
            ) : slugChanged ? (
              <>
                Agents then call this server's tools by <code className="break-all">{draft.slug.trim() || "slug"}</code>; running chats look it up again.
              </>
            ) : (
              <>
                Agents call this server's tools by <code className="break-all">{server.slug}</code>.
              </>
            )}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-url`}>Server URL</Label>
        <Input
          id={`${idPrefix}-url`}
          type="url"
          value={draft.url}
          maxLength={2048}
          required
          disabled={busy}
          spellCheck={false}
          onChange={(event) => update({ url: event.target.value })}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-auth`}>Authentication</Label>
        <select
          id={`${idPrefix}-auth`}
          className="block w-full rounded-md border bg-background p-2 text-sm"
          value={draft.authType}
          disabled={busy}
          onChange={(event) => update({ authType: event.target.value as McpAuthType })}
        >
          {(Object.keys(AUTH_TYPE_LABELS) as McpAuthType[]).map((type) => (
            <option key={type} value={type}>
              {AUTH_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </div>
      {connectionChanged && (
        <p role="note" className="text-xs text-amber-700 dark:text-amber-400">
          Changing the URL or authentication clears the cached discovery, the tool list and any OAuth authorization. A saved bearer token is
          kept. The server is checked again after saving.
        </p>
      )}
      <div className="flex items-center justify-between gap-4 rounded-md border bg-background p-3">
        <Label htmlFor={`${idPrefix}-enabled`}>Enabled for agents</Label>
        <Switch id={`${idPrefix}-enabled`} className={TOUCH_SWITCH} checked={draft.enabled} disabled={busy} onCheckedChange={(enabled) => update({ enabled })} />
      </div>
      <McpProjectScopeField
        idPrefix={idPrefix}
        value={{ projectScope: draft.projectScope, projectIds: draft.projectIds }}
        projects={projects}
        projectsError={projectsError}
        disabled={busy}
        onChange={(scope) => update(scope)}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" className={TOUCH_BUTTON} disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Save changes
        </Button>
      </div>
    </form>
  );
}
