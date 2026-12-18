/**
 * Settings → Git → Host kinds: the kind of each git host
 * the account uses without a provider, which labels its issue and review links (`!12` for a GitLab merge request),
 * names its reviews and makes links to it. github.com, gitlab.com and bitbucket.org are built in; a host the
 * installation's administrator set keeps that kind; the account sets the others. The hosts of its account keys are
 * listed, to set their kinds.
 */
import { useId, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MoreDetails, SettingsSection, StatusBadge, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import {
  CHOOSABLE_GIT_HOST_KINDS,
  gitHostKindSummary,
  gitHostKindTitle,
  gitHostRuleName,
  type EffectiveGitHostKind,
  type GitHostKind,
} from "../../../shared/git-host-kinds";
import { PRODUCT_NAME } from "@/app/product-name";

const KINDS_QUERY_KEY = ["listGitHostKinds"];
const refresh = async () => {
  await Promise.all([queryClient.invalidateQueries({ queryKey: KINDS_QUERY_KEY }), queryClient.invalidateQueries({ queryKey: ["getSettings"] })]);
};

function KindSelect({ id, value, onChange, disabled, label }: { id?: string; value: GitHostKind | ""; onChange: (kind: GitHostKind) => void; disabled?: boolean; label: string }) {
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as GitHostKind)}
      className="h-11 min-w-0 rounded-md border bg-background px-2 text-base md:h-8 md:text-sm"
    >
      {value === "" ? <option value="">No kind</option> : null}
      {CHOOSABLE_GIT_HOST_KINDS.map((kind) => (
        <option key={kind} value={kind}>
          {gitHostKindTitle(kind)}
        </option>
      ))}
    </select>
  );
}

type Row = { host: string; kind: GitHostKind | null; source: EffectiveGitHostKind["source"] | null };

export function GitHostKindsSettings() {
  const fieldId = useId();
  const kindsQuery = api.listGitHostKinds.useQuery({ queryKey: KINDS_QUERY_KEY, queryData: {} });
  const hostsQuery = api.listGitHosts.useQuery({ queryKey: ["listGitHosts"], queryData: {} });
  const [busyHost, setBusyHost] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newHost, setNewHost] = useState("");
  const [newKind, setNewKind] = useState<GitHostKind>("gitlab");
  const kinds = kindsQuery.data?.status === 200 ? kindsQuery.data.payload.kinds : [];
  const builtIn = kinds.filter((kind) => kind.source === "built-in");
  // The installation's and the account's hosts, then the account keys' hosts without a kind.
  const rows: Row[] = kinds.filter((kind) => kind.source !== "built-in").map((kind) => ({ host: kind.host, kind: kind.kind, source: kind.source }));
  for (const host of hostsQuery.data?.status === 200 ? hostsQuery.data.payload.hosts : [])
    if (!kinds.some((kind) => kind.host === host.host) && !rows.some((row) => row.host === host.host)) rows.push({ host: host.host, kind: null, source: null });

  const save = async (host: string, kind: GitHostKind) => {
    setBusyHost(host);
    setError(null);
    try {
      await client.setGitHostKind({ body: { host, kind } });
      await refresh();
      return true;
    } catch (cause) {
      setError(apiErrorMessage(cause, `Could not set ${host}'s kind.`));
      return false;
    } finally {
      setBusyHost(null);
    }
  };
  const remove = async (host: string) => {
    setBusyHost(host);
    setError(null);
    try {
      await client.removeGitHostKind({ query: { host } });
      await refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, `Could not remove ${host}'s kind.`));
    } finally {
      setBusyHost(null);
    }
  };
  const addable = gitHostRuleName(newHost);

  return (
    <SettingsSection
      id="git-host-kinds"
      title="Host kinds"
      description={`What each git host is, so ${PRODUCT_NAME} labels its links as the host does (a GitLab merge request is !12), names its reviews and links to it. Only you see the kinds you set.`}
      docs={{ page: "platform/git-remotes", anchor: "host-kinds" }}
    >
      <MoreDetails summary="How host kinds work">
        <p>
          {builtIn.length ? `${builtIn.map((kind) => kind.host).join(", ")} are built in. ` : ""}A host this installation's administrator set keeps that
          kind. Without a kind, a link to a host is labelled by its host and path, and agents are told how its reviews look only once it has one.
        </p>
      </MoreDetails>
      {kindsQuery.isLoading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Loading host kinds…
        </p>
      ) : (
        <ul className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
          {rows.map((row) => (
            <li key={row.host} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-sm">{row.host}</span>
                <span className="block text-xs text-muted-foreground">{row.kind ? gitHostKindSummary(row.kind) : "No kind: links labelled by host and path"}</span>
              </span>
              {row.source === "installation" ? (
                <StatusBadge title="Set by this installation's administrator on Admin settings">{row.kind ? gitHostKindTitle(row.kind, row.host) : ""} · this installation</StatusBadge>
              ) : (
                <span className="flex items-center gap-1">
                  <KindSelect label={`${row.host}'s kind`} value={row.kind ?? ""} disabled={busyHost === row.host} onChange={(kind) => void save(row.host, kind)} />
                  {row.source === "account" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={cn(TOUCH_BUTTON, "px-2")}
                      aria-label={`Remove ${row.host}'s kind`}
                      disabled={busyHost === row.host}
                      onClick={() => void remove(row.host)}
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </Button>
                  ) : null}
                </span>
              )}
            </li>
          ))}
          <li className="px-3 py-2.5">
            <form
              className="flex min-w-0 flex-wrap items-center gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (addable && (await save(addable, newKind))) setNewHost("");
              }}
            >
              <Input
                id={`${fieldId}-host`}
                aria-label="Host"
                value={newHost}
                placeholder="git.example.com"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                onChange={(event) => setNewHost(event.target.value)}
                className="h-11 min-w-0 flex-1 font-mono text-base md:h-8 md:text-sm"
              />
              <KindSelect label="The host's kind" value={newKind} onChange={setNewKind} />
              <Button type="submit" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={!addable || busyHost !== null}>
                <Plus aria-hidden className="size-4" />
                Set kind
              </Button>
            </form>
            {newHost.trim() && !addable ? <p className="mt-1 text-xs text-destructive">Enter a host name, such as git.example.com, without a scheme, port or path.</p> : null}
          </li>
        </ul>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </SettingsSection>
  );
}
