import { z } from "zod";
import { defineWebMCPTool, useWebMCPTool } from "./use-webmcp-tool";
import { useWebMCPAccount } from "./page-tools";
import type { NewChatSelection } from "@/app/chat/new-chat-selection";

const choices = defineWebMCPTool({
  name: "r5d_new_chat_choices",
  description: "List a bounded page of projects or the selected project's branches from New Chat. Includes current selection (workspace: true when no project is selected, so the next chat is one without a project, in Chats) and loading/error state.",
  schema: z.strictObject({
    list: z.enum(["projects", "branches"]).describe("Which selector's choices to list"),
    query: z.string().max(200).default("").describe("Case-insensitive name filter"),
    offset: z.number().int().min(0).default(0).describe("Offset into filtered choices"),
  }),
  readOnly: true,
});
const selectTarget = defineWebMCPTool({
  name: "r5d_select_chat_target",
  description: "Select a project and/or a loaded branch in New Chat, or no project (workspace: true) so the next chat is one without a project, in Chats, working in the account's workspace. Project-only selection loads its branches. Does not create a chat or send the draft.",
  schema: z.strictObject({
    workspace: z.literal(true).optional().describe("No project: the next chat is one in Chats. Give it alone, without project or branch"),
    project: z.string().min(1).max(200).optional().describe("Exact project slug or id from r5d_new_chat_choices; omitted keeps current project"),
    branch: z.string().min(1).max(500).optional().describe("Exact branch name from the selected project's loaded choices"),
  })
    .refine((input) => input.workspace !== undefined || input.project !== undefined || input.branch !== undefined, "Provide workspace, project or branch")
    .refine((input) => input.workspace === undefined || (input.project === undefined && input.branch === undefined), "Give workspace alone, without project or branch"),
  readOnly: false,
});

export function useNewChatTools(state: {
  projects: Array<{ id: string; slug: string }>;
  branches: Array<{ branchName: string }>;
  /** No project is selected: the next chat is a workspace chat. */
  workspace: boolean;
  projectId: string;
  branchName: string;
  projectsLoading: boolean;
  branchesLoading: boolean;
  projectsError: boolean;
  branchesError: boolean;
  disabled: boolean;
  select: (value: NewChatSelection) => void;
}) {
  const account = useWebMCPAccount();
  useWebMCPTool(choices, ({ list, query, offset }) => {
    const entries = list === "projects" ? state.projects.map(({ id, slug }) => ({ id, name: slug })) : state.branches.map(({ branchName }) => ({ name: branchName }));
    const filtered = entries.filter((entry) => entry.name.toLowerCase().includes(query.toLowerCase()));
    return {
      selection: { workspace: state.workspace, projectId: state.projectId, branchName: state.branchName },
      loading: list === "projects" ? state.projectsLoading : state.branchesLoading,
      error: list === "projects" ? state.projectsError : state.branchesError,
      choices: filtered.slice(offset, offset + 25),
      total: filtered.length,
      nextOffset: offset + 25 < filtered.length ? offset + 25 : null,
    };
  }, account);
  useWebMCPTool(selectTarget, ({ workspace, project, branch }) => {
    if (workspace) {
      if (state.disabled) throw new Error("Selection is unavailable while a message is being sent. Wait and try again.");
      state.select({ workspace: true });
      return { selectedProject: null, workspace: true, requestedBranch: null };
    }
    if (state.disabled || state.projectsLoading || state.projectsError) throw new Error("Project selection is unavailable. Wait for loading/sending or use the page's Retry control.");
    if (project === undefined && state.workspace) throw new Error("No project is selected. Select a project first, then its branch.");
    const selected = state.projects.find((entry) => project === undefined ? entry.id === state.projectId : entry.id === project || entry.slug === project);
    if (!selected) throw new Error("Project not found. Read r5d_new_chat_choices.");
    if (branch !== undefined) {
      if (selected.id !== state.projectId || state.branchesLoading || state.branchesError) throw new Error("Select the project first, then wait for its branch choices to load.");
      if (!state.branches.some((entry) => entry.branchName === branch)) throw new Error("Branch not found among available choices.");
    }
    const branchName = branch ?? (selected.id === state.projectId ? state.branchName : "");
    state.select({ projectId: selected.id, branchName });
    return { selectedProject: selected.slug, workspace: false, requestedBranch: branchName || null };
  }, account);
}
