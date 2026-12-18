import { Component, type ReactNode } from "react";
import { Eye, FileText } from "lucide-react";
import { defaultRehypePlugins, defaultUrlTransform } from "streamdown";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Streamdown } from "@/components/ui/streamdown";
import { WorkItemLinks } from "@/app/components/WorkItemLinks";
import type { LaunchWorkItem } from "../../../shared/launch-link";
import { workItemNoun } from "../../../shared/work-items";
import { useGitProviders } from "@/app/git-providers/git-providers";

/**
 * A launch link's snapshot of a work item: its description as Markdown,
 * such as a GitHub issue with its latest comments, written by whoever made the
 * link. The first message doesn't include it. The launch dialog offers it to
 * view and to copy, so the user decides whether to paste it into the message.
 */

// The link's Markdown renders like repository Markdown: sanitized HTML and
// filtered URLs; external links open in a new tab.
const snapshotRehypePlugins = Object.values(defaultRehypePlugins);
/** Longer snapshots show as plain text, as long Markdown files do in the file preview. */
const MAX_RENDERED_LINES = 2_000;

class SnapshotBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function SnapshotMarkdown({ snapshot }: { snapshot: string }) {
  const plain = <pre className="whitespace-pre-wrap font-mono text-xs [overflow-wrap:anywhere]">{snapshot}</pre>;
  if (snapshot.split("\n").length > MAX_RENDERED_LINES) return plain;
  return (
    <SnapshotBoundary fallback={plain}>
      <Streamdown
        mode="static"
        rehypePlugins={snapshotRehypePlugins}
        urlTransform={defaultUrlTransform}
        className="prose prose-sm dark:prose-invert max-w-none min-w-0 [overflow-wrap:anywhere]"
      >
        {snapshot}
      </Streamdown>
    </SnapshotBoundary>
  );
}

/** **View issue** opens the snapshot in a dialog; **Copy issue** copies it, as the link carried it. Both are named after the item's icon (`workItemNoun`). */
export function WorkItemSnapshotActions({ item, snapshot }: { item: LaunchWorkItem; snapshot: string }) {
  const kind = workItemNoun(item, useGitProviders().kindOf);
  const name = item.label;
  const copy = { text: snapshot, label: `Copy ${kind}`, copiedLabel: "Copied", title: `Copy ${kind} ${name}`, copiedTitle: `Copied ${kind} ${name}` };
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1.5">
      <Dialog>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" size="xs" aria-label={`View ${kind} ${name}`} title={`View ${kind} ${name}`}>
            <Eye aria-hidden="true" />
            View {kind}
          </Button>
        </DialogTrigger>
        <DialogContent className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-3xl">
          <DialogHeader className="gap-1.5 border-b px-6 pt-6 pr-12 pb-4 text-left">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <FileText className="size-3.5" aria-hidden="true" />
              {kind} snapshot
            </div>
            <DialogTitle className="leading-snug [overflow-wrap:anywhere]">{item.title ?? name}</DialogTitle>
            <WorkItemLinks items={[item]} className="-ml-1 self-start" />
            <DialogDescription className="text-xs">
              The link's snapshot of this {kind}, which may be outdated or wrong. The agent receives it only if you paste it into the first message.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <SnapshotMarkdown snapshot={snapshot} />
          </div>
          <DialogFooter className="border-t px-6 py-4">
            <DialogClose asChild>
              <Button type="button" variant="outline" size="sm">
                Close
              </Button>
            </DialogClose>
            <CopyButton size="sm" {...copy} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CopyButton variant="outline" size="xs" {...copy} />
    </div>
  );
}
