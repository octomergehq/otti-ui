/**
 * Settings → Secrets & variables: the account's environment variables, secrets and protected files, which every agent
 * command on the user's workers gets (src/app/settings/environment-entries.tsx).
 */
import { Terminal } from "lucide-react";
import { OTTI_COMMANDS } from "@ricsam/r5d-api/command-names";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { CopyButton } from "@/components/ui/copy-button";
import { EnvironmentEntries, type EnvironmentStore } from "../environment-entries";
import { SettingsPage } from "../settings-ui";

const QUERY_KEY = ["getAccountWorkspaceSettings"];
const store: EnvironmentStore = {
  save: (change) => client.saveAccountEnvironmentEntry({ body: change }),
  revoke: ({ id }) => client.revokeAccountEnvironmentEntry({ params: { id } }),
  remove: ({ id }) => client.deleteAccountEnvironmentEntry({ params: { id } }),
  reveal: async (id, abortSignal) => (await client.revealAccountEnvironmentValue({ params: { id }, abortSignal })).payload.value,
  refresh: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
};

export function SecretsPage() {
  const query = api.getAccountWorkspaceSettings.useQuery({ queryKey: QUERY_KEY, queryData: {} });
  const envListCmd = `${OTTI_COMMANDS.cli} account env list`;
  const secretsListCmd = `${OTTI_COMMANDS.cli} account secrets list`;

  return (
    <SettingsPage
      title="Secrets & variables"
      description="Secrets, environment variables, and files that every agent command on your workers receives. Secrets are hidden and masked in shell output; plain environment variables stay visible."
      docs={{ page: "platform/shell-environment", anchor: "secrets" }}
    >
      <EnvironmentEntries
        place="account"
        entries={query.data?.status === 200 ? query.data.payload.entries : null}
        error={query.isError ? apiErrorMessage(query.error, "Could not load your secrets.") : undefined}
        store={store}
        resumeKey="secrets:reveal"
      >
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
      </EnvironmentEntries>
    </SettingsPage>
  );
}
