/**
 * Settings → Your agents (shared/agent-hosts.ts): the
 * coding agents people already use, Claude Code, Codex and Antigravity,
 * signed in on their own computers. Otti Connect, the open-source connector,
 * runs them there; each computer that runs it is an agent host.
 *
 * - Agent hosts: a card per computer with its agents, their versions and
 *   sign-ins. Which models are enabled in the composer and which is default is
 *   managed in Settings → Models.
 *   Rename and Forget in its menu; Forget revokes the computer's sign-in. A
 *   host whose Otti Connect is older than the one the connect command
 *   installs says an update is available. "Connect a computer" shows the
 *   command that starts Otti Connect, and the page shows it in place while
 *   there is no computer. A server that doesn't connect agent hosts yet
 *   (`available` false: its operator hasn't applied the `agents` scope's
 *   contract step) says so and offers no command.
 * - Which computer a chat uses: the order a new turn tries the hosts in,
 *   moved a place at a time (optimistic too).
 * - Versions: the versions Otti Connect runs, which this server tested: its
 *   own as the connect command installs it, and each agent's.
 *
 * Up front, the page says what else a chat with the agents needs, each a link
 * to where it is set up: a project, a worker and, where billing is on, a plan.
 * Its footer names the agents' makers as their trademarks' owners, in one line.
 *
 * Links go to the manual's page (`platform/your-agents`), never to Otti
 * Connect's repository. The page polls the hosts every 5 s: whether each is
 * connected shows without a reload. The sign-ins people make in a terminal
 * there show as soon as the computer's connector checks its agents again:
 * the page asks it to when it opens and whenever it comes back into view,
 * and each card's Check again asks at once; while a check is under way, the
 * page polls every second.
 */
import { useMemo, useState, type ReactNode } from "react";
import { CircleAlert, Info, Plus } from "lucide-react";
import { Link } from "@richie-router/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { PRODUCT_NAME } from "@/app/product-name";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useBillingOn } from "@/app/billing/billing-api";
import { AGENT_KINDS, type AgentHostView, type AgentHostsResponse } from "../../../../shared/agent-hosts";
import { ErrorState, LoadingState, SettingsPage, SettingsSection, TOUCH_BUTTON, useConfirm } from "../settings-ui";
import { agentHostsErrorMessage, dropAgentHost, forgetAgentHost, orderAgentHosts, storeAgentHosts, useAgentChecks, useAgentHosts } from "../agents/agent-hosts-api";
import { AGENT_MAKERS, agentLabel, ALL_AGENTS_TEXT, ALL_MAKERS_TEXT, CONNECTOR_PROTOCOL, OTTI_CONNECT, YOUR_AGENTS_DOCS } from "../agents/agent-names";
import { OttiConnectMark } from "../agents/agent-parts";
import { AgentHostCard, OWN_LINE_ON_PHONES, Sep } from "../agents/AgentHostCard";
import { ConnectComputerSheet, ConnectSteps } from "../agents/ConnectComputer";
import { HostOrder } from "../agents/HostOrder";
import { RenameHostSheet } from "../agents/RenameHostSheet";
import { useOptimisticSaves } from "../agents/use-optimistic-saves";
import { shortVersion } from "../machines/client-info";

const ORDER_KEY = "order";
const POLL_MS = 5000;

/** The hosts in the order turns try them: a change still being saved, else the server's. */
function orderedHosts(hosts: readonly AgentHostView[], pendingOrder: readonly string[] | undefined): AgentHostView[] {
  const byPosition = [...hosts].sort((left, right) => left.position - right.position || left.createdAt.localeCompare(right.createdAt));
  if (!pendingOrder) return byPosition;
  const rank = (host: AgentHostView) => {
    const index = pendingOrder.indexOf(host.id);
    return index === -1 ? pendingOrder.length + byPosition.indexOf(host) : index;
  };
  return byPosition.sort((left, right) => rank(left) - rank(right));
}

/** Otti Connect is open source, and the agents' names and marks are their makers' trademarks. */
function Footer() {
  return (
    <footer className="space-y-2 border-t pt-4 text-xs text-muted-foreground">
      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        <OttiConnectMark className="size-4" />
        <span>{OTTI_CONNECT.name} is open source, under the MIT License</span>
        <Sep wide />
        <span className={OWN_LINE_ON_PHONES}>
          {CONNECTOR_PROTOCOL.name}, version {CONNECTOR_PROTOCOL.version}
        </span>
      </p>
      <p>
        {ALL_AGENTS_TEXT} are trademarks of {ALL_MAKERS_TEXT}, which aren&apos;t affiliated with {PRODUCT_NAME}.
      </p>
    </footer>
  );
}

const NEEDS_LINK = "font-medium underline underline-offset-4";

/** What else a chat with the agents needs, each a link to where it is set up; a plan only where billing is on (nothing
 * until the settings say whether it is). */
