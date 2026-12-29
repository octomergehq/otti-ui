import { WorkerFileBaseContext, WorkerFileHrefContext, WorkerFileLinkContext, WorkerFileOriginContext } from "./worker-file-link-context";
import { ChatLinksContext } from "./chat-links-context";
import { namesRetiredRoot, TEXT_ONLY, workerMarkdownLink } from "../../../shared/worker-file-reference";
import { browserTabLinkId } from "../../../shared/browser-tab-link";
import { computerScreenLinkName } from "../../../shared/computer-screen-link";
import { formatsInAMoment } from "../../../shared/markdown-text";
import { WorkerMarkdownImage } from "./worker-markdown-image";
import { rehypeContentPositions } from "./markdown-content-positions";
import { Component, createContext, useContext, useMemo, type ComponentProps, type ReactNode } from "react";
import { defaultRehypePlugins, Streamdown as StreamdownPrimitive, type LinkSafetyConfig, type StreamdownProps } from "streamdown";
import { cn } from "@/lib/utils";
import { endlessWordClass } from "@/lib/endless-words";

/**
 * Handled inside rendered Markdown documents (`MarkdownDocument`) so same-file
 * `#section` or `#L42` links scroll within the preview instead of opening a new tab.
 */
export const MarkdownInDocumentAnchorContext = createContext<((href: string) => void) | null>(null);

const LINK_CLASS = "wrap-anywhere font-medium text-primary underline";
/** A link Streamdown is still receiving, while a reply streams. */
const INCOMPLETE_LINK = "streamdown:incomplete-link";
/** Destinations a link never opens: scripts and inline documents. */
const INERT_PROTOCOLS = new Set(["javascript:", "data:", "vbscript:"]);

function opensAt(href: string): boolean {
  try {
    return !INERT_PROTOCOLS.has(new URL(href, window.location.href).protocol);
  } catch {
    return false;
  }
}

/**
 * A Markdown link to anything but a worker file or a browser tab: it opens in
 * a new tab at once, with no confirmation. A link still streaming shows
 * as one but goes nowhere yet, and one that can't open (a script, an inline
 * document, an address that doesn't parse, a path under the retired portable
 * root `$R5D_ROOT`) is its text.
 */
export function MarkdownLink({ href, children, node: _node, className, ...props }: ComponentProps<"a"> & { node?: unknown }) {
  const inDocAnchor = useContext(MarkdownInDocumentAnchorContext);
  const mdAnchor = (props as Record<string, unknown>)["data-md-anchor"];
  const anchorAttr = typeof mdAnchor === "string" && mdAnchor ? { "data-md-anchor": mdAnchor } : undefined;
  if (href === INCOMPLETE_LINK)
    return (
      <span className={cn(LINK_CLASS, className)} data-incomplete="true">
        {children}
      </span>
    );
  if (inDocAnchor && href?.startsWith("#") && href.length > 1)
    return (
      <a
        {...props}
        href={href}
        className={cn(LINK_CLASS, className)}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          inDocAnchor(href);
        }}
      >
        {children}
      </a>
    );
  if (!href || !opensAt(href) || namesRetiredRoot(href))
    return (
      <span {...anchorAttr} className={cn("wrap-anywhere", className)}>
        {children}
      </span>
    );
  return (
    <a {...props} href={href} target="_blank" rel="noopener noreferrer" className={cn(LINK_CLASS, className)}>
      {children}
    </a>
  );
}

/** A Markdown link: a tab link brings its tab to the front, a computer's link shows its screen, a worker
 * file opens in the chat's viewer, anything else opens in a new tab (`MarkdownLink`).
 * Relative links name files too, resolved with the message's recorded working directory,
 * and so do an artifact's made-up web address on this origin (`workerFileArtifactAddress`) and a `$OTTI_ROOT/…`
 * path wrapped in an address of this origin, a stray slash or characters a reader doesn't see (`workerFileWrappedPath`).
 * A file link is the address of the file's own page: a click shows the
 * file in the chat, and Cmd/Ctrl-click, Shift-click, the middle button and the
 * browser's link menu open that page in a tab or window of its own. A link of
 * history that no longer opens (`TEXT_ONLY`) is its text. */
