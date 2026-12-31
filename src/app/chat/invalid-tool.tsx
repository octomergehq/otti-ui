import { Component, useId, type ReactNode } from "react";
import { AlertCircle, ChevronDown, ChevronRight } from "lucide-react";
import { useChatExpansion } from "./chat-expansion-state";
import { cn } from "@/lib/utils";
import { endlessWordClass } from "@/lib/endless-words";

import { isToolRecord } from "../../../shared/tool-display-data";
export { isToolRecord, toolEntries } from "../../../shared/tool-display-data";

export function toolItemKey(value: unknown, index: number, field = "id"): string {
  return isToolRecord(value) && typeof value[field] === "string" ? `${value[field]}:${index}` : `invalid:${index}`;
}

/** A payload as indented JSON; `shown` says what each of its strings reads as. */
export function rawToolJson(value: unknown, shown?: (text: string) => string): string {
  try {
    return JSON.stringify(value, shown && ((_key: string, entry: unknown) => (typeof entry === "string" ? shown(entry) : entry)), 2) ?? String(value);
  } catch {
    // Persisted JSON cannot be cyclic, but the last-resort renderer must not throw either.
    return "Unable to serialize this tool payload as JSON.";
  }
}

type InvalidToolProps = { kind: "call" | "result"; value: unknown };

/** Plain text only: invalid tool data must not reach a rich renderer or execute markup. */
export function InvalidTool({ kind, value }: InvalidToolProps) {
  const [expanded, setExpanded] = useChatExpansion(`invalid-tool-${kind}`);
  const id = useId();
  return (
    <div className="min-w-0 max-w-full text-xs text-muted-foreground">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        onClick={() => setExpanded(!expanded)}
        className="inline-flex max-w-full items-center gap-1.5 rounded-sm py-1 text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AlertCircle aria-hidden className="size-3.5 shrink-0" />
        <span>Invalid tool {kind}</span>
        {expanded ? <ChevronDown aria-hidden className="size-3 shrink-0" /> : <ChevronRight aria-hidden className="size-3 shrink-0" />}
      </button>
      {expanded && (
        <div id={id} className="mt-1 min-w-0">
          <p className="mb-1.5">This tool {kind} could not be displayed. Raw JSON:</p>
          <pre className={cn("max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/45 px-3 py-[9px] font-mono text-xs leading-[19px] text-slate-800 [overflow-wrap:anywhere] dark:text-slate-200", endlessWordClass(rawToolJson(value)))}>
            {rawToolJson(value)}
          </pre>
        </div>
      )}
    </div>
  );
}

type ToolRenderBoundaryProps = InvalidToolProps & { children: ReactNode; resetKey?: unknown };

/** Isolate one tool, including failures that happen only when its details are expanded. */
export class ToolRenderBoundary extends Component<ToolRenderBoundaryProps, { failed: boolean; value: unknown; resetKey: unknown }> {
  override state = { failed: false, value: this.props.value, resetKey: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: ToolRenderBoundaryProps, state: ToolRenderBoundary["state"]) {
    // Streaming and lazy body loading can replace an incomplete/invalid payload with a valid one.
    return props.value !== state.value || props.resetKey !== state.resetKey
      ? { failed: false, value: props.value, resetKey: props.resetKey }
      : null;
  }

  override render() {
    return this.state.failed ? <InvalidTool kind={this.props.kind} value={this.props.value} /> : this.props.children;
  }
}
