/** A step's title and what its closed card says, inside the desktop app: where agents work rather than a worker, and
 * what the app is doing for the step meanwhile. */
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { agentLabel, listText } from "@/app/settings/agents/agent-names";
import type { AgentHostsResponse } from "../../../../shared/agent-hosts";
import type { OnboardingStep } from "../../../../shared/onboarding";
import { workspaceWorkers, type OnboardingFacts, type StepStatus } from "../onboarding-state";
import { NameCode } from "../onboarding-ui";
import { agentsState } from "./AgentsHere";
import { computerState } from "./ComputerHere";
import type { SetupHere } from "./setup-here";

/** The step's title inside the app; null where it is the same as in a browser. */
export function hereTitle(step: OnboardingStep): string | null {
  return step === "host" ? "Where your agents work" : null;
}

function Working({ children }: { children: ReactNode }) {
  return (
    <span role="status" className="inline-flex items-center gap-1.5">
      <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin" />
      {children}
    </span>
  );
}

/** What the step's closed card says inside the app; null where it is the same as in a browser. */
export function hereSummary(step: OnboardingStep, status: StepStatus, here: SetupHere, facts: OnboardingFacts, agentHosts: AgentHostsResponse | null): ReactNode {
  if (step === "models") {
    const agents = agentsState(here, agentHosts?.hosts ?? []);
    const offer = status === "todo" ? "Claude Code, Codex and Antigravity, or an API key" : null;
    // On Windows the app starts none yet: they connect from PowerShell.
    if (here.platform === "win32" && !agents.host) return offer;
    if (agents.code) return "Waiting for your approval";
    if (agents.underWay) return <Working>{here.connect.phase === "asking" ? "Waiting for you to allow it" : "Downloading your agents"}</Working>;
    if (here.connect.phase === "failed" && !agents.host) return "Your agents didn't connect";
    if (agents.unread) return "Connected";
    if (agents.usable.length) return `${listText(agents.usable.map((agent) => agentLabel(agent.kind)))} on this computer`;
    return agents.host && status === "todo" ? "None of your agents is signed in yet" : offer;
  }
  if (step === "host" && here.keepsProjects) {
    const computer = computerState(here, facts);
    if (computer.git === "missing") return "Git is missing";
    if (computer.connected && computer.worker && workspaceWorkers(facts.workers).length === 1)
      return (
        <>
          This computer, named <NameCode>{computer.worker.label}</NameCode>
          {computer.git === "old" ? ". Its Git is old" : null}
        </>
      );
    if (computer.underWay) return <Working>{here.worker.phase === "asking" ? "Waiting for you to allow it" : "Connecting this computer"}</Working>;
    if (here.worker.phase === "failed") return "This computer didn't connect";
    return status === "todo" ? "This computer, or a server" : null;
  }
  if (step === "host") return status === "todo" ? "This computer, or a server" : null;
  if (step === "browser") {
    const { phase } = here.browser;
    if (phase === "asking" || phase === "installing" || phase === "starting") return <Working>Connecting Google Chrome</Working>;
    if (phase === "running") return "Google Chrome on this computer";
    return status === "todo" ? "A Google Chrome of their own for your agents" : null;
  }
  return step === "ready" && status === "todo" ? "Your first task" : null;
}
