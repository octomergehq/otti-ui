import { Component, memo, useMemo, type ComponentProps, type ReactNode } from "react";
import { defaultRehypePlugins } from "streamdown";
import { MarkdownLink } from "@/components/ui/streamdown";
import { workerFileAnchor, workerFileLines, workerFileRelativeSegments, type WorkerFileLines } from "../../../../shared/worker-file-reference";
import { MarkdownDocument, PlainSourceFallback, type MarkdownRenderOptions } from "../TextFilePreview";
import { rehypeMarkdownLocations } from "../markdown-location";
import type { CodeSource } from "../branch-code-loader";
import { codeRawUrl } from "./code-file";

/**
 * The live preview's steps: Streamdown's HTML sanitizer and the rest of its defaults, but not rehype-harden, which
 * marks bare relative links (`src/app.ts#L5`) as blocked, as the file viewer leaves it out for the same reason
 * (worker-file-view.tsx). Links open through the preview's own link (the checkout's files in the editor; the rest in
 * a new tab, where `MarkdownLink` keeps scripts and inline documents inert), and `defaultUrlTransform` still filters
 * unsafe schemes.
 */
const LIVE_REHYPE_PLUGINS: NonNullable<MarkdownRenderOptions["rehypePlugins"]> = [
  ...Object.entries(defaultRehypePlugins)
    .filter(([name]) => name !== "harden")
    .map(([, plugin]) => plugin),
  rehypeMarkdownLocations,
];

/** A live preview's failure shows the plain source until the text changes again: the next keystroke may well mend it. */
class LivePreviewBoundary extends Component<{ content: string; children: ReactNode }, { failed: boolean; content: string }> {
  override state = { failed: false, content: this.props.content };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  static getDerivedStateFromProps(props: { content: string }, state: { failed: boolean; content: string }) {
    return props.content === state.content ? null : { failed: false, content: props.content };
  }
  override render() {
    return this.state.failed ? <PlainSourceFallback content={this.props.content} message="The preview failed. Showing the plain source." /> : this.props.children;
  }
}

/**
 * Where a link of a checkout's Markdown file leads within the checkout (`/docs/setup.md`, with any lines or section
 * anchor it names): a relative destination from the file's folder, a rooted one (`/docs/setup.md`) from the checkout's
 * top, as GitHub reads them. Null for anything else: a web address, an in-page anchor, or a path that climbs out of
 * the checkout.
 */
export function checkoutLinkTarget(filePath: string, href: string): { path: string; lines?: WorkerFileLines; anchor?: string } | null {
  if (!href || href.startsWith("//") || href.startsWith("#") || href.startsWith("?")) return null;
  const rooted = href.startsWith("/");
  const segments = workerFileRelativeSegments(rooted ? href.replace(/^\/+/, "") : href);
  if (!segments) return null;
  const parts = rooted ? [] : filePath.split("/").filter(Boolean).slice(0, -1);
  for (const segment of segments) {
    if (segment === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else if (segment && segment !== ".") parts.push(segment);
  }
  if (parts.length === 0) return null;
  const lines = workerFileLines(href);
  const anchor = workerFileAnchor(href);
  return { path: `/${parts.join("/")}`, ...(lines ? { lines } : {}), ...(anchor ? { anchor } : {}) };
}

export type OpenCheckoutFile = (path: string, lines: WorkerFileLines | null, anchor?: string | null) => void;

/** A Markdown document of the checkout as it is being edited: its links to the checkout's files open them in the
 * editor (Cmd/Ctrl-click: in a tab of their own, `hrefOf`), its pictures show from the checkout, and the rest of its
 * links open in a new tab. */
export const CodeMarkdownPreview = memo(function CodeMarkdownPreview({
  content,
  path,
  source,
  onOpenFile,
  hrefOf,
}: {
  content: string;
  path: string;
  /** Whose files its pictures show from. */
  source: CodeSource;
  onOpenFile: OpenCheckoutFile;
  hrefOf: (path: string, lines: WorkerFileLines | null, anchor?: string | null) => string;
}) {
  const markdown = useMemo<MarkdownRenderOptions>(
    () => ({
      rehypePlugins: LIVE_REHYPE_PLUGINS,
      components: {
        a: ({ href, children, node: _node, ...props }: ComponentProps<"a"> & { node?: unknown }) => {
          if (href?.startsWith("#")) {
            const linkLines = workerFileLines(href);
            const linkAnchor = workerFileAnchor(href);
            if (!linkLines && !linkAnchor) return <a {...props} href={href}>{children}</a>;
            return (
              <a
                {...props}
                href={hrefOf(path, linkLines, linkAnchor)}
                className="font-medium text-primary underline"
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  onOpenFile(path, linkLines, linkAnchor);
                }}
              >
                {children}
              </a>
            );
          }
          const target = href ? checkoutLinkTarget(path, href) : null;
          if (!target)
            return (
              <MarkdownLink {...props} href={href}>
                {children}
              </MarkdownLink>
            );
          return (
            <a
              {...props}
              href={hrefOf(target.path, target.lines ?? null, target.anchor ?? null)}
              className="font-medium text-primary underline"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                event.preventDefault();
                onOpenFile(target.path, target.lines ?? null, target.anchor ?? null);
              }}
            >
              {children}
            </a>
          );
        },
        img: ({ src, alt, node: _node, ...props }: ComponentProps<"img"> & { node?: unknown }) => {
          const target = typeof src === "string" && !/^[a-z][a-z\d+.-]*:/i.test(src) ? checkoutLinkTarget(path, src) : null;
          return <img {...props} alt={alt} src={target ? codeRawUrl(source, target.path) : src} className="max-w-full" />;
        },
      },
    }),
    [hrefOf, onOpenFile, path, source],
  );
  return (
    <LivePreviewBoundary content={content}>
      <MarkdownDocument content={content} markdown={markdown} />
    </LivePreviewBoundary>
  );
});
