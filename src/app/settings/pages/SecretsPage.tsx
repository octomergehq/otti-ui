/**
 * Settings → Secrets & variables: the account's environment variables, secrets and protected files, which every agent
 * command on the user's workers gets (src/app/settings/environment-entries.tsx). A team's own are the same, on its Workers
 * page (`SecretsSection`).
 */
import { useMemo, type ReactNode } from "react";
import { Terminal } from "lucide-react";
import { OTTI_COMMANDS } from "@ricsam/r5d-api/command-names";
import { queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { useAccount } from "@/app/account-scope";
import { CopyButton } from "@/components/ui/copy-button";
import { EnvironmentEntries, type EnvironmentStore } from "../environment-entries";
import { SettingsPage } from "../settings-ui";

const QUERY_KEY = ["getAccountWorkspaceSettings"];

/** The entries of the account around this (`useAccount`): the person's own, or a team's, which its members read by name and
 * only its admins change. */
export function SecretsSection({ id, description, empty, children }: { id?: string; description?: ReactNode; empty?: string; children?: ReactNode }) {
  const { api, client, key, team } = useAccount();
  const query = api.getAccountWorkspaceSettings.useQuery({ queryKey: key(QUERY_KEY), queryData: {} });
  const store = useMemo<EnvironmentStore>(
    () => ({
      save: (change) => client.saveAccountEnvironmentEntry({ body: change }),
      revoke: ({ id }) => client.revokeAccountEnvironmentEntry({ params: { id } }),
      remove: ({ id }) => client.deleteAccountEnvironmentEntry({ params: { id } }),
      reveal: async (id, abortSignal) => (await client.revealAccountEnvironmentValue({ params: { id }, abortSignal })).payload.value,
      refresh: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
    }),
    [client],
  );
  return (
    <EnvironmentEntries
      id={id}
      place="account"
      description={description}
      empty={empty}
      readOnly={!!team && team.role !== "admin"}
      entries={query.data?.status === 200 ? query.data.payload.entries : null}
      error={query.isError ? apiErrorMessage(query.error, `Could not load ${team ? `${team.name}'s` : "your"} secrets.`) : undefined}
      store={store}
      resumeKey="secrets:reveal"
    >
      {children}
    </EnvironmentEntries>
  );
}

export function SecretsPage() {
  const envListCmd = `${OTTI_COMMANDS.cli} account env list`;
  const secretsListCmd = `${OTTI_COMMANDS.cli} account secrets list`;

  return (
    <SettingsPage
      title="Secrets & variables"
      description="Secrets, environment variables, and files that every agent command on your workers receives. Secrets are hidden and masked in shell output; plain environment variables stay visible."
      docs={{ page: "platform/shell-environment", anchor: "secrets" }}
    >
      <SecretsSection>
        <div className="mt-4 min-w-0 space-y-2.5 rounded-lg border bg-muted/40 p-3.5 sm:p-4">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Terminal aria-hidden className="size-4 shrink-0 text-cyan-700 dark:text-cyan-400" />
              List names and lifetimes from the CLI
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Agents and scripts can list environment variables and protected files; secret values are never printed.
            </p>
          </div>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {[
              { cmd: envListCmd, sub: "Environment variable names, descriptions & lifetimes", label: "Copy env list command" },
              { cmd: secretsListCmd, sub: "Protected file variables, sizes & lifetimes", label: "Copy secrets list command" },
            ].map((item) => (
              <div key={item.cmd} className="flex min-w-0 items-center justify-between gap-2 rounded-md border bg-background px-3 py-2">
                <div className="min-w-0">
                  <code className="block truncate font-mono text-xs text-foreground">{item.cmd}</code>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{item.sub}</p>
                </div>
                <CopyButton text={item.cmd} variant="ghost" size="icon-sm" title={item.label} copiedTitle="Copied" className="shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </SecretsSection>
    </SettingsPage>
  );
}
