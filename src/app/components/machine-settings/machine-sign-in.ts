/**
 * The sign-in a machine's client uses, for the machine settings
 * dialog: the device sign-in or API key that a worker, remote or browser
 * registered with, found through what Settings → CLI & API lists (`usedBy`),
 * and the calls that take its access away. Generic over the client it
 * concerns, a `MachineUse` (`{ kind, label, name? }`): the worker menu's
 * settings use it for workers and remotes, the browser menu's for browsers.
 * What taking access away does (`machineSignOutPlan`, `scopesWithout`, …) is
 * `@ricsam/r5d-api/credential-uses`, which `otti account browsers shutdown`
 * and `remove` and the server's removal of a worker or remote share.
 *
 * Settings only takes access away; a sign-in gains access through a sign-in
 * on the machine itself, which RaiseAccess shows.
 */
import { useState } from "react";
import { normalizeCredentialScopes, type CredentialScope } from "@ricsam/r5d-api/credential-scopes";
import { sameUse, type CredentialUse, type CredentialUseKind, type MachineUse, type SignInAccess } from "@ricsam/r5d-api/credential-uses";
import { client, queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";

/** What the texts call the clients of a sign-in, by kind and label; the label when it returns nothing. */
export type MachineNamer = (client: { kind: CredentialUseKind; label: string }) => string | null | undefined;

export type MachineSignIn = SignInAccess & {
  id: string;
  /** The machine's name for a device sign-in, the key's for an API key. */
  name: string;
  scopes: CredentialScope[];
  usedBy: CredentialUse[];
  createdAt: string;
  lastUsedAt: string | null;
  /** An enrollment's sign-in: the one worker label it connects. */
  workerLabel: string | null;
};

/** The lists Settings → CLI & API reads, shared with it. */
export const DEVICES_QUERY_KEY = ["authDeviceList"];
export const API_KEYS_QUERY_KEY = ["r5dctlAuthApiKeyList"];

/** What texts call `client`: `use`'s own `name` for `use`, else what `nameOf` says, else its label. */
export function displayName(use: MachineUse, nameOf?: MachineNamer) {
  return (client: { kind: CredentialUseKind; label: string }): string => (sameUse(client, use) ? use.name : undefined) ?? nameOf?.(client) ?? client.label;
}

/** The sign-in `use` registered with, from the device and API key lists; null while they load or when none lists it.
 * `refetchInterval`: read them again this often, to follow a sign-in that changes on the machine. The lists are read
 * again as the hook mounts, since another page may have cached them before the machine registered; `fresh` says
 * that both have been read since then, so that what they say about the machine (no sign-in naming it) is current. */
export function useMachineSignIn(use: MachineUse | null, { refetchInterval }: { refetchInterval?: number } = {}) {
  const [since] = useState(() => Date.now());
  const { api, key, team } = useAccount();
  const devices = api.authDeviceList.useQuery({ queryKey: key(DEVICES_QUERY_KEY), queryData: {}, enabled: !!use, refetchOnMount: "always", refetchInterval: use ? refetchInterval : undefined });
  // A team's workers sign in with enrollments alone: it has no API keys.
  const keys = api.r5dctlAuthApiKeyList.useQuery({ queryKey: key(API_KEYS_QUERY_KEY), queryData: {}, enabled: !!use && !team, refetchOnMount: "always", refetchInterval: use ? refetchInterval : undefined });
  const deviceList = devices.data?.status === 200 ? devices.data.payload.devices : null;
  const keyList = keys.data?.status === 200 ? keys.data.payload : null;
  let signIn: MachineSignIn | null = null;
  if (use) {
    const device = deviceList?.find((entry) => entry.usedBy.some((other) => sameUse(other, use)));
    const apiKey = device ? undefined : keyList?.find((entry) => entry.usedBy.some((other) => sameUse(other, use)));
    if (device)
      signIn = {
        id: device.id,
        type: "device",
        name: device.deviceName,
        scopes: normalizeCredentialScopes(device.scopes),
        usedBy: device.usedBy,
        createdAt: device.createdAt,
        lastUsedAt: device.lastUsedAt,
        workerLabel: device.workerLabel,
      };
    else if (apiKey)
      signIn = { id: apiKey.id, type: "api_key", name: apiKey.name, scopes: normalizeCredentialScopes(apiKey.scopes), usedBy: apiKey.usedBy, createdAt: apiKey.createdAt, lastUsedAt: apiKey.lastUsedAt, workerLabel: null };
  }
  const failed = devices.error ?? keys.error;
  return {
    signIn,
    loading: !!use && (devices.isPending || (!team && keys.isPending)),
    error: failed ? apiErrorMessage(failed, "Could not load your sign-ins.") : null,
    fresh: !!use && devices.dataUpdatedAt >= since && (!!team || keys.dataUpdatedAt >= since),
    refetch: () => Promise.all([devices.refetch(), ...(team ? [] : [keys.refetch()])]),
  };
}

/** Take access away: settings never add any. */
export async function narrowSignIn(signIn: MachineSignIn, scopes: readonly CredentialScope[]) {
  await client.r5dctlAuthCredentialUpdate({ params: { id: signIn.id }, body: { scopes: [...scopes] } });
}

/** Revoke the sign-in: everything on the machine that uses it signs out. */
export async function revokeSignIn(signIn: MachineSignIn) {
  if (signIn.type === "api_key") await client.r5dctlAuthApiKeyRevoke({ params: { id: signIn.id } });
  else await client.authDeviceRevoke({ params: { id: signIn.id } });
}

/** Refresh every list a sign-in change shows in. */
export function refreshMachineLists() {
  for (const queryKey of [DEVICES_QUERY_KEY, API_KEYS_QUERY_KEY, ["getUserWorkers"], ["getUserBrowser"], ["getUserBrowsers"]]) void queryClient.invalidateQueries({ queryKey });
}
