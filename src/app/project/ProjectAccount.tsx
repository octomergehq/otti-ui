/**
 * What is about one project works on that project's account: on a team's own project, the team's (its workers and
 * their repairs, its secrets, its Git access), else the person's own. The page beside the sidebar and its header are in
 * it, by the project in the address, and so is New Chat, by the project it starts a chat in. The page of a chat without a
 * project (`chatId`) works on the account that has the chat: a team's, for the chat that repairs one of its workers.
 */
import type { ReactNode } from "react";
import { api } from "@/api/client";
import { AccountScope } from "@/app/account-scope";
import { chatSessionQueryOptions } from "@/app/chat/chat-session-registry";
import { WorkspaceRemediationProvider } from "@/app/workspace-remediation";
import { useChatTeam, useProjectTeam } from "./project-team";

export function ProjectAccount({ projectId, chatId, enabled = true, children }: { projectId: string | null | undefined; chatId?: string; enabled?: boolean; children: ReactNode }) {
  const ofProject = useProjectTeam(enabled ? projectId : null);
  // The page reads its chat with the same query.
  const chat = api.getChatSession.useQuery({ ...chatSessionQueryOptions(chatId ?? "", { enabled: enabled && !!chatId }), notifyOnChangeProps: ["data"] });
  const ofChat = useChatTeam(chatId && chat.data?.status === 200 ? chat.data.payload.target : null);
  return (
    <AccountScope team={ofProject ?? ofChat}>
      <WorkspaceRemediationProvider enabled={enabled}>{children}</WorkspaceRemediationProvider>
    </AccountScope>
  );
}
