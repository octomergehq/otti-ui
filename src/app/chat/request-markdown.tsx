import { cn } from "@/lib/utils";
import { SessionMentionMarkdown } from "./user-message-content";

/**
 * The agent's words in its requests to the user: a question, an option's
 * label or description, an answered question, and the description of
 * an environment value it asks for. They are Markdown, rendered as the
 * agent's messages are, and their links act as the chat's do: a worker file
 * opens in the viewer, a tab link brings its tab to the front, a session it
 * names reads as a chip, and any other link opens in a new tab.
 *
 * `compact` sets the forms' small print (option and environment value
 * descriptions, answers and notes) in extra-small type, inline code included.
 */
export function RequestMarkdown({ text, compact = false, className }: { text: string; compact?: boolean; className?: string }) {
  return (
    <SessionMentionMarkdown
      content={text}
      className={cn(
        "prose prose-sm max-w-none dark:prose-invert [overflow-wrap:anywhere] [&_p]:mb-2 [&_p:last-child]:mb-0",
        compact && "text-xs [&_code]:text-xs",
        className,
      )}
    />
  );
}
