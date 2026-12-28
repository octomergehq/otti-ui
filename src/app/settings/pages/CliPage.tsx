/**
 * Settings → CLI & API: the r5dctl install and the terminal sign-in,
 * the devices it authorized and API keys for scripts, sorted by last
 * use with Revoke unused. One device sign-in per machine serves r5dctl,
 * r5d-worker and r5d-browser there. What it may do is chosen on
 * the approval page, from what the client asks for; a later auth login on the
 * machine adds to it in place, and Change access here takes some of it away.
 * API keys get the same choices. An enrollment's sign-in connects one
 * worker label: it shows that label, and its Change access only makes it
 * Remote (or, when it is Remote, revokes it). An agent host's sign-in (Otti
 * Connect's) lists like any device, with its access:
 * Agent host. A sign-in Otti Desktop started or added to reads "Otti Desktop
 * on <device>".
 */
import { useState } from "react";
import { KeyRound, Loader2, Plus } from "lucide-react";
import type { CommandNames } from "@ricsam/r5d-api/command-names";
import {
  AGENT_HOST_CLIENT,
  clientRequestedScopes,
  CREDENTIAL_CLIENT_LABELS,
  credentialAllows,
  describeCredentialScopes,
  DESKTOP_CLIENT,
  type CredentialScope,
} from "@ricsam/r5d-api/credential-scopes";
import { api, client } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { accessSelection, CredentialAccessChoices, resolveAccess, useGrantableScopes, type AccessSelection } from "@/app/components/CredentialAccessChoices";
import { CopyCommand, LoadingState, ResponsiveSheet, SettingsPage, SettingsSection, StatusBadge, TOUCH_BUTTON, useConfirm } from "../settings-ui";
import { BunPathNote, installCommandNames, signInCommand } from "../machines/client-info";
import { CredentialSection } from "../developer/CredentialSection";
import { ChangeAccessSheet, type AccessTarget } from "../developer/ChangeAccessSheet";
import { listUses, workingUses } from "../developer/credential-access";
import { PRODUCT_NAME } from "@/app/product-name";

type AuthorizedDevice = Awaited<ReturnType<typeof client.authDeviceList>>["payload"]["devices"][number];
type ApiKey = Awaited<ReturnType<typeof client.r5dctlAuthApiKeyList>>["payload"][number];
type CreatedApiKey = Awaited<ReturnType<typeof client.r5dctlAuthApiKeyCreate>>["payload"];

const DEVICES_QUERY_KEY = ["authDeviceList"];
const API_KEYS_QUERY_KEY = ["r5dctlAuthApiKeyList"];

/** Whether Otti Desktop started or added to this device's sign-in. */
const desktopSignIn = (device: AuthorizedDevice) => device.clients.includes(DESKTOP_CLIENT);
/** A device as the list names it: "Otti Desktop on <device>" for a desktop's sign-in, else the device's name. */
const deviceTitle = (device: AuthorizedDevice) => (desktopSignIn(device) ? `${CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]} on ${device.deviceName}` : device.deviceName);

/** Each client's sign-in, as its installed CLI runs it, and what it
 * asks for: the person approving sees it preselected. `auth` alone is the
 * worker's and the browser's `auth login`. `names` are the commands the
 * install gives the machine; a remote with secrets'
 * only where this server grants it (`offered`). */
function loginCommands(names: CommandNames, offered: readonly CredentialScope[]) {
  return [
    { command: signInCommand("cli", names), label: `${names.cli} login command`, scopes: clientRequestedScopes("r5dctl") },
    { command: signInCommand("browser", names), label: `${names.browser} login command`, scopes: clientRequestedScopes("r5d-browser") },
    { command: signInCommand("worker", names), label: "worker login command", scopes: clientRequestedScopes("r5d-worker") },
    { command: signInCommand("worker", names, true), label: "remote login command", scopes: clientRequestedScopes("r5d-worker", { remote: true }) },
    ...(offered.includes("remote:secrets")
      ? [{ command: signInCommand("worker", names, true, true), label: "remote with secrets login command", scopes: clientRequestedScopes("r5d-worker", { remote: true, secrets: true }) }]
      : []),
  ];
}