function ChatNeeds() {
  const billingOn = useBillingOn();
  if (billingOn === undefined) return null;
  const project = (
    <Link to={APP_ROUTE_PATHS.newProject} className={NEEDS_LINK}>
      project
    </Link>
  );
  const worker = (
    <Link to={APP_ROUTE_PATHS.settingsWorkers} className={NEEDS_LINK}>
      worker
    </Link>
  );
  return billingOn ? (
    <>
      A chat also needs a {project}, a {worker} and a{" "}
      <Link to={APP_ROUTE_PATHS.plans} className={NEEDS_LINK}>
        plan
      </Link>
      .
    </>
  ) : (
    <>
      A chat also needs a {project} and a {worker}.
    </>
  );
}

/** A server that doesn't connect agent hosts yet: its database doesn't take their sign-in (the `agents` scope) until its operator applies a migration. */
function UnavailableNotice() {
  return (
    <div role="status" className="flex min-w-0 gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">This server doesn&apos;t connect agent hosts yet.</p>
        <p className="text-muted-foreground">
          Its operator has to apply a database migration first. Until then, {OTTI_CONNECT.name} can&apos;t sign in here, and no computer can be connected.
        </p>
      </div>
    </div>
  );
}

/** The versions Otti Connect runs: its own (the version the connect command installs, when there is one), and each agent's, as this server tested them. */
function Versions({ data, hosts }: { data: AgentHostsResponse; hosts: readonly AgentHostView[] }) {
  // The hosts whose Otti Connect can be compared with the release this server offers.
  const compared = hosts.filter((host) => host.connectorCurrent !== null);
  const current = compared.filter((host) => host.connectorCurrent === true).length;
  const rows: { key: string; mark: ReactNode; name: string; version: string | undefined; title?: string; status: ReactNode }[] = [
    ...(data.tested.connector
      ? [
          {
            key: "connector",
            mark: <OttiConnectMark className="size-[18px]" />,
            name: OTTI_CONNECT.name,
            // A CLI release's version, shortened as the host cards show it; the whole one is its title.
            version: shortVersion(data.tested.connector),
            title: data.tested.connector,
            status: compared.length ? `Up to date on ${current} of ${compared.length} ${compared.length === 1 ? "computer" : "computers"}` : null,
          },
        ]
      : []),
    ...AGENT_KINDS.map((kind) => ({
      key: kind,
      mark: <ModelMakerMark maker={AGENT_MAKERS[kind]} className="size-[18px]" />,
      name: agentLabel(kind),
      version: data.tested.agents[kind],
      status: null,
    })),
  ];
  return (
    <ul aria-label="Tested versions" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
      {rows.map((row) => (
        <li key={row.key} className="grid min-w-0 grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[18px_minmax(0,1fr)_minmax(0,11.5rem)_minmax(0,12rem)]">
          {row.mark}
          <span className="min-w-0 truncate text-sm">{row.name}</span>
          <span title={row.title} className="min-w-0 max-w-[9rem] truncate font-mono text-xs text-muted-foreground sm:max-w-none sm:text-sm sm:text-foreground">
            {row.version ?? "—"}
          </span>
          {row.status ? <span className="col-start-2 col-end-4 min-w-0 text-xs text-muted-foreground sm:col-auto sm:text-right">{row.status}</span> : <span className="hidden sm:block" />}
        </li>
      ))}
    </ul>
  );
}

