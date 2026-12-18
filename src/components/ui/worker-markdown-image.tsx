import { useContext, useMemo, useState, type ComponentProps } from "react";
import { defaultUrlTransform } from "streamdown";
import { useObjectUrl, useWorkerFile } from "@/hooks/use-worker-file";
import { retryableRead, svgDataUrl, workerFileStreamUrl } from "@/lib/worker-file";
import { sharedRecordedRoute, wholeCopy, type ChatFileSource, type WorkerFileRequest } from "@/lib/worker-file-cache";
import { cn } from "@/lib/utils";
import { TEXT_ONLY, workerMarkdownLink, type WorkerFileOrigin } from "../../../shared/worker-file-reference";
import { workerImageType } from "../../../shared/worker-file-types";
import { ChatFileSourceContext, WorkerFileBaseContext, WorkerFileOriginContext, WorkerFileSessionContext } from "./worker-file-link-context";

type ImageProps = ComponentProps<"img"> & { node?: unknown };

/** An image shown again within this long uses the copy this page kept, as a transcript scrolls or a preview goes back. */
const IMAGE_MAX_AGE_MS = 30_000;

/**
 * How an image's file is read: on its message's worker in its owner's chat,
 * never without one; on a shared session's page, the file the message
 * recorded, through the team: by its path and its message's node, or,
 * in a previewed document, which no message's record names, by its path.
 */
function imageRequest(source: ChatFileSource, sessionId: string | null, path: string | null, origin: WorkerFileOrigin | null, inDocument: boolean): WorkerFileRequest | null {
  if (!path || !sessionId) return null;
  if (source.kind !== "owner")
    return { kind: "recorded", sessionId, ...sharedRecordedRoute(source), target: origin && !inDocument ? { path, nodeId: origin.nodeId } : { path }, path };
  return origin ? { kind: "link", sessionId, path, nodeId: origin.nodeId, workerId: origin.worker.resourceId } : null;
}

/** Chat messages and previewed Markdown use the same recorded worker and
 * working directory, never today's. An image of history that no longer
 * shows (`TEXT_ONLY`) is its text: its alt text, else its source as written. */
export function WorkerMarkdownImage({ src, node: _node, srcSet: _srcSet, ...props }: ImageProps) {
  const sessionId = useContext(WorkerFileSessionContext);
  const origin = useContext(WorkerFileOriginContext);
  const base = useContext(WorkerFileBaseContext);
  const source = typeof src === "string" ? src : "";
  const link = workerMarkdownLink(source, base, origin, window.location.origin);
  const nodeId = origin?.nodeId ?? null;
  if (!source) return null;
  if (link === TEXT_ONLY) return <span className="wrap-anywhere">{props.alt || source}</span>;
  return (
    <ResolvedImage
      key={JSON.stringify([sessionId, nodeId, source, link])}
      {...props}
      source={source}
      local={link !== null}
      path={link?.path ?? null}
      unresolved={link?.error ?? null}
      sessionId={sessionId}
      origin={origin}
      inDocument={base !== null}
    />
  );
}

function ResolvedImage({
  source, local, path, unresolved, sessionId, origin, inDocument, alt, className, ...props
}: Omit<ImageProps, "src"> & { source: string; local: boolean; path: string | null; unresolved: string | null; sessionId: string | null; origin: WorkerFileOrigin | null; inDocument: boolean }) {
  const fileSource = useContext(ChatFileSourceContext);
  const type = path ? workerImageType(path) : null;
  const nodeId = origin?.nodeId ?? null;
  const workerId = origin?.worker.resourceId;
  const [attempt, setAttempt] = useState(0);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const request = useMemo<WorkerFileRequest | null>(
    () => (type ? imageRequest(fileSource, sessionId, path, origin, inDocument) : null),
    // The origin by its node and worker: a message's context value may be a new object of the same origin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fileSource, sessionId, path, nodeId, workerId, inDocument, type],
  );
  const recorded = request?.kind === "recorded";
  const { copy, failure } = useWorkerFile(request, { attempt, maxAgeMs: IMAGE_MAX_AGE_MS });
  // A picture larger than a preview reads streams from the file's address; an SVG that large is not drawn.
  const whole = copy ? wholeCopy(copy) : true;
  const svgUrl = useMemo(() => (copy && whole && type === "image/svg+xml" ? svgDataUrl(copy.bytes) : null), [copy, whole, type]);
  const objectUrl = useObjectUrl(copy && whole && type && type !== "image/svg+xml" ? copy.bytes : null, type);
  const streamUrl = copy && !whole && type && type !== "image/svg+xml" && request ? workerFileStreamUrl(request, copy.version) : null;

  // A kept copy still shows while reading the file again fails.
  const error = decodeError ? decodeError
    : failure && !copy ? failure.message
    : unresolved ? unresolved
    : path && !recorded && (!sessionId || !nodeId) ? "This message has no recorded source worker. Ask the agent to share a new image."
    : path && !type ? "This file type cannot be displayed as an image."
    : copy && !whole && type === "image/svg+xml" ? "This SVG is larger than 8 MiB: open its link to read its source."
    : null;
  // A teammate's image says why it doesn't show (the server's sentence), and can be read again only where that helps.
  const retry = recorded ? request !== null && (decodeError !== null || retryableRead(failure)) : !!(path && sessionId && nodeId && type);
  // Web images load directly under the application's CSP; local files never fall back to web requests.
  const url = local ? (svgUrl ?? objectUrl ?? streamUrl)
    : defaultUrlTransform(source, "src", { type: "element", tagName: "img", properties: {}, children: [] });
  if (error || (!local && !url))
    return (
      <span className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs text-muted-foreground" title={error ?? undefined}>
        <span>Image unavailable: {alt || source}</span>
        {recorded && error ? <span className="basis-full text-foreground/80 [overflow-wrap:anywhere]">{error}</span> : null}
        {retry && (
          <button type="button" className="cursor-pointer underline" aria-label={`Retry image: ${alt || source}`} onClick={() => {
            setDecodeError(null);
            setAttempt((value) => value + 1);
          }}>Retry</button>
        )}
      </span>
    );
  if (!url)
    return <span role="status" className="text-xs text-muted-foreground">Loading image…</span>;
  return (
    <img
      {...props}
      src={url}
      alt={alt}
      className={cn("max-w-full rounded-md", className)}
      onError={() => setDecodeError("The image could not be loaded or decoded by the browser.")}
    />
  );
}
