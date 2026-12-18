/**
 * The composer's model chip when no model is selectable: in the model's place it reads "Select a model to start", and
 * it opens a menu of what gets a model.
 *
 * - Your agents' computers are connected and every agent there is signed out (Otti Connect installs all three, and
 *   each stays signed out until its owner signs it in; signed-out agents aren't offered): the menu offers
 *   "Log in to your agents" under Your agents, with the agents' marks. It opens the sign-in steps: in place of the
 *   menu on a desktop, in a sheet on a phone. They name each computer and, for each agent it reported signed out, the
 *   command Settings → Your agents shows (`agentSignInCommand`, from the same read of the hosts, so the two never
 *   differ) in a one-line field that keeps the command's end in view (Otti Connect's own copy of an agent is a path
 *   of some 120 characters) and copies all of it.
 * - Otherwise (no computer, or the models are missing for another reason, such as models turned off in Settings →
 *   Models): "Connect your agents" (or "Your agents" once a computer is connected) and "Add an AI provider", links to
 *   Settings → Your agents and Settings → Models.
 *
 * A conversation can also leave out every model the account has (`reason`, cli-availability.ts): a fork of a Claude
 * Code conversation for an account whose only models are its agents, say. The chip then reads "No model for this
 * chat", and its menu says why (`cliBindingNote`) and offers "Add an AI provider", Settings → Models.
 *
 * The hosts are read while the newcomer's chip shows, so the menu is ready when it opens, and again every 10 s while it
 * is open. While the menu or the sign-in steps show, the computers check their agents now and then (`useAgentChecks`:
 * when it opens, when the page comes back into view and every 10 s), as Otti Connect otherwise does every three
 * minutes: an agent signed in in a terminal brings its models within seconds, and the composer's ordinary model chip
 * with them.
 */
import { useId, useRef, useState } from "react";
import { Link } from "@richie-router/react";
import { Box, ChevronDown, ChevronLeft, ChevronRight, Clock, KeyRound, Loader2 } from "lucide-react";
import { queryClient } from "@/api/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CopyButton } from "@/components/ui/copy-button";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { cn } from "@/lib/utils";
import { agentSignInCommand, type AgentHostView, type AgentKind } from "../../../shared/agent-hosts";
import { SIGN_IN_CHECK_MS, useAgentChecks, useAgentHosts } from "../settings/agents/agent-hosts-api";
import { AGENT_MAKERS, agentLabel, byAgentOrder, listText, OTTI_CONNECT, runsOttiConnect } from "../settings/agents/agent-names";
import { HostIcon, OttiConnectMark } from "../settings/agents/agent-parts";
import { ResponsiveSheet, useIsPhone } from "../settings/settings-ui";
import { usePopoverRoom } from "./popover-room";
import { inDesktop } from "@/app/desktop/bridge";

/** How often the hosts are read again while the menu is open. */
const OPEN_POLL_MS = 10_000;

/** An agent to sign in: its name and the command Settings → Your agents shows for it (none for an agent this app doesn't know). */
export type AgentToSignIn = { kind: AgentKind; name: string; command: string | undefined };

/** A connected computer whose agents are all signed out, as the sign-in steps name it, with its connector's name, and
 * whether its connector checks its agents when asked (else it notices a sign-in within a few minutes). */
export type SignInHost = { label: string; platform: string; connector: string; checks: boolean; agents: AgentToSignIn[] };

/** The agents a host reported installed and signed out, in the agents' order. */
const signedOutAgents = (host: AgentHostView) => byAgentOrder(host.agents.filter((agent) => agent.installed && agent.signedIn === false));

/**
 * The computers to sign an agent in on, when that is why no model is selectable: the connected ones with agents
 * signed out, in the order turns try them. Null when it isn't that: no such computer, or an agent is on offer
 * somewhere (signed in, or its sign-in unknown) and its models are missing for another reason. A computer that isn't
 * connected doesn't count: it learns of a sign-in only once Otti Connect runs there again.
 */