/** A key for scripts asks for what r5dctl needs unless its creator chooses otherwise. */
const API_KEY_DEFAULT_SCOPES = clientRequestedScopes("r5dctl");

/** The key's public part, which tells same-named keys apart; the secret never leaves the server. */
const publicPart = (key: ApiKey) => `${key.tokenFormat === "otti" ? "otti_" : "r5d_"}${key.publicId}_…`;

/** A sign-in or key whose token still has its earlier format while the server issues the current one. */
function EarlierFormatBadge({ apiKey }: { apiKey: boolean }) {
  return (
    <StatusBadge
      tone="warn"
      title={
        apiKey
          ? "This key still has its earlier format, which stops working at a later release. Create a new key for the script that uses it, then revoke this one."
          : "This sign-in still has its earlier format, which stops working at a later release. Its clients swap it for the current one by themselves when they next start."
      }
    >
      Earlier format
    </StatusBadge>
  );
}

function PublicId({ apiKey }: { apiKey: ApiKey }) {
  return (
    <code className="font-mono" title="The key's public ID. The rest of the key was shown once, when it was created.">
      {publicPart(apiKey)}
    </code>
  );
}

/** Create an API key in a sheet; the raw key is shown once, until the sheet closes. `cli`: the CLI's command. */
function CreateApiKeySheet({
  open,
  onOpenChange,
  existingNames,
  onCreated,
  cli,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingNames: ReadonlySet<string>;
  onCreated: () => Promise<unknown>;
  cli: string;
}) {
  const [name, setName] = useState("");
  const [selection, setSelection] = useState<AccessSelection>(() => accessSelection(API_KEY_DEFAULT_SCOPES));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  // What this server grants: Remote with secrets only once its database takes it.
  const offered = useGrantableScopes();
  const trimmed = name.trim();
  const duplicate = !created && trimmed !== "" && existingNames.has(trimmed);
  const scopes = resolveAccess(selection, { offered }).scopes;

  const close = (next: boolean) => {
    if (!next) {
      // Closing forgets the raw key: it cannot be shown again.
      setName("");
      setSelection(accessSelection(API_KEY_DEFAULT_SCOPES));
      setError(null);
      setCreated(null);
    }
    onOpenChange(next);
  };

  const create = async () => {
    if (!trimmed || !scopes.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { payload } = await client.r5dctlAuthApiKeyCreate({ body: { name: trimmed, scopes } });
      setCreated(payload);
      setName("");
      await onCreated().catch(() => undefined);
    } catch (cause) {
      // Refused for want of a recent sign-in (its 2 hours ran out while the sheet was open): "Confirm it's you" asks.
      if (isRecentSignInRefusal(apiErrorCode(cause))) askForRecentSignIn({ what: "create an API key", resume: "cli:create-api-key" });
      else setError(apiErrorMessage(cause, "Failed to create the API key."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={close}
      title={created ? "API key created" : "Create API key"}
      description={created ? "Copy this key now. You will not be able to see it again." : "A long-lived credential for scripts and automation, with the access you choose."}
      dismissible={!busy}
      footer={
        created ? (
          <Button type="button" className={TOUCH_BUTTON} onClick={() => close(false)}>
            Done
          </Button>
        ) : (
          <>
            <Button type="button" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-api-key-form" className={TOUCH_BUTTON} disabled={!trimmed || !scopes.length || busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Create API key
            </Button>
          </>
        )
      }
    >
      {created ? (
        <div className="space-y-3">
          <CopyCommand command={created.apiKey} label="API key" />
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <KeyRound aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 break-words">
              {created.name} · allows {describeCredentialScopes(created.scopes)}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">Set it as OTTI_API_KEY, or pass it to {cli} with --api-key.</p>
        </div>
      ) : (
        <form
          id="create-api-key-form"
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="r5dctl-api-key-name">Name</Label>
            <Input
              id="r5dctl-api-key-name"
              autoFocus
              value={name}
              maxLength={100}
              autoComplete="off"
              placeholder="deploy script"
              disabled={busy}
              aria-describedby="r5dctl-api-key-name-help"
              onChange={(event) => setName(event.target.value)}
            />
            <p id="r5dctl-api-key-name-help" className="text-xs text-muted-foreground">
              {duplicate
                ? `You already have a key named “${trimmed}”. Its public ID tells them apart.`
                : "A name to recognize the key by, such as the script that uses it."}
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">What the key may do</p>
            <CredentialAccessChoices
              legend="What the key may do"
              selection={selection}
              onChange={setSelection}
              offered={offered}
              disabled={busy}
              fullWarning="Whoever holds this key can do everything you can. Only a new key, sign-in or person waits for your approval."
            />
            <p className="text-xs text-muted-foreground">
              {scopes.length ? `The key will allow ${describeCredentialScopes(scopes)}. Its access can be narrowed later, never widened.` : "Choose at least one."}
            </p>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </ResponsiveSheet>
  );
}

export function CliPage() {
  const devicesQuery = api.authDeviceList.useQuery({ queryKey: DEVICES_QUERY_KEY, queryData: {} });
  const apiKeysQuery = api.r5dctlAuthApiKeyList.useQuery({ queryKey: API_KEYS_QUERY_KEY, queryData: {} });
  // The r5dctl install's pinned version and registry come with the workers.
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {} });
  const workersPayload = workersQuery.data?.status === 200 ? workersQuery.data.payload : null;
  const r5dctlInstall = workersPayload?.r5dctlInstallCommand ?? null;
  // The commands the install gives a machine.
  const names = installCommandNames(workersPayload);
  const offered = useGrantableScopes();
  const logins = loginCommands(names, offered);
  const devices = devicesQuery.data?.status === 200 ? devicesQuery.data.payload.devices : undefined;
  const apiKeys = apiKeysQuery.data?.status === 200 ? apiKeysQuery.data.payload : undefined;
  const [creating, setCreating] = useState(false);
  // Making a key takes a recent sign-in: "Confirm it's you" first, and back here the sheet opens.
  const guard = useRecentSignInGuard();
  const startCreating = () => {
    if (guard({ what: "create an API key", resume: "cli:create-api-key" })) setCreating(true);
  };
  useResumeAfterRecentSignIn("cli:create-api-key", () => setCreating(true));
  const [changing, setChanging] = useState<AccessTarget | null>(null);
  const { confirm, dialog } = useConfirm();
  const approvalHost = typeof window === "undefined" ? "" : window.location.host;

  /** Change access of an enrollment's sign-in: it connects one worker
   * label, so the sheet's choices don't apply. Full access and Remote with
   * secrets can only become Remote, which connects that label as a restricted
   * remote; a Remote enrollment can only be revoked. */
  const changeEnrollmentAccess = async (device: AuthorizedDevice) => {
    const label = device.workerLabel ?? "";
    const full = device.scopes.includes("full");
    const secrets = !full && credentialAllows(device.scopes, "remote:secrets");
    const confirmed = await confirm(
      full
        ? {
            title: `Make the enrollment of ${label} Remote?`,
            description: (
              <>
                <p>
                  This sign-in is an enrollment: it connects only {label}, with Full access for that worker only. Its access can only become Remote: then it connects{" "}
                  {label} only as a remote, which receives none of your secrets.
                </p>
                {workingUses(device).length ? <p>This disconnects {listUses(workingUses(device))}; on that machine, start it again with --remote.</p> : null}
                <p>To change it in any other way, revoke it and create a new enrollment token in Settings → Workers.</p>
              </>
            ),
            confirmLabel: "Make it Remote",
            destructive: true,
          }
        : secrets
          ? {
              title: `Take your secrets away from ${label}?`,
              description: (
                <>
                  <p>
                    This sign-in is an enrollment: it connects only the remote {label}, whose commands get your secrets. It can only become Remote: commands
                    started there from now on run without any of your secrets and git access. Commands already running keep the environment they started with.
                  </p>
                  <p>To change it in any other way, revoke it and create a new enrollment token in Settings → Workers.</p>
                </>
              ),
              confirmLabel: "Make it restricted",
              destructive: true,
            }
          : {
              title: `The enrollment of ${label} has Remote access`,
              description: (
                <>
                  <p>It connects only the remote {label}, which receives none of your secrets: no access is left to take away.</p>
                  <p>To disconnect it, revoke this sign-in. To connect {label} otherwise, create a new enrollment token in Settings → Workers.</p>
                </>
              ),
              confirmLabel: "Revoke sign-in",
              destructive: true,
            },
    );
    if (!confirmed) return;
    try {
      if (full || secrets) await client.r5dctlAuthCredentialUpdate({ params: { id: device.id }, body: { scopes: ["remote"] } });
      else await client.authDeviceRevoke({ params: { id: device.id } });
      toast(full ? `The enrollment of ${label} is now Remote` : secrets ? `${label} no longer gets your secrets` : `Revoked the sign-in of ${device.deviceName}`);
    } catch (cause) {
      toast.error(full || secrets ? "Could not change its access" : "Could not revoke it", apiErrorMessage(cause, "Try again."));
    } finally {
      await devicesQuery.refetch();
    }
  };

  return (
    <SettingsPage
      title="CLI & API"
      description="Sign in from a terminal, or create API keys for scripts and automation. Each sign-in and key can do only what you allow."
      docs={{ page: "cli/otti" }}
    >
      <SettingsSection
        title="Terminal login"
        description={`Install ${names.cli}, then sign in from a terminal and approve the short code at ${approvalHost}/auth. You choose there what the sign-in may do; each client asks for what it needs.`}
      >
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm font-medium text-foreground">Install {names.cli}</p>
          {r5dctlInstall ? (
            <CopyCommand command={r5dctlInstall} label={`${names.cli} install command`} />
          ) : workersQuery.isError ? (
            <p className="text-xs text-destructive">{apiErrorMessage(workersQuery.error, "Could not load this environment’s CLI version.")}</p>
          ) : (
            <LoadingState label="Loading this environment’s CLI version…" />
          )}
          <p className="text-xs text-muted-foreground">It needs Bun 1.3+ to install and Node.js 18+ to run.</p>
          <BunPathNote command={names.cli} />
        </div>
        <ul className="min-w-0 space-y-2">
          {logins.map((login) => (
            <li key={login.label} className="grid min-w-0 gap-1 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-center sm:gap-3">
              <CopyCommand command={login.command} label={login.label} />
              <span className="text-xs text-muted-foreground">Asks for {describeCredentialScopes(login.scopes)}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          A machine has one sign-in, shared by its {PRODUCT_NAME} clients. A later sign-in there adds what it asks for to that sign-in, and the other clients keep
          working. {names.worker} and {names.browser} install with the commands under Workers and Browser.
        </p>
      </SettingsSection>

      <CredentialSection<AuthorizedDevice>
        title="Authorized devices"
        description={`Each sign-in can do only what you allowed when you approved it. Change access takes some of it away; revoking signs out every ${PRODUCT_NAME} client on that device.`}
        items={devices}
        loading={devicesQuery.isLoading}
        error={devicesQuery.isError ? apiErrorMessage(devicesQuery.error, "Failed to load authorized devices.") : null}
        onRetry={() => void devicesQuery.refetch()}
        noun={{ one: "device", many: "devices" }}
        createdVerb="authorized"
        consequence="Their active connections close immediately, workers and browsers included."
        nameOf={(device) => deviceTitle(device)}
        searchText={(device) => `${deviceTitle(device)}${device.workerLabel ? ` ${device.workerLabel}` : ""}`}
        // An enrollment token's sign-in connects only its worker label.
        badgesOf={(device) =>
          device.workerLabel || device.earlierFormat ? (
            <>
              {device.workerLabel ? (
                <StatusBadge tone="info" title={`Enrolled with a one-time token: this sign-in connects only ${device.workerLabel}, and ${names.cli} can't use it.`}>
                  Only {device.workerLabel}
                </StatusBadge>
              ) : null}
              {device.earlierFormat ? <EarlierFormatBadge apiKey={false} /> : null}
            </>
          ) : null
        }
        empty="No authorized devices yet."
        confirmRevoke={(device) => ({
          title: `Revoke access for ${deviceTitle(device)}?`,
          description: (
            <>
              <p>Every {PRODUCT_NAME} client on it is signed out, and its active connections close immediately.</p>
              {workingUses(device).length ? <p>This disconnects {listUses(workingUses(device))}.</p> : null}
              <p>
                {device.scopes.includes("agents")
                  ? `To connect it as an agent host again, start ${CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]} there and approve its sign-in.`
                  : desktopSignIn(device)
                    ? `To use ${PRODUCT_NAME} there again, sign in to ${CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]} there again, or run auth login.`
                    : `To use ${PRODUCT_NAME} there again, sign in there again: run auth login, or sign in to the ${PRODUCT_NAME} app on that phone.`}
              </p>
            </>
          ),
          confirmLabel: "Revoke device",
          destructive: true,
        })}
        revoke={(device) => client.authDeviceRevoke({ params: { id: device.id } })}
        onChangeAccess={(device) =>
          device.workerLabel
            ? void changeEnrollmentAccess(device)
            : setChanging({ id: device.id, name: deviceTitle(device), type: "device", scopes: device.scopes, usedBy: device.usedBy })
        }
        refetch={() => devicesQuery.refetch()}
        confirm={confirm}
      />

      <CredentialSection<ApiKey>
        title="API keys"
        description="Long-lived credentials for scripts, each with the access chosen when it was created. The raw key is shown only once."
        docs={{ page: "cli/otti", anchor: "automation-and-api-keys" }}
        actions={
          <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={!apiKeys} onClick={startCreating}>
            <Plus className="size-4" />
            Create API key
          </Button>
        }
        items={apiKeys}
        loading={apiKeysQuery.isLoading}
        error={apiKeysQuery.isError ? apiErrorMessage(apiKeysQuery.error, "Failed to load API keys.") : null}
        onRetry={() => void apiKeysQuery.refetch()}
        noun={{ one: "API key", many: "API keys" }}
        createdVerb="created"
        consequence="Scripts that use them stop working immediately."
        nameOf={(key) => key.name}
        detailOf={(key) => <PublicId apiKey={key} />}
        badgesOf={(key) => (key.earlierFormat ? <EarlierFormatBadge apiKey /> : null)}
        searchText={(key) => `${key.name} ${key.publicId}`}
        empty={`No ${names.cli} API keys yet.`}
        confirmRevoke={(key) => ({
          title: `Revoke the API key ${key.name}?`,
          description: (
            <>
              <p>
                Scripts that use <code className="break-all font-mono">{publicPart(key)}</code> stop working immediately.
              </p>
              {workingUses(key).length ? <p>This disconnects {listUses(workingUses(key))}.</p> : null}
              <p>This cannot be undone.</p>
            </>
          ),
          confirmLabel: "Revoke API key",
          destructive: true,
        })}
        revoke={(key) => client.r5dctlAuthApiKeyRevoke({ params: { id: key.id } })}
        onChangeAccess={(key) => setChanging({ id: key.id, name: key.name, type: "api_key", scopes: key.scopes, usedBy: key.usedBy })}
        refetch={() => apiKeysQuery.refetch()}
        confirm={confirm}
      />

      <CreateApiKeySheet
        open={creating}
        onOpenChange={setCreating}
        existingNames={new Set((apiKeys ?? []).map((key) => key.name))}
        onCreated={() => apiKeysQuery.refetch()}
        cli={names.cli}
      />
      <ChangeAccessSheet
        target={changing}
        onClose={() => setChanging(null)}
        onSaved={(target) => (target.type === "api_key" ? apiKeysQuery.refetch() : devicesQuery.refetch())}
      />
      {dialog}
    </SettingsPage>
  );
}
