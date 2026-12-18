/**
 * Add connection, step one: the provider type, then that type's form.
 * With `router`, where this r5d has Open LLM Router's client, Open LLM
 * Router (the models the person's account there offers) is one
 * of the choices.
 */
import { ChevronRight, Cloud, Globe, KeyRound, Route, type LucideIcon } from "lucide-react";
import { ResponsiveSheet } from "../settings-ui";
import type { ConnectionProvider } from "./connections";

/** What Add connection can add: a provider type's form, or Open LLM Router. */
export type ConnectionChoice = ConnectionProvider | "open_llm_router";

const CHOICES: { type: ConnectionChoice; title: string; description: string; icon: LucideIcon }[] = [
  { type: "anthropic_api_key", title: "Anthropic API key", description: "Claude models with your Anthropic key.", icon: KeyRound },
  { type: "openai_api_key", title: "OpenAI API key", description: "GPT models with your OpenAI key.", icon: KeyRound },
  { type: "bedrock", title: "AWS Bedrock", description: "Models in your AWS account, with an access key.", icon: Cloud },
  { type: "openai_compatible", title: "OpenAI-compatible", description: "Any endpoint that speaks the OpenAI API, such as a proxy.", icon: Globe },
];
const ROUTER_CHOICE = {
  type: "open_llm_router",
  title: "Open LLM Router",
  description: "The models your Open LLM Router account offers.",
  icon: Route,
} as const;

export function AddConnectionSheet({ onChoose, onClose, router = false }: { onChoose: (type: ConnectionChoice) => void; onClose: () => void; router?: boolean }) {
  const choices = router ? [...CHOICES, ROUTER_CHOICE] : CHOICES;
  return (
    <ResponsiveSheet open onOpenChange={(open) => !open && onClose()} title="Add connection" description="Choose where the models come from.">
      <ul className="grid gap-2" aria-label="Connection types">
        {choices.map((choice) => (
          <li key={choice.type}>
            <button
              type="button"
              onClick={() => onChoose(choice.type)}
              className="flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <choice.icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{choice.title}</span>
                <span className="block text-xs text-muted-foreground">{choice.description}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60" />
            </button>
          </li>
        ))}
      </ul>
    </ResponsiveSheet>
  );
}
