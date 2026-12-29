/**
 * A context part's text in the context panel's reader (context-panel.tsx): Preview renders it as Markdown, Source
 * shows it as the agent receives it. One choice for every part, kept in this browser and followed by every open reader
 * and tab at once, as the Git page's diff mode is (repository-diff-mode.tsx).
 *
 * Preview formats the text without changing what it says, since the reader is there to check what the agent reads.
 * Markdown's structure renders (headings, lists, emphasis, code, tables, links), while HTML, autolinks, character
 * references and backslash escapes keep their characters: the prompt names placeholders in angle brackets (`<project>`,
 * `<session-id>`), trailers (`Otti <otti@octomerge.dev>`) and shell quoting (`'\''`) that the agent reads as written.
 * Line breaks show where the agent reads them: the platform's own sections put a paragraph on each line, so each of
 * their lines is a paragraph, and the other line breaks stay breaks, as a person's messages in the chat keep theirs
 * (remark-breaks). A link opens only a web address: the paths and placeholders the prompt links are examples for the
 * agent, shown as their text with the address as a tooltip.
 */
import { useSyncExternalStore, type ComponentProps } from "react";
import remarkBreaks from "remark-breaks";
import { defaultRehypePlugins, defaultRemarkPlugins, defaultUrlTransform, type StreamdownProps } from "streamdown";
import { ChatLinksContext } from "@/components/ui/chat-links-context";
import { MarkdownLink, Streamdown } from "@/components/ui/streamdown";
import { WorkerFileLinkContext } from "@/components/ui/worker-file-link-context";
import { endlessWordClass } from "@/lib/endless-words";
import { cn } from "@/lib/utils";
import { PreviewBoundary } from "@/project/components/TextFilePreview";
import type { ContextSectionId } from "../../../shared/context-sections";

export type ContextTextView = "preview" | "source";

const VIEW_KEY = "r5d:context-text-view";
const viewListeners = new Set<() => void>();
/** This page's choice: it holds even where storage refuses a write (a private window). */
let chosenView: ContextTextView | null = null;

function readView(): ContextTextView {
  if (chosenView) return chosenView;
  try {
    const stored = localStorage.getItem(VIEW_KEY);
    if (stored === "preview" || stored === "source") return stored;
  } catch {
    // Storage refused: nothing stored.
  }
  return "preview";
}

function subscribeView(listener: () => void) {
  viewListeners.add(listener);
  // Another tab's choice replaces this page's.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== VIEW_KEY) return;
    chosenView = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    viewListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function setContextTextView(view: ContextTextView) {
  chosenView = view;
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Kept in `chosenView` for this page.
  }
  for (const listener of viewListeners) listener();
}

export function useContextTextView(): ContextTextView {
  return useSyncExternalStore(subscribeView, readView, () => "preview");
}

type RemarkPlugins = NonNullable<StreamdownProps["remarkPlugins"]>;
type MarkdownNode = { type: string; value?: string; children?: MarkdownNode[] };
/** What a syntax tree handler of mdast-util-from-markdown is called with: its own handlers. */
type CompileContext = { config: { exit: Record<string, ((this: CompileContext, token: unknown) => void) | undefined> } };

/**
 * A backslash escape keeps its backslash: what it escapes is still text, never syntax (`\*` starts no emphasis), and
 * reads as written. The escape's text node takes the whole escape (`\*`) on leaving it, where Markdown adds only `*`.
 */
const ESCAPES_AS_WRITTEN = {
  exit: {
    characterEscape(this: CompileContext, token: unknown) {
      this.config.exit.data?.call(this, token);
    },
    characterEscapeValue() {},
  },
};

/**
 * The text's characters as written: Markdown's constructs that would replace them are off. Raw HTML and autolinks
 * (`<name>`, `<otti@octomerge.dev>`) stay text, `&lt;` stays `&lt;`, a backslash stays (`'\''`, `snake\_case`) and a
 * backslash before a line break is no break of its own.
 */
function remarkCharactersAsWritten(this: unknown) {
  const data = (this as { data(): { micromarkExtensions?: unknown[]; fromMarkdownExtensions?: unknown[] } }).data();
  (data.micromarkExtensions ??= []).push({ disable: { null: ["autolink", "htmlFlow", "htmlText", "characterReference", "hardBreakEscape"] } });
  (data.fromMarkdownExtensions ??= []).push(ESCAPES_AS_WRITTEN);
}

