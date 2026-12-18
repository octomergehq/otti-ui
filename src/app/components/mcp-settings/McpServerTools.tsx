import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { TOUCH_SWITCH } from "@/app/settings/settings-ui";
import type { McpServerView } from "../../../../shared/mcp-servers";
import { formatMcpTime, TOOL_BADGE_CLASSES, toolBadges } from "./mcp-settings-model";

interface McpServerToolsProps {
  server: McpServerView;
  busy: boolean;
  onToggleTool: (toolName: string, enabled: boolean) => void;
}

/** The server's cached tool list with a per-tool switch backed by `disabledTools`. */
export function McpServerTools({ server, busy, onToggleTool }: McpServerToolsProps) {
  const [open, setOpen] = useState(false);
  const disabled = new Set(server.disabledTools);
  const enabledCount = server.tools.filter((tool) => !disabled.has(tool.name)).length;
  const fetchedAt = formatMcpTime(server.toolsFetchedAt);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border bg-muted/20">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start gap-2 px-3 py-2 text-left md:min-h-9">
          {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
          <span className="font-medium">Tools ({server.tools.length})</span>
          {server.tools.length > 0 && (
            <span className="truncate text-xs font-normal text-muted-foreground">
              {enabledCount} enabled{fetchedAt ? ` · fetched ${fetchedAt}` : ""}
            </span>
          )}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t px-3 py-3">
        {server.toolsFetchedAt === null ? (
          <p className="text-sm text-muted-foreground">Tools have not been fetched yet. Refresh the server to discover its tools.</p>
        ) : server.tools.length === 0 ? (
          <p className="text-sm text-muted-foreground">This server did not list any tools.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              Titles, descriptions and annotations are provided by the server and are untrusted. Annotations are hints, never permissions.
            </p>
            <ul className="space-y-2" aria-label={`${server.name} tools`}>
              {server.tools.map((tool) => {
                const enabled = !disabled.has(tool.name);
                const badges = toolBadges(tool);
                return (
                  <li key={tool.name} className={cn("min-w-0 space-y-2 rounded-md border bg-background p-3", !enabled && "opacity-70")}>
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <code className="block break-all text-sm font-medium">{tool.name}</code>
                        {!tool.offered && <p className="text-xs text-muted-foreground">Not offered to agents.</p>}
                        {tool.title && <p className="break-words text-sm">{tool.title}</p>}
                      </div>
                      <Switch
                        aria-label={`Enable tool ${tool.name}`}
                        className={TOUCH_SWITCH}
                        checked={enabled}
                        disabled={busy}
                        onCheckedChange={(checked) => onToggleTool(tool.name, checked)}
                      />
                    </div>
                    {badges.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {badges.map((badge) => (
                          <Badge key={badge.label} variant="outline" className={TOOL_BADGE_CLASSES[badge.tone]} title={badge.title}>
                            {badge.label}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {tool.unavailableReason && (
                      <p className="break-words text-xs text-amber-700 dark:text-amber-400">Unavailable to agents: {tool.unavailableReason}</p>
                    )}
                    {tool.description && (
                      <div className="space-y-1">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Description provided by the server</p>
                        <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-sm text-muted-foreground">{tool.description}</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