export function WorkerAwareLink({ href, children, node: _node, ...props }: ComponentProps<"a"> & { node?: unknown }) {
  const openFile = useContext(WorkerFileLinkContext);
  const fileHref = useContext(WorkerFileHrefContext);
  const origin = useContext(WorkerFileOriginContext);
  const base = useContext(WorkerFileBaseContext);
  const links = useContext(ChatLinksContext);
  const tabId = links && href ? browserTabLinkId(href, window.location.origin) : null;
  if (links && href && tabId)
    return (
      <links.BrowserTab tabId={tabId} href={href}>
        {children}
      </links.BrowserTab>
    );
  const computer = links && href ? computerScreenLinkName(href, window.location.origin) : null;
  if (links && computer) return <links.ComputerScreen computer={computer}>{children}</links.ComputerScreen>;
  const local = openFile ? workerMarkdownLink(href ?? "", base, origin, window.location.origin) : null;
  if (local === TEXT_ONLY) return <span className={cn("wrap-anywhere", props.className)}>{children}</span>;
  if (local && openFile) {
    const page = fileHref?.(local, origin) ?? null;
    const className = "wrap-anywhere text-left font-medium text-primary underline cursor-pointer";
    if (!page)
      return (
        <button type="button" className={className} title={local.path ?? local.reference} onClick={() => openFile(local, origin)}>
          {children}
        </button>
      );
    return (
      <a
        href={page}
        className={className}
        title={local.path ?? undefined}
        onClick={(event) => {
          // The browser opens the page elsewhere; a plain click shows the file here.
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          openFile(local, origin);
        }}
      >
        {children}
      </a>
    );
  }
  return (
    <MarkdownLink {...props} href={href}>
      {children}
    </MarkdownLink>
  );
}

/** A task's box. Markdown gives an open task's box no `checked`, and one that loses it keeps its tick on screen: it is
 * always told whether it is ticked. */
function TaskBox({ checked, node: _node, ...props }: ComponentProps<"input"> & { node?: unknown }) {
  return <input {...props} checked={checked === true} />;
}

/** Links open where they point, without asking first: `MarkdownLink` renders them. */
const linkSafety: LinkSafetyConfig = { enabled: false };

// Preserve all Markdown URLs, including repository paths and custom schemes,
// without harden's "[blocked]" labels. Keep the remaining HTML sanitization.
const rehypePlugins: StreamdownProps["rehypePlugins"] = Object.entries(defaultRehypePlugins)
  .filter(([name]) => name !== "harden")
  .map(([name, plugin]) => {
    if (name !== "sanitize" || !Array.isArray(plugin)) return plugin;
    const [sanitize, schema] = plugin;
    return [sanitize, { ...schema, protocols: {} }];
  });

const preserveUrl = (url: string) => url;

/**
 * A text formatted, or as it was typed where that can't be done, or not in a moment (`formatsInAMoment`): one such text
 * would otherwise take the page around it along, or hold it up for minutes, each time it is opened. A reply that is
 * still written stays as typed once it was.
 */
class FormattedOrTyped extends Component<{ text: string; typed: ReactNode; children: ReactNode }, { text: string; typed: boolean }> {
  override state = { text: "", typed: false };

  static getDerivedStateFromError() {
    return { typed: true };
  }

  static getDerivedStateFromProps({ text }: { text: string }, state: FormattedOrTyped["state"]) {
    return text === state.text ? null : { text, typed: (state.typed && text.startsWith(state.text)) || !formatsInAMoment(text) };
  }

  override render() {
    return this.state.typed ? this.props.typed : this.props.children;
  }
}

/** Markdown as the app shows it. Text that changes in place shows as it is now, whatever its length (`rehypeContentPositions`).
 * `typed`: the text to show where it can't be formatted, when it isn't the one given. */
export function Streamdown({
  rehypePlugins: rehypePluginsOverride = rehypePlugins,
  urlTransform = preserveUrl,
  components,
  typed,
  ...props
}: StreamdownProps & { typed?: string }) {
  const openFile = useContext(WorkerFileLinkContext);
  // A chat's links: to browser tabs and computers, and to its worker files when it has a viewer.
  const chatLinks = useContext(ChatLinksContext) !== null;
  // Last, after the caller's own steps, whose changes it takes in too.
  const rehypeSteps = useMemo(() => [...(rehypePluginsOverride ?? []), rehypeContentPositions], [rehypePluginsOverride]);
  const quick = useMemo(() => endlessWordClass(props.children ?? ""), [props.children]);
  return (
    <FormattedOrTyped text={props.children ?? ""} typed={<div className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", props.className, quick)}>{typed ?? props.children}</div>}>
      <StreamdownPrimitive
        linkSafety={linkSafety}
        rehypePlugins={rehypeSteps}
        urlTransform={urlTransform}
        components={{ a: openFile || chatLinks ? WorkerAwareLink : MarkdownLink, input: TaskBox, ...(openFile ? { img: WorkerMarkdownImage } : {}), ...components }}
        {...props}
        className={cn(props.className, quick)}
      />
    </FormattedOrTyped>
  );
}