export function AgentsPage() {
  const query = useAgentHosts({ refetchInterval: POLL_MS });
  const data = query.data;
  // The sign-ins someone just made in a terminal: the computers check their agents when the page shows and comes back into view.
  useAgentChecks(data?.hosts);
  const { confirm, dialog } = useConfirm();
  const [connecting, setConnecting] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  const orderSaves = useOptimisticSaves<string[]>({
    save: async (_key, hostIds) => {
      await storeAgentHosts(await orderAgentHosts(hostIds));
    },
    onError: (_key, _value, error) => toast.error("Could not change the order", agentHostsErrorMessage(error, "The order wasn't saved.")),
  });

  const pendingOrder = orderSaves.pending.get(ORDER_KEY);
  const hosts = useMemo(() => orderedHosts(data?.hosts ?? [], pendingOrder), [data, pendingOrder]);
  // "Last seen" ages from the latest poll; reading dataUpdatedAt renders the page again with each one.
  const now = Math.max(Date.now(), query.dataUpdatedAt);
  const renaming = renamingId ? hosts.find((host) => host.id === renamingId) : undefined;
  // A server that doesn't connect agent hosts yet offers no command.
  const available = data?.available === true;

  const move = (hostId: string, by: -1 | 1) => {
    const ids = hosts.map((host) => host.id);
    const from = ids.indexOf(hostId);
    const to = from + by;
    if (from === -1 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    orderSaves.change(ORDER_KEY, ids);
  };

  const forget = async (host: AgentHostView) => {
    const confirmed = await confirm({
      title: `Forget ${host.label}?`,
      description: (
        <>
          <p>
            {PRODUCT_NAME} signs the computer out: its agents leave the model menu, and chats can no longer run them there. To use it again, start {OTTI_CONNECT.name}{" "}
            on it and approve the computer again.
          </p>
          <p>The agents stay installed and signed in on the computer.</p>
        </>
      ),
      confirmLabel: "Forget",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await forgetAgentHost(host.id);
      toast(`Forgot ${host.label}`, { description: `It is signed out. Start ${OTTI_CONNECT.name} there to connect it again.` });
      await dropAgentHost(host.id);
    } catch (error) {
      toast.error(`Could not forget ${host.label}`, agentHostsErrorMessage(error, "It is still connected."));
    }
  };

  const loadError = query.error ? agentHostsErrorMessage(query.error, "Could not load your agent hosts.") : null;

  return (
    <SettingsPage
      title="Your agents"
      description={
        <>
          The coding agents you already use, signed in as you on your own computers: {ALL_AGENTS_TEXT}. A connector runs them there and brings them into your chats;
          their commands and edits run on the chat&apos;s worker, like any agent&apos;s. Your sign-ins never leave your computer. <ChatNeeds />
        </>
      }
      docs={YOUR_AGENTS_DOCS.page}
    >
      {dialog}

      <div className="flex min-w-0 gap-3 rounded-lg border border-sky-500/40 bg-sky-500/5 px-4 py-3 text-sm">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-sky-700 dark:text-sky-300" />
        <p className="min-w-0">
          <strong className="font-semibold">{OTTI_CONNECT.name} is an open-source connector</strong>, built by {PRODUCT_NAME} and the community on the open{" "}
          {CONNECTOR_PROTOCOL.name}.
        </p>
      </div>

      <SettingsSection
        id="hosts"
        title="Agent hosts"
        description={
          <>
            Computers that run {OTTI_CONNECT.name}. Signed-in agents here become available in{" "}
            <Link to={APP_ROUTE_PATHS.settingsModels} className={NEEDS_LINK}>
              Settings → Models
            </Link>
            , where you choose which models to use and which is the default.
          </>
        }
        actions={
          data && available && hosts.length ? (
            <Button type="button" className={TOUCH_BUTTON} onClick={() => setConnecting(true)}>
              <Plus aria-hidden />
              Connect a computer
            </Button>
          ) : null
        }
      >
        {!data ? (
          query.isLoading ? (
            <LoadingState label="Loading your agent hosts…" />
          ) : (
            <ErrorState message={loadError ?? "Could not load your agent hosts."} onRetry={() => void query.refetch()} />
          )
        ) : (
          <div className="min-w-0 space-y-3">
            {available ? null : <UnavailableNotice />}
            {hosts.length === 0 ? (
              available ? (
                <div className="min-w-0 space-y-5 rounded-lg border border-dashed p-4 sm:p-5">
                  <div className="flex min-w-0 items-start gap-3">
                    <OttiConnectMark className="size-10" />
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium">No computers yet</p>
                      <p className="text-sm text-muted-foreground">
                        {OTTI_CONNECT.name} runs {ALL_AGENTS_TEXT} on a computer of yours, each signed in there with your own account, and brings them into your
                        chats. Connect one:
                      </p>
                    </div>
                  </div>
                  <ConnectSteps connectCommand={data.connectCommand} />
                </div>
              ) : null
            ) : (
              <>
                {query.isError && loadError ? (
                  <p role="status" className="text-xs text-amber-800 dark:text-amber-300">
                    Couldn&apos;t refresh the list: {loadError} It shows what was read last.
                  </p>
                ) : null}
                {hosts.map((host) => (
                  <AgentHostCard
                    key={host.id}
                    host={host}
                    testedConnector={data.tested.connector}
                    now={now}
                    onRename={() => setRenamingId(host.id)}
                    onForget={() => void forget(host)}
                  />
                ))}
              </>
            )}
          </div>
        )}
      </SettingsSection>

      {data && hosts.length > 1 ? (
        <SettingsSection
          id="order"
          title="Which computer a chat uses"
          description="When several computers have the same agent signed in, a new turn runs on the first connected computer here."
        >
          <HostOrder hosts={hosts} onMove={move} labelledBy="order-heading" />
        </SettingsSection>
      ) : null}

      {data ? (
        <SettingsSection
          id="versions"
          title="Versions"
          description={`${OTTI_CONNECT.name} runs the version of each agent that ${PRODUCT_NAME} has tested, and updates them together with itself. Copies you installed yourself stay as they are, and both use the same sign-ins.`}
        >
          <Versions data={data} hosts={hosts} />
        </SettingsSection>
      ) : null}

      <Footer />

      {connecting && data && available ? <ConnectComputerSheet connectCommand={data.connectCommand} hosts={hosts} onClose={() => setConnecting(false)} /> : null}
      {renaming ? <RenameHostSheet key={renaming.id} host={renaming} hosts={hosts} onClose={() => setRenamingId(null)} /> : null}
    </SettingsPage>
  );
}
