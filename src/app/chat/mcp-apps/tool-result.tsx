import { ChevronDown, ChevronRight, Layers } from "lucide-react";
import { useContext } from "react";
import { WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { artifactFileUrl } from "@/lib/worker-file";
import { useChatExpansion } from "../chat-expansion-state";
import { useChatAccess } from "../chat-access";
import { FallbackImage, storedImageUrl, useSessionMediaBase } from "../stored-images";
import type { McpToolOutput } from "../../../../shared/mcp-apps";
import { mcpToolOutputWaitsForUser } from "../../../../shared/mcp-apps";
import { McpElicitationCard } from "./elicitation";
import { CodeBox, useToolPart } from "../tool-code-box";
import { inDesktop } from "@/app/desktop/bridge";
import { BrowserOnlyNote } from "@/app/desktop/browser-only-pages";

const ARTIFACT_PREFIX = "$OTTI_ROOT/artifacts/$OTTI_SESSION_ID/";
const IMAGE_TYPES = /^image\/(?:png|jpeg|gif|webp)$/;

type Artifact = { path: string; href: string | null; label: string };
type Block =
  | { kind: "text"; text: string }
  | { kind: "image"; sources: Array<string | null>; alt: string }
  | { kind: "note"; text: string; artifacts?: Artifact[] };

/** Where a result's saved files and images are read. */
type Sources = {
  sessionId: string | undefined;
  /** The node of the message, whose worker reads its files; undefined for the selected worker. */
  node: string | undefined;
  /** A team reader reads no worker files. */
  readOnly: boolean;
  /** The session routes stored images are read through. */
  mediaBase: string;
  /** Digests of the images model requests delivered (`modelImages`): the server stored those. */
  delivered: ReadonlySet<string>;
};

const str = (value: unknown) => (typeof value === "string" ? value : "");

function formatSize(size: unknown): string {
  if (typeof size !== "number" || !Number.isFinite(size) || size < 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

/** A session artifact the MCP client saved (`$OTTI_ROOT/artifacts/$OTTI_SESSION_ID/<file>`), served by r5d itself
 * from the worker the message ran on, to its owner only. Any other path, such as one from before `$OTTI_ROOT`
 * (a clean cut), shows as written, with no link. */
function artifactAt(value: unknown, sources: Sources): Artifact | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const path = str(record.path);
  if (!path) return null;
  const relative = path.startsWith(ARTIFACT_PREFIX) ? path.slice(ARTIFACT_PREFIX.length) : "";
  const safe = !!relative && relative.split("/").every((segment) => segment && segment !== "." && segment !== "..");
  const size = formatSize(record.size);
  return {
    path,
    href: safe && sources.sessionId && !sources.readOnly ? artifactFileUrl(sources.sessionId, relative, { node: sources.node }) : null,
    label: `${relative || path}${size ? ` (${size})` : ""}`,
  };
}

/** One part of the model-visible MCP output (the server's `McpContentPart`). */
function blockOf(part: unknown, sources: Sources): Block {
  if (!part || typeof part !== "object") return { kind: "note", text: "[unsupported content]" };
  const value = part as Record<string, unknown>;
  const artifactOf = (entry: unknown) => artifactAt(entry, sources);
  switch (value.type) {
    case "text":
      return { kind: "text", text: `${str(value.text)}${value.truncated === true ? "\n[truncated]" : ""}` };
    case "image": {
      const artifact = artifactOf(value.artifact);
      // A delivered image shows as the server stored it for the model; the owner falls back to the saved file.
      const sha256 = value.artifact && typeof value.artifact === "object" ? (value.artifact as Record<string, unknown>).sha256 : undefined;
      const stored = typeof sha256 === "string" && sources.delivered.has(sha256) ? storedImageUrl(sources.mediaBase, sources.sessionId, sha256) : null;
      if ((stored || artifact?.href) && IMAGE_TYPES.test(str(value.mimeType)))
        return { kind: "image", sources: [stored, artifact?.href ?? null], alt: "Image returned by the MCP tool" };
      return { kind: "note", text: `[image ${str(value.mimeType)}]`.replace(" ]", "]"), ...(artifact ? { artifacts: [artifact] } : {}) };
    }
    case "audio": {
      const artifact = artifactOf(value.artifact);
      return { kind: "note", text: `[audio ${str(value.mimeType)}]`.replace(" ]", "]"), ...(artifact ? { artifacts: [artifact] } : {}) };
    }
    case "resource": {
      if (typeof value.text === "string") return { kind: "text", text: value.text };
      const artifacts = (Array.isArray(value.artifacts) ? value.artifacts : []).map((entry) => artifactOf(entry)).filter((entry): entry is Artifact => !!entry);
      const label = [str(value.name), str(value.uri)].filter(Boolean).join(" ");
      return { kind: "note", text: `[resource${label ? `: ${label}` : ""}]${typeof value.error === "string" ? ` ${value.error}` : ""}`, artifacts };
    }
    case "file": {
      // A SEP-2631 file output: downloaded into an artifact, or metadata with the reason it was not.
      const artifact = artifactOf(value.artifact);
      const details = [str(value.mimeType), formatSize(value.size)].filter(Boolean).join(", ");
      const label = `[file${value.name ? `: ${str(value.name)}` : ""}${details ? ` (${details})` : ""}]`;
      return { kind: "note", text: `${label}${typeof value.error === "string" ? ` ${value.error}` : ""}`, ...(artifact ? { artifacts: [artifact] } : {}) };
    }
    case "omitted":
      return { kind: "note", text: `[omitted: ${str(value.reason)}]` };
    default:
      return { kind: "note", text: "[unsupported content]" };
  }
}

/**
 * The result of an MCP tool call, as the model received it. Views are an
 * addition; this is also the fallback when a view cannot be shown. Content is
 * third-party data: it is rendered as text, and saved images and files only
 * through r5d's own URLs: a delivered image from the copy the server stored
 * for the model, and, for the owner, the artifacts on the worker the message
 * ran on. A call whose server asked the user for
 * input shows the request instead (the agent goes on meanwhile); inside
 * the desktop app, where an MCP server's requests are a browser session's, a note
 * that opens the chat in the browser.
 */
export function McpToolResultView({ output, sessionId, toolCallId }: { output: McpToolOutput; sessionId?: string; toolCallId?: string }) {
  // Latest's preview answers nothing: the request is answered in the chat.
  const access = useChatAccess();
  const preview = !access.readOnly && access.preview === true;
  if (mcpToolOutputWaitsForUser(output)) {
    return (
      <div className="flex justify-start">
        <div className="chat-max-width w-full">
          {sessionId && toolCallId && !preview && inDesktop ? (
            <BrowserOnlyNote>
              {output.serverName} is waiting for your answer. You see and answer an MCP server&apos;s requests in your browser: they need your browser session,
              which the desktop app doesn&apos;t use.
            </BrowserOnlyNote>
          ) : sessionId && toolCallId && !preview ? (
            <McpElicitationCard sessionId={sessionId} toolCallId={toolCallId} live />
          ) : (
            <p className="text-xs text-muted-foreground">
              {output.serverName} is waiting for your answer.{preview ? " Open the chat to answer." : ""}
            </p>
          )}
        </div>
      </div>
    );
  }
  return <McpToolResultContent output={output} {...(sessionId ? { sessionId } : {})} />;
}

function McpToolResultContent({ output, sessionId }: { output: McpToolOutput; sessionId?: string }) {
  const flat = useToolPart();
  const [isExpanded, setIsExpanded] = useChatExpansion("panel");
  const origin = useContext(WorkerFileOriginContext);
  const readOnly = useChatAccess().readOnly;
  const mediaBase = useSessionMediaBase();
  const sources: Sources = {
    sessionId,
    node: origin?.nodeId,
    readOnly,
    mediaBase,
    delivered: new Set((Array.isArray(output.modelImages) ? output.modelImages : []).map((image) => str((image as { sha256?: unknown } | null)?.sha256)).filter(Boolean)),
  };
  const title = `${output.isError ? "Error from" : "Result from"} ${output.serverName}`;
  const blocks = output.content.map((part) => blockOf(part, sources));
  const error = output.isError && typeof output.error === "string" ? output.error : null;
  if (error && !blocks.some((block) => block.kind === "text" && block.text.includes(error))) blocks.unshift({ kind: "text", text: error });
  // r5d's own note on the user's answers to the server's requests (never server text).
  if (typeof output.userInput?.note === "string" && output.userInput.note) blocks.push({ kind: "note", text: output.userInput.note });
  const summary = blocks.length === 1 ? "1 item" : `${blocks.length} items`;
  // Inside a tool part the content shows open and flat; elsewhere one line opens it.
  const content = (
    <div className="min-w-0 space-y-1.5">
      {blocks.map((block, index) =>
        block.kind === "image" ? (
          <FallbackImage
            key={index}
            sources={block.sources}
            alt={block.alt}
            loading="lazy"
            className="max-h-72 max-w-full rounded-lg border border-border"
            fallback={<p className="text-xs text-muted-foreground">[image: preview unavailable]</p>}
          />
        ) : block.kind === "text" ? (
          <CodeBox key={index} text={block.text} tone={output.isError ? "failure" : undefined} expansionKey={`mcp-block:${index}`} />
        ) : (
          <div key={index} className="space-y-1 text-xs text-muted-foreground">
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{block.text}</p>
            {block.artifacts?.length ? (
              <ul className="space-y-0.5">
                {block.artifacts.map((artifact) => (
                  <li key={artifact.path} className="font-mono text-[11.5px]">
                    {artifact.href ? (
                      <a href={artifact.href} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
                        {artifact.label}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">{artifact.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ),
      )}
    </div>
  );
  if (flat) return content;
  return (
    <div className="chat-max-width w-full min-w-0">
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((value) => !value)}
        className={`inline-flex max-w-full cursor-pointer items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-sm py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          output.isError ? "text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        <Layers aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{title}</span>
        <span>({summary})</span>
        {isExpanded ? <ChevronDown aria-hidden className="size-3 shrink-0" /> : <ChevronRight aria-hidden className="size-3 shrink-0" />}
      </button>
      {isExpanded ? <div className="mt-1">{content}</div> : null}
    </div>
  );
}
