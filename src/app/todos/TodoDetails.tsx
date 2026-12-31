/** A to-do's details: its agent's Markdown in small print, its lists as close as the lines around them. */
import { RequestMarkdown } from "@/app/chat/request-markdown";

export function TodoDetails({ text }: { text: string }) {
  return <RequestMarkdown text={text} compact className="leading-5 text-muted-foreground [&_[data-streamdown=inline-code]]:rounded-[4px] [&_[data-streamdown=inline-code]]:px-1 [&_[data-streamdown=inline-code]]:py-px [&_[data-streamdown=inline-code]]:text-[11.5px] [&_:is(ul,ol)]:my-1.5 [&_:is(ul,ol)]:ml-0 [&_:is(ul,ol)]:list-outside [&_:is(ul,ol)]:pl-4 [&_li]:my-0.5 [&_li]:py-0 [&_li]:pl-0.5 [&_:is(th,td)]:[overflow-wrap:break-word]" />;
}
