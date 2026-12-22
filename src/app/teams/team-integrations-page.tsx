import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, KeyRound, Loader2, Plug, RefreshCw, Send, Trash2, Webhook, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { DataTable, type DataTableColumn, type DataTableFilterField } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { TeamPageFrame } from "@/app/team-list/TeamPageFrame";
import { useTeamTabCounts } from "@/app/team-list/team-list-data";
import { TEAM_API_KEY_NAME_MAX_LENGTH, TEAM_WEBHOOK_SECRET_MIN_LENGTH, TEAM_WEBHOOK_SIGNATURE_HEADER } from "../../../shared/team-integrations";
import { TeamNotFound } from "./team-page";
import { relativeTime } from "./team-ui";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { PRODUCT_NAME } from "@/app/product-name";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";

/**
 * `/t/<team>/integrations`: the team page's Integrations tab: the team's API
 * keys and webhooks, and the webhook delivery log. Admins manage them; members
 * see how integrations connect.
 */
export function TeamIntegrationsPage({ team }: { team: string }) {
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return <Integrations team={team} />;
}

type Secret = { title: string; description: string; value: string };

function Integrations({ team }: { team: string }) {
  const teamQuery = api.getTeam.useQuery({ queryKey: ["getTeam", team], queryData: { params: { team } }, retry: false });
  const tabs = useTeamTabCounts(team);
  const [secret, setSecret] = useState<Secret | null>(null);
  if (teamQuery.isLoading) return <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>;
  if (teamQuery.error || teamQuery.data?.status !== 200) return <TeamNotFound />;
  const view = teamQuery.data.payload.team;
  const admin = view.role === "admin";
  const origin = window.location.origin;
  return (
    <TeamPageFrame team={view} members={teamQuery.data.payload.members} tabs={tabs} current="integrations">
      <div className="space-y-8">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Issue trackers and other tools follow the work shared with {view.name} through a team API key, the event feed and webhooks. They read
          exactly what a member reads and can never act: every change answers 403.
        </p>

        <section aria-labelledby="connect-heading" className="space-y-2 rounded-lg border bg-muted/20 p-4">
          <h2 id="connect-heading" className="flex items-center gap-2 text-sm font-medium"><Plug className="h-4 w-4" />Connect a tracker</h2>
          <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">Read API</dt>
            <dd className="min-w-0"><Code value={`${origin}/api/v1/teams/${view.slug}/sessions`} /></dd>
            <dt className="text-muted-foreground">Event feed</dt>
            <dd className="min-w-0"><Code value={`${origin}/api/v1/teams/${view.slug}/events?after=<cursor>&wait=30`} /></dd>
            <dt className="text-muted-foreground">Authorization</dt>
            <dd className="min-w-0"><code className="rounded bg-muted px-1.5 py-0.5 text-xs">Authorization: Bearer otti_team_…</code></dd>
          </dl>
          <p className="text-xs text-muted-foreground">
            The TypeScript client <code className="rounded bg-muted px-1 text-[11px]">@octomerge/api</code> wraps them as <code className="rounded bg-muted px-1 text-[11px]">client.teams.*</code>.
            Events are <code className="rounded bg-muted px-1 text-[11px]">session.shared</code>, <code className="rounded bg-muted px-1 text-[11px]">share.revoked</code>,{" "}
            <code className="rounded bg-muted px-1 text-[11px]">session.status</code>, <code className="rounded bg-muted px-1 text-[11px]">session.updated</code> (new work items or a new name),{" "}
            <code className="rounded bg-muted px-1 text-[11px]">branch.review_request</code>, and <code className="rounded bg-muted px-1 text-[11px]">branch.archived</code> and{" "}
            <code className="rounded bg-muted px-1 text-[11px]">branch.unarchived</code> (a branch archived for the team, and back), delivered at least once.
          </p>
        </section>

        {admin ? (
          <>
            <ApiKeys team={view.slug} onSecret={setSecret} />
            <Webhooks team={view.slug} onSecret={setSecret} />
          </>
        ) : (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Only the team's admins create API keys and webhooks and read the delivery log.</p>
        )}
      </div>

      <Dialog open={secret !== null} onOpenChange={(open) => !open && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{secret?.title}</DialogTitle>
            <DialogDescription>{secret?.description}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-2">
            <code className="min-w-0 flex-1 break-all font-mono text-xs" data-testid="one-time-secret">{secret?.value}</code>
            {secret ? <CopyButton text={secret.value} variant="ghost" size="icon" title="Copy" /> : null}
          </div>
          <p className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            It is shown only now. Store it in the integration's secret configuration.
          </p>
          <div className="flex justify-end"><Button onClick={() => setSecret(null)}>Done</Button></div>
        </DialogContent>
      </Dialog>
    </TeamPageFrame>
  );
}

function Code({ value }: { value: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <code className="min-w-0 truncate rounded bg-muted px-1.5 py-0.5 text-xs" title={value}>{value}</code>
      <CopyButton text={value} variant="ghost" size="icon" className="size-6 shrink-0" iconClassName="size-3" title="Copy" />
    </span>
  );
}

function useRun() {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, action: () => Promise<unknown>) => {
    setPending(key);
    setError(null);
    try {
      await action();
    } catch (cause) {
      // Refused for want of a recent sign-in: "Confirm it's you" asks, and the section says nothing more.
      if (!isRecentSignInRefusal(apiErrorCode(cause))) setError(apiErrorMessage(cause, "That didn't work."));
    } finally {
      setPending(null);
    }
  };
  return { pending, error, run };
}

