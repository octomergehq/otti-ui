/**
 * How a question's choices look, in the questions panel and in its read-only
 * view: a card per choice, with a mark that fills when the choice is
 * chosen (a circle where one option is chosen, a square with a check where
 * several may be), and an option's label, the agent's recommendation and the
 * option's description, all Markdown.
 */
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { QuestionOption } from "../../../shared/conversation";
import { RequestMarkdown } from "./request-markdown";

/** A choice's card: outlined and tinted when chosen; one the user can choose lights up under the pointer. */
export function choiceCardClass(selected: boolean, choosable: boolean): string {
  return cn(
    "relative flex items-start gap-3 rounded-lg border p-3 text-left text-foreground",
    selected ? "border-primary bg-primary/10" : cn("border-border bg-muted/30", choosable && "hover:border-primary/50 hover:bg-muted/50"),
  );
}

/** A choice's mark, filled when the choice is chosen: a circle, or a square with a check where several may be chosen. */
export function ChoiceMark({ selected, multiple = false }: { selected: boolean; multiple?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border-2",
        multiple ? "rounded-[4px]" : "rounded-full",
        selected ? "border-primary bg-primary" : "border-muted-foreground",
      )}
    >
      {selected && (multiple ? <Check className="h-3 w-3 text-primary-foreground" strokeWidth={3.5} /> : <span className="h-2 w-2 rounded-full bg-primary-foreground" />)}
    </span>
  );
}

/** An option's label, the agent's recommendation and the option's description. */
export function OptionText({ option, recommended }: { option: QuestionOption; recommended: boolean }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <RequestMarkdown text={option.label} className="min-w-0 text-sm font-medium text-foreground" />
        {recommended && <Badge variant="secondary">Recommended</Badge>}
      </div>
      {option.description && <RequestMarkdown text={option.description} compact className="mt-0.5 text-muted-foreground" />}
    </>
  );
}
