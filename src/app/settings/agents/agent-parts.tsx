/**
 * Small pieces of Settings → Your agents: Octomerge Connect's mark, a host's mark
 * and connection, a command inline in a sentence, and a connector's note
 * about an agent, as the page and the connect sheet show them.
 */
import { Laptop, Server } from "lucide-react";
import { cn } from "@/lib/utils";
import { isServerPlatform } from "./agent-names";

/**
 * Octomerge Connect's mark (packages/r5d-connector/assets/otti-connect-mark.svg):
 * Otti with a plug at the end of each arm. Decorative: its name stands next
 * to it.
 */
export function OttiConnectMark({ className }: { className?: string }) {
  return (
    <svg viewBox="-1 2 66 64" aria-hidden focusable="false" className={cn("size-4 shrink-0", className)}>
      <path
        d="M27.5 31A55.11 55.11 0 0 1 22 55M21.5 30A14.54 14.54 0 0 1 8 44.5M36.5 31A55.11 55.11 0 0 0 42 55M42.5 30A14.54 14.54 0 0 0 56 44.5"
        fill="none"
        stroke="#8b5cf6"
        strokeWidth="5.6"
        strokeLinecap="round"
      />
      <circle cx="32" cy="20" r="16" fill="#06b6d4" />
      <path d="M23.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0ZM35.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0Z" fill="#fff" />
      {[
        [8, 44.5],
        [22, 55],
        [42, 55],
        [56, 44.5],
      ].map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <circle cx={cx} cy={cy} r="6.6" fill="#fff" stroke="#06b6d4" strokeWidth="2.6" />
          <circle cx={cx} cy={cy} r="2.3" fill="#8b5cf6" />
        </g>
      ))}
    </svg>
  );
}

/** A host's mark: a server for Linux, a laptop for a Mac or a PC. */
export function HostIcon({ platform, className }: { platform: string; className?: string }) {
  const Icon = isServerPlatform(platform) ? Server : Laptop;
  return <Icon aria-hidden className={cn("size-4 shrink-0", className)} />;
}

/** A host's connection as a dot and a word, for the order's rows. */
export function ConnectionDot({ connected, className }: { connected: boolean; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", connected ? "bg-emerald-500" : "bg-muted-foreground/40", className)} />;
}

/** Whether a command is too long to select by hand, such as the path of Octomerge Connect's own copy of an agent. */
export const isLongCommand = (command: string) => command.length > 40;

/**
 * A command the person runs in a terminal, inline in a sentence. A short one never wraps at its spaces or hyphens; a
 * long one wraps anywhere rather than leave its column.
 */
export function InlineCommand({ children }: { children: string }) {
  return (
    <code className={cn("rounded bg-muted px-1 py-0.5 font-mono text-[0.92em] text-foreground", isLongCommand(children) ? "[overflow-wrap:anywhere]" : "whitespace-nowrap")}>{children}</code>
  );
}

/**
 * A connector's note about an agent (`AgentReport.detail`: why it can't run, what to run), or the server's why one
 * couldn't take a turn, as text: what it puts in backticks reads as a command. Untrusted text from the person's
 * computer, never markup.
 */
export function AgentNote({ text, className }: { text: string; className?: string }) {
  const parts = text.split("`");
  // An odd number of backticks leaves the last one unclosed: it is text.
  const closed = parts.length % 2 === 1;
  return (
    <p className={cn("text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]", className)}>
      {parts.map((part, index) => (index % 2 === 1 && (closed || index < parts.length - 1) ? <InlineCommand key={index}>{part}</InlineCommand> : <span key={index}>{index % 2 === 1 ? `\`${part}` : part}</span>))}
    </p>
  );
}