function Section({ id, icon, title, description, error, children }: { id: string; icon: ReactNode; title: string; description: ReactNode; error: string | null; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div>
        <h2 id={id} className="flex items-center gap-2 text-sm font-medium">{icon}{title}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      {children}
    </section>
  );
}

function ApiKeys({ team, onSecret }: { team: string; onSecret: (secret: Secret) => void }) {
  const keysQuery = api.listTeamApiKeys.useQuery({ queryKey: ["listTeamApiKeys", team], queryData: { params: { team } }, retry: false });
  const { pending, error, run } = useRun();
  const [name, setName] = useState("");
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(null);
  const keys = keysQuery.data?.status === 200 ? keysQuery.data.payload.keys : [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["listTeamApiKeys", team] });
  // Making a key takes a recent sign-in: "Confirm it's you" first, and back here the key is made (`resume`).
  const guard = useRecentSignInGuard();
  const create = (keyName: string) => {
    const resume = `team-api-key:${keyName}`;
    if (!guard({ what: "create a team API key", resume })) return;
    void run("create", async () => {
      try {
        const { payload } = await client.createTeamApiKey({ params: { team }, body: { name: keyName } });
        setName("");
        await refresh();
        onSecret({ title: `API key ${payload.key.name}`, description: "Use it as a bearer token: Authorization: Bearer <key>.", value: payload.token });
      } catch (cause) {
        if (!isRecentSignInRefusal(apiErrorCode(cause))) throw cause;
        askForRecentSignIn({ what: "create a team API key", resume });
      }
    });
  };
  useResumeAfterRecentSignIn("team-api-key", (keyName) => {
    if (!keyName) return;
    setName(keyName);
    create(keyName);
  });
  return (
    <Section
      id="api-keys-heading"
      icon={<KeyRound className="h-4 w-4" />}
      title="API keys"
      description={<>A key reads what is shared with the team (scope <code className="rounded bg-muted px-1 text-[11px]">team:read</code>) and nothing else. Revoking it stops it at once.</>}
      error={error}
    >
      <form
        className="flex flex-wrap items-end gap-2 rounded-lg border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          create(name.trim());
        }}
      >
        <label className="grid min-w-56 flex-1 gap-1.5 text-xs font-medium">
          Name
          <Input
            value={name}
            maxLength={TEAM_API_KEY_NAME_MAX_LENGTH}
            onChange={(event) => setName(event.target.value)}
            placeholder="Threadline, a CI job…"
          />
        </label>
        <Button type="submit" disabled={!name.trim() || pending !== null}>
          {pending === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
          Create key
        </Button>
      </form>
      {keysQuery.isLoading ? null : keys.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No API keys yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {keys.map((key) => (
            <li key={key.id} className="flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{key.name}</span>
                <span className="block break-words text-xs text-muted-foreground">
                  <code className="break-all">{key.prefix}_…</code> · created {relativeTime(key.createdAt)}{key.createdBy ? ` by ${key.createdBy.name}` : ""} ·{" "}
                  {key.lastUsedAt ? <>last used <time dateTime={key.lastUsedAt} title={new Date(key.lastUsedAt).toLocaleString()}>{relativeTime(key.lastUsedAt)}</time></> : "never used"}
                </span>
              </span>
              <Button variant="ghost" size="sm" disabled={pending !== null} onClick={() => setRevoking({ id: key.id, name: key.name })}>
                <X className="h-4 w-4" />
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke {revoking?.name}?</DialogTitle>
            <DialogDescription>Integrations that use it stop reading the team's work at once. This can't be undone.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRevoking(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                const target = revoking!;
                setRevoking(null);
                void run(`revoke:${target.id}`, async () => {
                  await client.revokeTeamApiKey({ params: { team, keyId: target.id } });
                  await refresh();
                });
              }}
            >
              Revoke key
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

type Delivery = {
  id: string;
  event: { id: string; type: string; sequence: number };
  status: "pending" | "delivering" | "delivered" | "failed";
  attempts: number;
  maxAttempts: number;
  responseStatus: number | null;
  error: string | null;
  nextAttemptAt: string | null;
  lastAttemptAt: string | null;
  createdAt: string;
  attemptLog: Array<{ at: string; status: number | null; error: string | null; durationMs: number }>;
};

function Webhooks({ team, onSecret }: { team: string; onSecret: (secret: Secret) => void }) {
  const hooksQuery = api.listTeamWebhooks.useQuery({ queryKey: ["listTeamWebhooks", team], queryData: { params: { team } }, retry: false, refetchInterval: 15_000 });
  const { pending, error, run } = useRun();
  const [url, setUrl] = useState("");
  const [ownSecret, setOwnSecret] = useState("");
  const [deleting, setDeleting] = useState<{ id: string; url: string } | null>(null);
  const [tested, setTested] = useState<Record<string, { delivered: boolean; text: string }>>({});
  const [open, setOpen] = useState<string | null>(null);
  const hooks = hooksQuery.data?.status === 200 ? hooksQuery.data.payload.webhooks : [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["listTeamWebhooks", team] });
  // Internal hosts an administrator allows may receive webhooks too.
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const internalHosts = settings.data?.status === 200 && settings.data.payload.installation.internalHosts;
  // Adding a webhook, or giving one another secret, takes a recent sign-in: "Confirm it's you" first. Back here a new
  // webhook without a secret of the person's own is added (`resume`); a secret they typed is never kept for that.
  const guard = useRecentSignInGuard();
  const add = (address: string, secret: string) => {
    if (!guard({ what: "add a webhook", ...(secret ? {} : { resume: `team-webhook:${address}` }) })) return;
    void run("create", async () => {
      const { payload } = await client.createTeamWebhook({ params: { team }, body: { url: address, ...(secret ? { secret } : {}) } });
      setUrl("");
      setOwnSecret("");
      await refresh();
      if (payload.secret) onSecret({ title: "Webhook secret", description: `${PRODUCT_NAME} signs deliveries to ${payload.webhook.url} with this secret.`, value: payload.secret });
    });
  };
  useResumeAfterRecentSignIn("team-webhook", (address) => {
    if (!address) return;
    setUrl(address);
    add(address, "");
  });
  return (
    <Section
      id="webhooks-heading"
      icon={<Webhook className="h-4 w-4" />}
      title="Webhooks"
      description={
        <>
          Every event is POSTed as JSON to each webhook, signed in <code className="rounded bg-muted px-1 text-[11px]">{TEAM_WEBHOOK_SIGNATURE_HEADER}</code> with
          an HMAC-SHA256 of the body. A delivery that fails is retried for about eleven hours, then given up.
        </>
      }
      error={error}
    >
      <form
        className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (!url.trim()) return;
          add(url.trim(), ownSecret);
        }}
      >
        <label className="grid gap-1.5 text-xs font-medium">
          Payload URL
          <Input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://tracker.example.com/octomerge/webhook" inputMode="url" />
        </label>
        <label className="grid gap-1.5 text-xs font-medium">
          Secret (optional)
          <Input value={ownSecret} type="password" autoComplete="new-password" onChange={(event) => setOwnSecret(event.target.value)} placeholder="Generated if empty" />
        </label>
        <Button type="submit" disabled={!url.trim() || (ownSecret.length > 0 && ownSecret.length < TEAM_WEBHOOK_SECRET_MIN_LENGTH) || pending !== null}>
          {pending === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Webhook className="h-4 w-4" />}
          Add webhook
        </Button>
        <p className="text-xs text-muted-foreground sm:col-span-3">
          {internalHosts ? "HTTPS URLs on a public host or one of this installation's internal hosts." : "Public HTTPS URLs only."} A secret you choose has at least {TEAM_WEBHOOK_SECRET_MIN_LENGTH} characters; without one, {PRODUCT_NAME} generates it and shows it once.
        </p>
      </form>
      {hooksQuery.isLoading ? null : hooks.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No webhooks yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {hooks.map((hook) => (
            <li key={hook.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  aria-expanded={open === hook.id}
                  onClick={() => setOpen(open === hook.id ? null : hook.id)}
                >
                  {open === hook.id ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-sm">{hook.url}</span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {hook.active ? "Active" : "Disabled"} · added {relativeTime(hook.createdAt)}{hook.createdBy ? ` by ${hook.createdBy.name}` : ""}
                      {hook.lastDelivery ? <> · last delivery {deliveryStatusLabel(hook.lastDelivery.status)}{hook.lastDelivery.responseStatus ? ` (${hook.lastDelivery.responseStatus})` : ""} {relativeTime(hook.lastDelivery.at)}</> : " · no deliveries yet"}
                    </span>
                  </span>
                </button>
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending !== null}
                    onClick={() => void run(`test:${hook.id}`, async () => {
                      const { payload } = await client.testTeamWebhook({ params: { team, webhookId: hook.id } });
                      setTested((current) => ({ ...current, [hook.id]: { delivered: payload.delivered, text: payload.delivered ? `Ping delivered (${payload.responseStatus}, ${payload.durationMs} ms)` : `Ping failed: ${payload.error}` } }));
                    })}
                  >
                    {pending === `test:${hook.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send ping
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending !== null}
                    onClick={() => void run(`toggle:${hook.id}`, async () => {
                      await client.updateTeamWebhook({ params: { team, webhookId: hook.id }, body: { active: !hook.active } });
                      await refresh();
                    })}
                  >
                    {hook.active ? "Disable" : "Enable"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending !== null}
                    onClick={() => {
                      if (!guard({ what: "change this webhook" })) return;
                      void run(`rotate:${hook.id}`, async () => {
                        const { payload } = await client.updateTeamWebhook({ params: { team, webhookId: hook.id }, body: { secret: "generate" } });
                        if (payload.secret) onSecret({ title: "New webhook secret", description: `Deliveries to ${hook.url} are signed with this secret from now on.`, value: payload.secret });
                      });
                    }}
                  >
                    New secret
                  </Button>
                  <Button variant="ghost" size="sm" className="text-destructive" disabled={pending !== null} onClick={() => setDeleting({ id: hook.id, url: hook.url })}>
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </Button>
                </div>
              </div>
              {tested[hook.id] ? (
                <p className={cn("flex items-center gap-1.5 text-xs", tested[hook.id]!.delivered ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
                  {tested[hook.id]!.delivered ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                  {tested[hook.id]!.text}
                </p>
              ) : null}
              {open === hook.id ? <DeliveryLog team={team} webhookId={hook.id} /> : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={deleting !== null} onOpenChange={(value) => !value && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this webhook?</DialogTitle>
            <DialogDescription>{deleting?.url} gets no more deliveries, and its delivery log goes with it.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                const target = deleting!;
                setDeleting(null);
                void run(`delete:${target.id}`, async () => {
                  await client.deleteTeamWebhook({ params: { team, webhookId: target.id } });
                  await refresh();
                });
              }}
            >
              Delete webhook
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

function deliveryStatusLabel(status: Delivery["status"]) {
  return status === "delivered" ? "delivered" : status === "failed" ? "failed" : status === "delivering" ? "sending" : "pending";
}

/** The webhook's latest deliveries: event, outcome, attempts and the next retry. */
function DeliveryLog({ team, webhookId }: { team: string; webhookId: string }) {
  const deliveriesQuery = api.listTeamWebhookDeliveries.useQuery({
    queryKey: ["listTeamWebhookDeliveries", team, webhookId],
    queryData: { params: { team, webhookId }, query: { limit: 50 } },
    retry: false,
    refetchInterval: 5_000,
  });
  const { pending, error, run } = useRun();
  const [attemptsOf, setAttemptsOf] = useState<string | null>(null);
  const deliveries: Delivery[] = useMemo(
    () => (deliveriesQuery.data?.status === 200 ? deliveriesQuery.data.payload.deliveries : []),
    [deliveriesQuery.data],
  );

  const columns = useMemo<readonly DataTableColumn<Delivery>[]>(
    () => [
      {
        id: "event",
        label: "Event",
        className: "flex min-w-0 flex-1 items-center gap-1 py-1",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (delivery) => `${delivery.event.type} #${delivery.event.sequence}`,
        render: (delivery) => (
          <span className="truncate">
            <span className="font-mono">{delivery.event.type}</span>
            <span className="ml-1 text-muted-foreground">#{delivery.event.sequence}</span>
          </span>
        ),
      },
      {
        id: "status",
        label: "Status",
        className: "flex w-[84px] shrink-0 items-center",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (delivery) => (delivery.status === "pending" && delivery.attempts > 0 ? "retrying" : deliveryStatusLabel(delivery.status)),
        render: (delivery) => (
          <span
            className={cn(
              "rounded px-1.5 py-0.5 font-medium",
              delivery.status === "delivered"
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : delivery.status === "failed"
                  ? "bg-destructive/10 text-destructive"
                  : "bg-amber-500/10 text-amber-700 dark:text-amber-400",
            )}
          >
            {delivery.status === "pending" && delivery.attempts > 0 ? "retrying" : deliveryStatusLabel(delivery.status)}
          </span>
        ),
      },
      {
        id: "attempts",
        label: "Attempts",
        className: "hidden w-[72px] shrink-0 items-center tabular-nums @min-[36rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (delivery) => delivery.attempts,
        render: (delivery) =>
          delivery.attemptLog.length ? (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-0.5 underline decoration-dotted underline-offset-2 hover:text-foreground"
              aria-expanded={attemptsOf === delivery.id}
              title="Show every attempt"
              onClick={() => setAttemptsOf(attemptsOf === delivery.id ? null : delivery.id)}
            >
              {delivery.attempts}/{delivery.maxAttempts}
              {attemptsOf === delivery.id ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            </button>
          ) : (
            `${delivery.attempts}/${delivery.maxAttempts}`
          ),
      },
      {
        id: "response",
        label: "Response",
        className: "hidden w-[160px] shrink-0 items-center @min-[44rem]/table:flex",
        sortable: true,
        defaultDirection: "asc",
        sortValue: (delivery) => delivery.responseStatus ?? null,
        render: (delivery) => (
          <span className="truncate" title={delivery.error ?? undefined}>
            {delivery.responseStatus ?? "–"}
            {delivery.error && delivery.status !== "delivered" ? ` · ${delivery.error}` : ""}
          </span>
        ),
      },
      {
        id: "when",
        label: "When",
        align: "right",
        className: "hidden w-[136px] shrink-0 items-center justify-end @min-[32rem]/table:flex",
        sortable: true,
        defaultDirection: "desc",
        sortValue: (delivery) => Date.parse(delivery.lastAttemptAt ?? delivery.createdAt),
        render: (delivery) => (
          <span className="truncate tabular-nums text-muted-foreground">
            {relativeTime(delivery.lastAttemptAt ?? delivery.createdAt)}
            {delivery.status === "pending" && delivery.nextAttemptAt && delivery.attempts > 0
              ? ` · next ${new Date(delivery.nextAttemptAt).toLocaleTimeString()}`
              : ""}
          </span>
        ),
      },
      {
        id: "actions",
        label: "Actions",
        srOnlyLabel: true,
        align: "right",
        className: "flex w-[80px] shrink-0 items-center justify-end",
        render: (delivery) =>
          delivery.status === "failed" || delivery.status === "delivered" ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={pending !== null}
              onClick={() =>
                void run(`redeliver:${delivery.id}`, async () => {
                  await client.redeliverTeamWebhookDelivery({ params: { team, webhookId, deliveryId: delivery.id } });
                  await deliveriesQuery.refetch();
                })
              }
            >
              Redeliver
            </Button>
          ) : null,
      },
    ],
    [attemptsOf, pending, run, team, webhookId, deliveriesQuery],
  );

  const filters = useMemo<readonly DataTableFilterField<Delivery>[]>(
    () => [
      {
        id: "status",
        label: "Status",
        icon: Webhook,
        type: "select",
        options: [
          { value: "delivered", label: "Delivered" },
          { value: "failed", label: "Failed" },
          { value: "retrying", label: "Retrying" },
          { value: "pending", label: "Pending" },
          { value: "sending", label: "Sending" },
        ],
        getValue: (delivery) => (delivery.status === "pending" && delivery.attempts > 0 ? "retrying" : deliveryStatusLabel(delivery.status)),
      },
    ],
    [],
  );

  return (
    <div className="space-y-2 sm:ml-6" aria-label="Delivery log">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Delivery log</h3>
        <Button variant="ghost" size="sm" disabled={deliveriesQuery.isFetching} onClick={() => void deliveriesQuery.refetch()}>
          <RefreshCw className={cn("h-3.5 w-3.5", deliveriesQuery.isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
      <DataTable
        rows={deliveries}
        getRowKey={(delivery) => delivery.id}
        columns={columns}
        ariaLabel="Webhook delivery log"
        maxHeight="compact"
        defaultSort={{ column: "when", direction: "desc" }}
        itemNoun={["delivery", "deliveries"]}
        searchPlaceholder="Search events or responses"
        searchText={(delivery) => `${delivery.event.type} #${delivery.event.sequence} ${delivery.status} ${delivery.responseStatus ?? ""} ${delivery.error ?? ""}`}
        filters={filters}
        loading={deliveriesQuery.isLoading}
        loadingLabel="Loading…"
        emptyState={<p className="text-xs text-muted-foreground">No deliveries yet. Events of the team are delivered as they happen.</p>}
        renderExpandedRow={(delivery) =>
          attemptsOf === delivery.id ? (
            <ol className="space-y-0.5 text-xs" aria-label={`Attempts of ${delivery.event.type} #${delivery.event.sequence}`}>
              {delivery.attemptLog.map((attempt, index) => (
                <li key={`${attempt.at}-${index}`} className="flex flex-wrap gap-x-2 text-muted-foreground">
                  <time dateTime={attempt.at}>{new Date(attempt.at).toLocaleString()}</time>
                  <span className={cn("font-medium", attempt.error ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>
                    {attempt.status !== null ? `HTTP ${attempt.status}` : "No response"}
                  </span>
                  {attempt.error && attempt.status === null ? <span className="min-w-0 break-words">{attempt.error}</span> : null}
                  <span className="tabular-nums">{attempt.durationMs} ms</span>
                </li>
              ))}
            </ol>
          ) : null
        }
      />
    </div>
  );
}
