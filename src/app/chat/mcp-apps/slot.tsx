import { useCallback } from "react";
import { Layers, Play } from "lucide-react";
import { useMcpAppEntries, useMcpApps } from "./context";
import { FRAME_HEADER_HEIGHT } from "./host-context";
import { mcpCallLabel, viewResourceUri } from "./tool-names";

/**
 * Where an MCP call's view sits in the transcript. A live inline view is
 * drawn by the overlay layer on top of this slot; a view that is not live is
 * offered here on explicit request (historical views never mount by
 * themselves; see `useAutoMount` for the one that does). `input` is the
 * call's input, which names its server and tool.
 */
export function McpAppSlot({ toolCallId, input, output }: { toolCallId: string; input: unknown; output?: unknown }) {
  const apps = useMcpApps();
  const entries = useMcpAppEntries(apps?.store);
  const entry = entries.get(toolCallId);
  const store = apps?.store;
  const slotRef = useCallback((element: HTMLDivElement | null) => store?.registerSlot(toolCallId, element), [store, toolCallId]);

  if (!apps?.enabled || !store) return null;
  const label = entry?.label ?? mcpCallLabel(input, output);
  if (!entry || entry.closing) {
    if (viewResourceUri(output) === null) return null;
    return (
      <div className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground" data-mcp-app-placeholder={toolCallId}>
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          Interactive view · <span className="text-foreground">{label}</span>
        </span>
        <button
          type="button"
          disabled={entry?.closing}
          onClick={() => store.activate(toolCallId, "user", label)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-foreground hover:bg-muted disabled:cursor-default disabled:opacity-50"
        >
          <Play className="h-3 w-3" />
          Show view
        </button>
      </div>
    );
  }
  if (entry.failure) {
    return (
      <div role="status" className="flex w-full items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1">View unavailable: {entry.failure} The result is shown as text.</span>
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded-sm underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            store.remove(toolCallId);
            store.activate(toolCallId, "user", label);
          }}
        >
          Retry
        </button>
      </div>
    );
  }
  if (entry.displayMode !== "inline") {
    return (
      <div className="flex w-full items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground" data-mcp-app-away={toolCallId}>
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          {label} is shown {entry.displayMode === "pip" ? "in picture-in-picture" : "fullscreen"}.
        </span>
        <button type="button" className="shrink-0 cursor-pointer rounded-sm underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => store.setDisplayMode(toolCallId, "inline")}>
          Show here
        </button>
      </div>
    );
  }
  return <div ref={slotRef} data-mcp-app-slot={toolCallId} className="w-full" style={{ height: FRAME_HEADER_HEIGHT + entry.height }} />;
}
