/**
 * "Which computer a chat uses" in Settings → Your agents: the hosts in the
 * order a new turn tries them, each with the agents it offers and whether it
 * is connected, moved up or down a place at a time. Moving keeps focus on the
 * control that moved the host (or its other one at an end of the list) and
 * announces the new place.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AgentHostView } from "../../../../shared/agent-hosts";
import { StatusBadge, TOUCH_ICON_BUTTON } from "../settings-ui";
import { agentLabel, byAgentOrder } from "./agent-names";
import { ConnectionDot, HostIcon } from "./agent-parts";

type Moved = { hostId: string; by: -1 | 1; at: number };

function HostConnection({ connected, className }: { connected: boolean; className?: string }) {
  return (
    <span className={cn("items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <ConnectionDot connected={connected} />
      {connected ? "Connected" : "Offline"}
    </span>
  );
}

export function HostOrder({
  hosts,
  onMove,
  labelledBy,
}: {
  /** In the order shown: the server's, or a change still being saved. */
  hosts: readonly AgentHostView[];
  onMove: (hostId: string, by: -1 | 1) => void;
  labelledBy: string;
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [moved, setMoved] = useState<Moved | null>(null);
  const [announcement, setAnnouncement] = useState("");

  // After a move renders: focus back on the control that moved the host, or on its other one at an end.
  useEffect(() => {
    if (!moved) return;
    const index = hosts.findIndex((host) => host.id === moved.hostId);
    if (index === -1) return;
    const atEnd = moved.by === -1 ? index === 0 : index === hosts.length - 1;
    buttons.current.get(`${moved.hostId}:${atEnd ? -moved.by : moved.by}`)?.focus();
    // Only after a move: later polls don't take focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved]);

  const move = (host: AgentHostView, index: number, by: -1 | 1) => {
    onMove(host.id, by);
    setMoved({ hostId: host.id, by, at: Date.now() });
    setAnnouncement(`${host.label} is number ${index + by + 1} of ${hosts.length}.`);
  };

  return (
    <div className="min-w-0">
      <ol aria-labelledby={labelledBy} className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
        {hosts.map((host, index) => {
          const offered = byAgentOrder(host.agents.filter((agent) => agent.installed && agent.signedIn !== false));
          return (
            <li key={host.id} className="flex min-w-0 items-center gap-3 py-2.5 pl-3 pr-1.5">
              <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-2 text-sm">
                  <HostIcon platform={host.platform} className="size-3.5 text-muted-foreground" />
                  <span className="min-w-0 truncate font-mono font-medium">{host.label}</span>
                </p>
                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
                  <HostConnection connected={host.connected} className="mr-1 inline-flex sm:hidden" />
                  {offered.length ? (
                    offered.map((agent) => <StatusBadge key={agent.kind}>{agentLabel(agent.kind)}</StatusBadge>)
                  ) : (
                    <span className="text-xs text-muted-foreground">No agents signed in</span>
                  )}
                </div>
              </div>
              <HostConnection connected={host.connected} className="hidden shrink-0 sm:inline-flex" />
              <div className="flex shrink-0 items-center">
                <Button
                  ref={(element) => {
                    if (element) buttons.current.set(`${host.id}:-1`, element);
                    else buttons.current.delete(`${host.id}:-1`);
                  }}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(TOUCH_ICON_BUTTON, "text-muted-foreground md:size-8")}
                  aria-label={`Move ${host.label} up`}
                  title={`Move ${host.label} up`}
                  disabled={index === 0}
                  onClick={() => move(host, index, -1)}
                >
                  <ArrowUp aria-hidden className="size-4" />
                </Button>
                <Button
                  ref={(element) => {
                    if (element) buttons.current.set(`${host.id}:1`, element);
                    else buttons.current.delete(`${host.id}:1`);
                  }}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(TOUCH_ICON_BUTTON, "text-muted-foreground md:size-8")}
                  aria-label={`Move ${host.label} down`}
                  title={`Move ${host.label} down`}
                  disabled={index === hosts.length - 1}
                  onClick={() => move(host, index, 1)}
                >
                  <ArrowDown aria-hidden className="size-4" />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