export function agentsToSignIn(hosts: readonly AgentHostView[]): SignInHost[] | null {
  if (hosts.some((host) => host.agents.some((agent) => agent.installed && agent.signedIn !== false))) return null;
  const waiting = hosts
    .filter((host) => host.connected && signedOutAgents(host).length > 0)
    .map((host) => ({
      label: host.label,
      platform: host.platform,
      connector: runsOttiConnect(host.connector) ? OTTI_CONNECT.name : host.connector.name,
      checks: host.checksAgents,
      agents: signedOutAgents(host).map((agent) => ({ kind: agent.kind, name: agentLabel(agent.kind), command: agentSignInCommand(agent) })),
    }));
  return waiting.length ? waiting : null;
}

/** What the chip says in the model's place, also in the composer's state (WebMCP). */
export const NO_MODEL_TEXT = "Select a model to start";
/** What it says when the conversation can't run on any model the account has (`reason`). */
const NO_ALLOWED_MODEL_TEXT = "No model for this chat";

const HEADING = "flex min-w-0 items-baseline gap-1.5 px-2 pb-1 pt-0.5 text-[11px] font-semibold text-muted-foreground";
const ROW = cn(
  "flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs outline-none transition-colors",
  "hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/60",
);
const ROW_NOTE = "min-w-0 truncate text-[11px] leading-snug text-muted-foreground";

/** The agents' marks, overlapping a little, as people's pictures stack. */
function AgentMarks({ kinds }: { kinds: readonly AgentKind[] }) {
  return (
    <span aria-hidden className="flex shrink-0 items-center">
      {kinds.map((kind, index) => (
        <span key={kind} className={cn("flex size-5 items-center justify-center rounded-full bg-popover ring-1 ring-border", index > 0 && "-ml-1.5")}>
          <ModelMakerMark maker={AGENT_MAKERS[kind]} className="size-3" />
        </span>
      ))}
    </span>
  );
}

/** A row of the menu: a mark, a name and what it is for, and where it goes. */
function RowText({ title, note }: { title: string; note: string }) {
  return (
    <span className="grid min-w-0 flex-1 gap-px">
      <span className="truncate font-medium">{title}</span>
      <span className={ROW_NOTE}>{note}</span>
    </span>
  );
}

