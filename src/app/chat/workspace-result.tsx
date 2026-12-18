import type { WorkspaceToolResult } from "../../../shared/agent-tool-results";
import { CheckCircle, AlertTriangle, GitBranch } from "lucide-react";
import { cn } from "@/lib/utils";
import { JsonBox, PartDisclosure, useToolPart } from "./tool-code-box";
import { useNamesWorkers } from "./chat-access";

const object = (value: unknown): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value : {};
export function WorkspaceResultView({ result }: { result: WorkspaceToolResult }) {
  // Inside a tool part the result is flat: the part's header names it.
  const flat = useToolPart();
  // A teammate's read names no worker.
  const workerLabel = useNamesWorkers() ? result.workerLabel : undefined;
  const workbench = object(result.workbench);
  const blocked = object(result.blocked);
  const initialized = result.initialized;
  const runs = Object.entries(object(result.runs)).filter(([, run]) => !["completed", "cancelled", "rejected_capacity"].includes(object(run).state));
  const head = result.head;
  const title = result.type === "workspace_publish" ? "Workspace synchronization" : "Workspace status";
  return <div className={cn("space-y-1.5 text-xs", !flat && "my-2 rounded-md border p-3")}>
    <div className="flex items-center gap-2 font-medium"><GitBranch className="size-3.5 text-muted-foreground" />{title}{workerLabel && <span className="font-normal text-muted-foreground">· {workerLabel}</span>}</div>
    <div className="flex items-center gap-2">{blocked.code ? <AlertTriangle className="size-3.5 shrink-0 text-amber-700 dark:text-amber-400" /> : <CheckCircle className="size-3.5 shrink-0 text-muted-foreground" />}
      <span>{blocked.code ? blocked.message ?? String(blocked.code).replaceAll("_", " ") : initialized === false ? "Workspace is initializing" : initialized === true ? "Workspace ready · no sync blockers" : "Synchronization result recorded"}</span></div>
    {workbench.cwd && <div className="break-all text-muted-foreground">Directory: <span className="font-mono text-[11.5px] text-slate-700 dark:text-slate-200">{String(workbench.cwd)}</span></div>}
    {typeof head === "string" && <div className="text-muted-foreground">Snapshot: <code className="font-mono text-[11.5px] text-slate-700 dark:text-slate-200" title={head}>{head.slice(0, 12)}</code></div>}
    {blocked.operationId && <div className="break-all">Operation requiring reconciliation: <code className="font-mono text-[11.5px]">{String(blocked.operationId)}</code></div>}
    {runs.length > 0 && <div>{runs.length} active or unsettled command(s)<ul className="list-disc pl-5">{runs.map(([id, run]) => <li key={id}><code className="font-mono text-[11.5px]">{id}</code>: {String(object(run).state)}</li>)}</ul></div>}
    <PartDisclosure label="Technical details" expansionKey="workspace-details"><JsonBox value={result} expansionKey="workspace-details" /></PartDisclosure>
  </div>;
}
