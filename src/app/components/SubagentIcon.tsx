/**
 * A sub-agent's idle icon, where main sessions show a chat icon. The lists show sub-agents as a tree under the
 * sessions that started them (src/app/sidebar/subagent-tree.ts).
 */
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";

/** The idle icon of a subagent row, where main sessions show a chat icon. */
export function SubagentIcon({ className }: { className?: string }) {
  return <Bot className={cn("h-3 w-3 flex-shrink-0 text-muted-foreground/70", className)} aria-label="Sub-agent" />;
}
