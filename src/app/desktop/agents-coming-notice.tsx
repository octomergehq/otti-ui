/**
 * What the composer says in the desktop app while the account has no model and this computer's coding agents are on their
 * way: that they are being downloaded, that their sign-in waits for the person, or that they didn't connect. Nobody has to
 * wait for them in the setup, so somebody can be in New Chat before they are in. As soon as one can take a chat, the
 * composer's models are read again, and the notice goes. In a browser it says nothing.
 */
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ChatBanner } from "@/app/chat/chat-banner";
import { agentsState, openApproval } from "@/app/onboarding/desktop/AgentsHere";
import { useSetupHere } from "@/app/onboarding/desktop/setup-here";
import { refreshAgentHosts, useAgentHosts } from "@/app/settings/agents/agent-hosts-api";
import { agentLabel, listText } from "@/app/settings/agents/agent-names";
import { AGENT_KINDS } from "../../../shared/agent-hosts";
import { COMPOSER_ACTION, ComposerNotice } from "./no-computer-notice";

export function AgentsComingNotice() {
  const here = useSetupHere();
  const hosts = useAgentHosts({ enabled: !!here, refetchInterval: 5000 }).data?.hosts;
  const agents = here ? agentsState(here, hosts ?? []) : null;
  const usable = agents?.usable.length ?? 0;
  useEffect(() => {
    if (usable) void refreshAgentHosts();
  }, [usable]);

  // On Windows the app doesn't start them: the person does, in PowerShell.
  if (!here || !agents || here.platform === "win32") return null;
  const { phase, problem, start } = here.connect;
  const { code } = agents;
  if (code)
    return (
      <ComposerNotice
        text={
          <>
            Approve your agents on this computer. Your browser shows the same code: <span className="font-mono font-medium">{code}</span>
          </>
        }
      >
        <Button type="button" size="sm" className={COMPOSER_ACTION} onClick={() => openApproval(code)}>
          Approve in your browser
        </Button>
      </ComposerNotice>
    );
  if (phase === "failed")
    return (
      <ComposerNotice text={`Your agents didn't connect.${problem ? ` ${problem}` : ""}`}>
        <Button type="button" size="sm" className={COMPOSER_ACTION} onClick={start}>
          Try again
        </Button>
      </ComposerNotice>
    );
  // The app's question can be about this computer too, whose notice then points to it.
  if (phase === "asking") return here.worker.phase === "asking" ? null : <ChatBanner type="info" role="status" message="Choose Allow in the question on your screen." />;
  if (!agents.underWay) return null;
  const downloading = AGENT_KINDS.filter((kind) => agents.progress.agents[kind] === "downloading").map(agentLabel);
  return <ChatBanner type="info" role="status" message={downloading.length ? `Downloading ${listText(downloading)}…` : "Connecting your agents…"} />;
}
