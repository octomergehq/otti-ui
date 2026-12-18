import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { mcpServerCreateSchema, type McpAuthType, type McpServerCreate, type McpServerView } from "../../../../shared/mcp-servers";
import { McpProjectScopeField, type McpProjectOption, type McpProjectScopeValue } from "./McpProjectScopeField";
import { McpThirdPartyWarning } from "./McpThirdPartyWarning";
import { AUTH_TYPE_LABELS, firstIssueMessage, suggestSlug } from "./mcp-settings-model";
import { PRODUCT_NAME } from "@/app/product-name";

type CreateDraft = McpProjectScopeValue & {
  name: string;
  slug: string;
  slugEdited: boolean;
  url: string;
  authType: McpAuthType;
  bearerToken: string;
};

const emptyDraft = (): CreateDraft => ({
  name: "",
  slug: "",
  slugEdited: false,
  url: "",
  authType: "none",
  bearerToken: "",
  projectScope: "all",
  projectIds: [],
});

export const CREATE_FIELD_LABELS: Record<string, string> = {
  name: "Name",
  slug: "Slug",
  url: "Server URL",
  authType: "Authentication",
  projectIds: "Projects",
  bearerToken: "Bearer token",
};

interface McpServerCreateFormProps {
  servers: McpServerView[];
  projects: McpProjectOption[] | null;
  projectsError: string | null;
  busy: boolean;
  /** Resolves to an error message, or null once the server was added. */
  onSubmit: (body: McpServerCreate) => Promise<string | null>;
  onCancel: () => void;
}

/** Adds any remote MCP server: its URL, how r5d authenticates to it, and the projects whose agents may use it. */
export function McpServerCreateForm({ servers, projects, projectsError, busy, onSubmit, onCancel }: McpServerCreateFormProps) {
  const [draft, setDraft] = useState<CreateDraft>(emptyDraft);
  const [error, setError] = useState<string | null>(null);
  const slugOwner = servers.find((server) => server.slug === draft.slug.trim());
  // Internal hosts an administrator allows may be servers too.
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const internalHosts = settings.data?.status === 200 && settings.data.payload.installation.internalHosts;

  function update(patch: Partial<CreateDraft>) {
    setError(null);
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function submit() {
    setError(null);
    if (slugOwner) {
      setError(`Slug: "${draft.slug.trim()}" is already used by ${slugOwner.name}. Choose another slug.`);
      return;
    }
    const candidate = {
      name: draft.name,
      slug: draft.slug.trim(),
      url: draft.url,
      authType: draft.authType,
      projectScope: draft.projectScope,
      ...(draft.projectScope === "selected" ? { projectIds: draft.projectIds } : {}),
      ...(draft.authType === "bearer" && draft.bearerToken ? { bearerToken: draft.bearerToken } : {}),
    };
    const parsed = mcpServerCreateSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(firstIssueMessage(parsed.error.issues, CREATE_FIELD_LABELS));
      return;
    }
    const failure = await onSubmit(parsed.data);
    if (failure) setError(failure);
  }

  return (
    <form
      aria-label="Add MCP server"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="mcp-create-name">Name</Label>
          <Input
            id="mcp-create-name"
            autoFocus
            value={draft.name}
            maxLength={80}
            required
            disabled={busy}
            placeholder="Issue tracker"
            onChange={(event) => {
              const name = event.target.value;
              update(draft.slugEdited ? { name } : { name, slug: suggestSlug(name) });
            }}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="mcp-create-slug">Slug</Label>
          <Input
            id="mcp-create-slug"
            value={draft.slug}
            maxLength={16}
            required
            disabled={busy}
            spellCheck={false}
            autoCapitalize="off"
            aria-describedby="mcp-create-slug-help"
            aria-invalid={slugOwner ? true : undefined}
            placeholder="tracker"
            onChange={(event) => update({ slug: event.target.value, slugEdited: true })}
          />
          <p id="mcp-create-slug-help" className="text-xs text-muted-foreground">
            {slugOwner ? (
              <span className="text-destructive">Already used by {slugOwner.name}.</span>
            ) : (
              <>
                Agents call its tools by this name. Up to 16 lowercase letters, digits or underscores.
              </>
            )}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="mcp-create-url">Server URL</Label>
        <Input
          id="mcp-create-url"
          type="url"
          value={draft.url}
          maxLength={2048}
          required
          disabled={busy}
          spellCheck={false}
          aria-describedby="mcp-create-url-help"
          placeholder="https://example.com/mcp"
          onChange={(event) => update({ url: event.target.value })}
        />
        <p id="mcp-create-url-help" className="text-xs text-muted-foreground">
          A remote Streamable HTTP (or legacy HTTP+SSE) MCP endpoint{internalHosts ? ", on a public host or one of this installation's internal hosts" : ""}. HTTPS is required except for loopback addresses.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="mcp-create-auth">Authentication</Label>
        <select
          id="mcp-create-auth"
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
        {draft.authType === "oauth" && (
          <p className="text-xs text-muted-foreground">After adding the server, choose Connect to sign in on the server&apos;s authorization page.</p>
        )}
      </div>

      {draft.authType === "bearer" && (
        <div className="space-y-2">
          <Label htmlFor="mcp-create-token">Bearer token (optional)</Label>
          <Input
            id="mcp-create-token"
            type="password"
            value={draft.bearerToken}
            maxLength={16384}
            autoComplete="new-password"
            spellCheck={false}
            disabled={busy}
            aria-describedby="mcp-create-token-help"
            onChange={(event) => update({ bearerToken: event.target.value })}
          />
          <p id="mcp-create-token-help" className="text-xs text-muted-foreground">
            Sent as an Authorization header by {PRODUCT_NAME} servers only. It is stored encrypted and never shown again; you can add or replace it later.
          </p>
        </div>
      )}

      <McpProjectScopeField
        idPrefix="mcp-create"
        value={{ projectScope: draft.projectScope, projectIds: draft.projectIds }}
        projects={projects}
        projectsError={projectsError}
        disabled={busy}
        onChange={(scope) => update(scope)}
      />

      <McpThirdPartyWarning />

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
          Add server
        </Button>
      </div>
    </form>
  );
}