/** The models' entry that adds an API model: Settings → Models. */
function AddProviderRow({ onLeave }: { onLeave: () => void }) {
  return (
    <Link to={APP_ROUTE_PATHS.settingsModels} onClick={onLeave} className={ROW}>
      <span aria-hidden className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
        <KeyRound className="size-3.5" />
      </span>
      <RowText title="Add an AI provider" note="Open LLM Router, or your own API keys" />
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** What the menu offers without a model: signing in the agents of Your agents, else what sets a model up. */
function NoModelMenu({ signIn, anyHost, loading, onSignIn, onLeave }: { signIn: SignInHost[] | null; anyHost: boolean; loading: boolean; onSignIn: () => void; onLeave: () => void }) {
  if (loading) {
    return (
      <p role="status" className="flex items-center gap-2 px-2 py-2.5 text-xs text-muted-foreground">
        <Loader2 aria-hidden className="size-3.5 animate-spin" />
        Looking for your agents…
      </p>
    );
  }
  if (signIn) {
    const kinds = [...new Set(signIn.flatMap((host) => host.agents.map((agent) => agent.kind)))];
    const labels = signIn.map((host) => host.label);
    const connectors = [...new Set(signIn.map((host) => host.connector).filter(Boolean))];
    return (
      <div className="grid gap-2.5">
        <div role="group" aria-label="Your agents" className="grid gap-px">
          <p aria-hidden className={HEADING}>
            <span className="shrink-0 text-foreground/75">Your agents</span>
            <span className="min-w-0 truncate font-normal">{[connectors.join(", "), labels.join(", ")].filter(Boolean).join(" · ")}</span>
          </p>
          <button type="button" onClick={onSignIn} className={ROW}>
            <AgentMarks kinds={kinds} />
            <RowText title="Log in to your agents" note={`Not signed in yet on ${listText(labels)}`} />
            <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        </div>
        <p className="border-t px-1 pt-2.5 text-[11px] text-muted-foreground">
          Or use another AI provider:{" "}
          <Link to={APP_ROUTE_PATHS.settingsModels} onClick={onLeave} className="font-medium text-foreground/80 underline-offset-2 hover:underline">
            Settings → Models
          </Link>
        </p>
      </div>
    );
  }
  return (
    <div role="group" aria-label="No models yet" className="grid gap-px">
      <p aria-hidden className={HEADING}>
        <span className="text-foreground/75">No models yet</span>
      </p>
      <Link to={APP_ROUTE_PATHS.settingsAgents} onClick={onLeave} className={ROW}>
        <span aria-hidden className="flex size-5 shrink-0 items-center justify-center">
          <OttiConnectMark className="size-[18px]" />
        </span>
        <RowText
          title={anyHost ? "Your agents" : "Connect your agents"}
          note={anyHost ? "Your computers and their agents, in Settings" : "Claude Code, Codex or Antigravity, on your computer"}
        />
        <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </Link>
      <AddProviderRow onLeave={onLeave} />
    </div>
  );
}

/**
 * A command to run, in one line: the start gives way to an ellipsis, so the end, the agent's own sign-in (`… claude
 * auth login`), stays in view. Its title and the copy button have all of it.
 */
function CommandField({ command, agent, touch = false }: { command: string; agent: string; touch?: boolean }) {
  return (
    <div className="flex min-w-0 items-center rounded-md border border-border/70 bg-muted/40 dark:bg-muted/25">
      <span aria-hidden className={cn("shrink-0 select-none pl-2.5 font-mono text-muted-foreground/60", touch ? "text-xs" : "text-[11px]")}>
        $
      </span>
      {/* Right to left, so the ellipsis takes the start; the command itself stays left to right. */}
      <code
        title={command}
        aria-label={command}
        className={cn("min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap px-1.5 text-left font-mono text-foreground [direction:rtl]", touch ? "py-2.5 text-xs" : "py-1.5 text-[11px]")}
      >
        <bdi dir="ltr">{command}</bdi>
      </code>
      <CopyButton
        text={command}
        variant="ghost"
        size="icon"
        className={cn("shrink-0 rounded-l-none border-l border-border/70", touch ? "size-10" : "size-7")}
        iconClassName="h-3.5 w-3.5"
        copiedIconClassName="h-3.5 w-3.5"
        title={`Copy ${agent}'s sign-in command`}
        copiedTitle="Copied"
      />
    </div>
  );
}

/** Each computer, and the sign-in of each agent it reported signed out. */
function SignInHosts({ hosts, touch = false }: { hosts: readonly SignInHost[]; touch?: boolean }) {
  return (
    <div className={cn("grid", touch ? "gap-5" : "gap-4")}>
      {hosts.map((host) => (
        <section key={host.label} aria-label={host.label} className="grid min-w-0 gap-2.5">
          <p className={cn("text-muted-foreground", touch ? "text-sm" : "text-xs")}>
            In a terminal on{" "}
            <span className="inline-flex translate-y-px items-baseline gap-1 font-mono text-foreground">
              <HostIcon platform={host.platform} className="size-3.5 self-center" />
              {host.label}
            </span>
            , run the sign-in of the agent you use:
          </p>
          <ul className={cn("grid min-w-0", touch ? "gap-3.5" : "gap-2.5")}>
            {host.agents.map((agent) => (
              <li key={agent.kind} className="grid min-w-0 gap-1">
                <span className={cn("flex items-center gap-1.5 font-medium", touch ? "text-sm" : "text-xs")}>
                  <ModelMakerMark maker={AGENT_MAKERS[agent.kind]} className={touch ? "size-4" : undefined} />
                  {agent.name}
                </span>
                {agent.command ? (
                  <CommandField command={agent.command} agent={agent.name} touch={touch} />
                ) : (
                  <span className="text-xs text-muted-foreground">Sign it in with its own command.</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** When it shows up (in seconds where every computer checks its agents when asked), and Settings → Your agents. */
function SignInFooter({ hosts, onLeave, touch = false }: { hosts: readonly SignInHost[]; onLeave: () => void; touch?: boolean }) {
  return (
    <div className={cn("grid gap-2.5 text-muted-foreground", touch ? "text-sm" : "text-[11px]")}>
      <p className="flex items-start gap-1.5">
        <Clock aria-hidden className={cn("shrink-0", touch ? "mt-0.5 size-4" : "mt-px size-3")} />
        {hosts.every((host) => host.checks) ? "Once you're signed in, it shows up here within seconds." : "Once you're signed in, it shows up here within a few minutes."}
      </p>
      <p className="border-t pt-2.5">
        <Link to={APP_ROUTE_PATHS.settingsAgents} onClick={onLeave} className="font-medium text-foreground/80 underline-offset-2 hover:underline">
          Settings → Your agents
        </Link>
      </p>
    </div>
  );
}

/** The sign-in steps in place of the menu, on a desktop: back to the menu, the steps, when it shows up. */
function SignInPanel({ hosts, onBack, onLeave }: { hosts: readonly SignInHost[]; onBack: () => void; onLeave: () => void }) {
  return (
    <div className="grid min-w-0 gap-3">
      <div className="-ml-1 flex items-center gap-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to models"
          className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-semibold">Log in to your agents</p>
      </div>
      <SignInHosts hosts={hosts} />
      <SignInFooter hosts={hosts} onLeave={onLeave} />
    </div>
  );
}

/** The chip in the model's place: a dashed outline, a model mark, what it says (in short in a narrow composer) and a chevron. */
function noModelChip({ text, shortText, label, disabled, className }: { text: string; shortText: string; label: string; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      className={cn(
        "inline-flex min-w-0 shrink cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-dashed border-border px-2 py-[3px] transition-colors",
        "text-xs font-medium text-foreground/80 hover:border-solid hover:bg-muted/50 hover:text-foreground data-[state=open]:border-solid data-[state=open]:bg-muted/60 data-[state=open]:text-foreground",
        // A narrow composer (a phone's) keeps the short label whole and drops the chevron, as the model chip does there.
        "@max-[400px]/composer:shrink-0 @max-[400px]/composer:gap-1",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <Box aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate @max-[400px]/composer:hidden">{text}</span>
      <span className="hidden @max-[400px]/composer:inline">{shortText}</span>
      <ChevronDown aria-hidden className="size-3 shrink-0 opacity-50 @max-[400px]/composer:hidden" />
    </button>
  );
}

/** The menu's popover, the same for both chips. */
const MENU_CLASS = "flex max-h-[var(--radix-popover-content-available-height)] w-[min(25rem,calc(100vw-1rem))] flex-col overflow-y-auto p-2.5";

/**
 * The model chip without a model: "Select a model to start", and its menu. With `reason`, the conversation can't run
 * on any model the account has (cli-availability.ts): the chip reads "No model for this chat", and its menu says why
 * and offers what adds a model it can run on.
 */
export function NoModelSelector({ disabled, side = "top", className, reason }: { disabled?: boolean; side?: "top" | "bottom"; className?: string; reason?: string | null }) {
  return reason ? (
    <NoAllowedModelSelector reason={reason} disabled={disabled} side={side} className={className} />
  ) : (
    <NewcomerModelSelector disabled={disabled} side={side} className={className} />
  );
}

/** The conversation leaves out every model the account has: why, and Add an AI provider. */
function NoAllowedModelSelector({ reason, disabled, side, className }: { reason: string; disabled?: boolean; side: "top" | "bottom"; className?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const room = usePopoverRoom(open);
  const contentRef = useRef<HTMLDivElement>(null);
  const openMenu = (next: boolean) => {
    setOpen(next);
    // What's on offer may have changed where this page doesn't see it.
    if (next) void queryClient.invalidateQueries({ queryKey: ["getModelProviders"] });
  };
  return (
    <Popover open={open} onOpenChange={openMenu}>
      <PopoverTrigger asChild ref={room.anchorRef}>
        {noModelChip({ text: NO_ALLOWED_MODEL_TEXT, shortText: "No model", label: `Model: none for this chat. ${reason}`, disabled, className })}
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align="start"
        side={side}
        sideOffset={6}
        collisionPadding={room.collisionPadding}
        aria-label="Models"
        className={MENU_CLASS}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.querySelector<HTMLElement>("a")?.focus();
        }}
      >
        <div role="group" aria-label={NO_ALLOWED_MODEL_TEXT} aria-describedby={`${id}-reason`} className="grid gap-px">
          <p aria-hidden className={HEADING}>
            <span className="text-foreground/75">{NO_ALLOWED_MODEL_TEXT}</span>
          </p>
          <p id={`${id}-reason`} className="px-2 pb-1.5 text-[11px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
            {reason}
          </p>
          <AddProviderRow onLeave={() => setOpen(false)} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** No model yet: signing in the agents of Your agents, or what sets a model up. */
function NewcomerModelSelector({ disabled, side, className }: { disabled?: boolean; side: "top" | "bottom"; className?: string }) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "sign-in">("menu");
  const [sheet, setSheet] = useState(false);
  const room = usePopoverRoom(open);
  const contentRef = useRef<HTMLDivElement>(null);
  const hosts = useAgentHosts({ refetchInterval: open || sheet ? OPEN_POLL_MS : false });
  const signIn = hosts.data ? agentsToSignIn(hosts.data.hosts) : null;
  // Inside Otti Desktop the hosts aren't read (a browser session's): the menu offers what sets a model up.
  const loading = !inDesktop && !hosts.data && !hosts.isError;
  // Someone signing an agent in: its computer checks again while the menu or the steps show.
  useAgentChecks(hosts.data?.hosts, { enabled: (open || sheet) && !!signIn, every: SIGN_IN_CHECK_MS });
  const close = () => setOpen(false);

  const openMenu = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setView("menu");
    // What's on offer may have changed where this page doesn't see it: read the models and the hosts again.
    void queryClient.invalidateQueries({ queryKey: ["getModelProviders"] });
    if (!inDesktop) void hosts.refetch();
  };
  const showSignIn = () => {
    if (phone) {
      setOpen(false);
      setSheet(true);
      return;
    }
    setView("sign-in");
    // The entry that had focus is gone: the steps' first control, Back, takes it.
    requestAnimationFrame(() => contentRef.current?.querySelector<HTMLElement>("button")?.focus());
  };

  return (
    <>
      <Popover open={open} onOpenChange={openMenu}>
        <PopoverTrigger asChild ref={room.anchorRef}>
          {noModelChip({ text: NO_MODEL_TEXT, shortText: "Select a model", label: "Model: none yet. Select a model to start", disabled, className })}
        </PopoverTrigger>
        <PopoverContent
          ref={contentRef}
          align="start"
          side={side}
          sideOffset={6}
          collisionPadding={room.collisionPadding}
          aria-label={view === "sign-in" ? "Log in to your agents" : "Models"}
          className={MENU_CLASS}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.querySelector<HTMLElement>("button, a")?.focus();
          }}
        >
          {view === "sign-in" && signIn ? (
            <SignInPanel
              hosts={signIn}
              onBack={() => {
                setView("menu");
                requestAnimationFrame(() => contentRef.current?.querySelector<HTMLElement>("button")?.focus());
              }}
              onLeave={close}
            />
          ) : (
            <NoModelMenu signIn={signIn} anyHost={(hosts.data?.hosts.length ?? 0) > 0} loading={loading} onSignIn={showSignIn} onLeave={close} />
          )}
        </PopoverContent>
      </Popover>
      {phone && signIn ? (
        <ResponsiveSheet open={sheet} onOpenChange={setSheet} title="Log in to your agents">
          <div className="grid gap-5 pb-[env(safe-area-inset-bottom)]">
            <SignInHosts hosts={signIn} touch />
            <SignInFooter hosts={signIn} onLeave={() => setSheet(false)} touch />
          </div>
        </ResponsiveSheet>
      ) : null}
    </>
  );
}