/** A paragraph of the document's top level as one paragraph for each of its lines (a line of spaces makes none). */
function lineParagraphs(paragraph: MarkdownNode): MarkdownNode[] {
  const paragraphs: MarkdownNode[] = [];
  let line: MarkdownNode[] = [];
  const endLine = () => {
    if (line.some((node) => node.type !== "text" || node.value?.trim())) paragraphs.push({ type: "paragraph", children: line });
    line = [];
  };
  for (const child of paragraph.children ?? []) {
    if (child.type !== "text" || !child.value || !/[\r\n]/.test(child.value)) {
      line.push(child);
      continue;
    }
    child.value.split(/\r\n|\r|\n/).forEach((text, index) => {
      if (index > 0) endLine();
      if (text) line.push({ type: "text", value: text });
    });
  }
  endLine();
  return paragraphs;
}

/** Each line of a top-level paragraph as a paragraph of its own: the platform's sections put one paragraph on each line. */
function remarkLineParagraphs() {
  return (tree: MarkdownNode) => {
    if (tree.children) tree.children = tree.children.flatMap((node) => (node.type === "paragraph" ? lineParagraphs(node) : [node]));
  };
}

const PLATFORM_TEXT: RemarkPlugins = [...Object.values(defaultRemarkPlugins), remarkCharactersAsWritten, remarkLineParagraphs, remarkBreaks];
const FILE_TEXT: RemarkPlugins = [...Object.values(defaultRemarkPlugins), remarkCharactersAsWritten, remarkBreaks];
/** The text holds no HTML (`remarkCharactersAsWritten`): no raw HTML to parse, and the sanitizer keeps URLs to safe protocols. */
const REHYPE_PLUGINS: StreamdownProps["rehypePlugins"] = Object.entries(defaultRehypePlugins)
  .filter(([name]) => name === "sanitize")
  .map(([, plugin]) => plugin);
/** The parts whose text is a person's Markdown file (an AGENTS.md) after the line that names it. */
const FILE_PARTS: ReadonlySet<string> = new Set<ContextSectionId>(["account-instructions", "project-instructions", "private-instructions"]);

function addressOf(href: string) {
  try {
    return decodeURI(href);
  } catch {
    return href;
  }
}

/** A web address opens in a new tab; a path or a placeholder is an example for the agent: its text, with the address as its tooltip. */
function PromptLink({ href, children, node: _node, className, ...props }: ComponentProps<"a"> & { node?: unknown }) {
  if (href && /^(?:https?:\/\/|mailto:)/i.test(href))
    return (
      <MarkdownLink {...props} href={href} className={className}>
        {children}
      </MarkdownLink>
    );
  return (
    <span title={href ? addressOf(href) : undefined} className={cn("wrap-anywhere font-medium text-primary underline decoration-dotted underline-offset-2", className)}>
      {children}
    </span>
  );
}

const COMPONENTS: StreamdownProps["components"] = { a: PromptLink };

/**
 * A context part's text as Markdown (`partId` says whose text it is), or its source with why when rendering fails.
 * Key it by the text, so that a text that failed doesn't keep the next one from rendering.
 */
export function ContextTextPreview({ partId, text }: { partId: string; text: string }) {
  return (
    <PreviewBoundary
      fallback={
        <div className="space-y-2">
          <p role="status" className="text-xs text-muted-foreground">
            The preview failed. Showing the source.
          </p>
          <pre className={cn("font-mono text-xs leading-5 break-words whitespace-pre-wrap text-foreground/90", endlessWordClass(text))}>{text}</pre>
        </div>
      }
    >
      {/* The prompt's links are web addresses at most, never files on a worker or the user's browser tabs. */}
      <WorkerFileLinkContext.Provider value={null}>
        <ChatLinksContext.Provider value={null}>
          <Streamdown
            mode="static"
            remarkPlugins={FILE_PARTS.has(partId) ? FILE_TEXT : PLATFORM_TEXT}
            rehypePlugins={REHYPE_PLUGINS}
            urlTransform={defaultUrlTransform}
            components={COMPONENTS}
            // A dialog's headings: a step above the text, not a page's.
            className="prose prose-sm max-w-none text-foreground dark:prose-invert [overflow-wrap:anywhere] [&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_h4]:text-sm [&_h5]:text-sm [&_h6]:text-sm"
          >
            {text}
          </Streamdown>
        </ChatLinksContext.Provider>
      </WorkerFileLinkContext.Provider>
    </PreviewBoundary>
  );
}
