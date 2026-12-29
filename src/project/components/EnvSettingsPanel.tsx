import { useQuery } from "@tanstack/react-query";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { EnvironmentEntries, type EnvironmentEntry, type EnvironmentStore } from "@/app/settings/environment-entries";

const queryKey = (projectId: string) => ["getEnv", projectId];

/** A project's variables: a write names the variable and adds or replaces it, so the list is read again right before
 * one, and a variable that somebody added or deleted meanwhile isn't overwritten or brought back. */
function projectStore(projectId: string): EnvironmentStore {
  const params = { projectId };
  const saved = async (name: string) => (await client.getEnv({ params })).payload[name];
  const deleted = (name: string) => new Error(`${name} was deleted meanwhile. Add it again to save a value.`);
  return {
    save: async ({ id, name, kind: _kind, value, ...change }, opened) => {
      const existing = await saved(name);
      if (!id && existing) throw new Error(`This project has a variable called ${name} already.`);
      if (id && !existing) throw deleted(name);
      // A write names the description, also one that changed since the sheet opened and not in it.
      const description = existing && change.description === opened?.description ? existing.description : change.description;
      // Without a value the variable is only declared.
      await client.updateEnv({ params, body: { [name]: { ...change, description, ...(value === undefined ? {} : { value: value || null }) } } });
    },
    revoke: async ({ name }) => {
      const existing = await saved(name);
      if (!existing) throw deleted(name);
      await client.updateEnv({ params, body: { [name]: { description: existing.description, value: null } } });
    },
    remove: ({ name }) => client.deleteEnv({ params, body: { names: [name] } }),
    reveal: async (name, abortSignal) => (await client.revealProjectEnvValue({ params, body: { name }, abortSignal })).payload.value,
    refresh: () => queryClient.invalidateQueries({ queryKey: queryKey(projectId) }),
  };
}

/** The list, without the value of a secret: a sign-in of otti's, as the desktop app uses, is answered with it, and it
 * stays out of the page's cache. A secret's value is loaded when it is shown. */
async function projectEntries(projectId: string): Promise<EnvironmentEntry[]> {
  const { payload } = await client.getEnv({ params: { projectId } });
  return Object.entries(payload)
    .map(([name, { value, hidden, ...variable }]) => ({
      ...variable,
      id: name,
      name,
      kind: "env" as const,
      configured: value !== null || hidden === true,
      ...(variable.secret ? {} : { value }),
      setByAdministrator: false,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

/** A project's own secrets and variables. Agents and otti change them too, so what shows them reads them each time it opens. */
export const projectEnvironmentQuery = (projectId: string) => ({ queryKey: queryKey(projectId), queryFn: () => projectEntries(projectId), staleTime: 0 });

/** A project's Settings → Environment variables: the same list and sheet as Settings → Secrets & variables. */
export function EnvSettingsPanel({ projectId }: { projectId: string }) {
  const query = useQuery(projectEnvironmentQuery(projectId));
  return (
    <EnvironmentEntries
      place="project"
      entries={query.data ?? null}
      error={query.isError ? apiErrorMessage(query.error, "Could not load the project's variables.") : undefined}
      store={projectStore(projectId)}
      resumeKey="project-env"
    />
  );
}
