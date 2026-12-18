import { ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** The amber warning of the add flow and each server's details. */
export function McpThirdPartyWarning() {
  return (
    <Alert role="note" className="border-amber-600/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
      <ShieldAlert />
      <AlertTitle>MCP servers are third-party services</AlertTitle>
      <AlertDescription className="text-amber-900/90 dark:text-amber-200/90">
        Their instructions, tool names and tool descriptions are untrusted content written by the server. Agents in the selected projects can call
        their tools, which act with the credentials you connect here. Only connect servers you trust, and disable tools you do not want agents to use.
      </AlertDescription>
    </Alert>
  );
}
