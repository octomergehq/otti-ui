import { z } from "zod";
import { defineWebMCPTool, useWebMCPTool } from "./use-webmcp-tool";
import { useWebMCPAccount } from "./page-tools";

const composerState = defineWebMCPTool({
  name: "r5d_composer_state",
  description: "Read compact state of the visible chat composer: target, model, worker, agent status, draft length, attachments and send readiness. Does not return message text or credentials.",
  schema: z.strictObject({}),
  readOnly: true,
});
const setDraft = defineWebMCPTool({
  name: "r5d_set_draft",
  description: "Set the visible Message draft without sending it. Preserves attachments and selections. Replacing a different nonempty draft requires replaceExisting=true. Use the Send button separately.",
  schema: z.strictObject({
    text: z.string().max(32000).describe("New draft text; empty clears the draft"),
    replaceExisting: z.boolean().default(false).describe("Explicitly allow replacing a different nonempty draft"),
  }),
  readOnly: false,
});

export function useComposerTools(options: {
  scope: string | null;
  summary: Record<string, unknown>;
  text: string;
  disabled: boolean;
  pendingSend: boolean;
  setText: (text: string) => void;
}) {
  const account = useWebMCPAccount();
  const scope = account && options.scope ? `${account}:${options.scope}` : null;
  useWebMCPTool(composerState, () => options.summary, scope);
  useWebMCPTool(setDraft, ({ text, replaceExisting }) => {
    if (options.disabled) throw new Error("The composer is busy or unavailable. Wait or resolve the visible notice first.");
    if (options.pendingSend) throw new Error("A previous send is unresolved. Resolve it in the UI before replacing its draft.");
    if (options.text && options.text !== text && !replaceExisting) throw new Error("A draft already exists. Review it in Message and pass replaceExisting=true only to replace it.");
    options.setText(text);
    return { draftCharacters: text.length, sent: false };
  }, scope);
}
