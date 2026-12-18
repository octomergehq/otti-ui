import { useState, type ImgHTMLAttributes, type ReactNode } from "react";
import { useChatAccess } from "./chat-access";

/**
 * Inline image previews of the transcript: an
 * image a model request delivered is shown from the copy the server stored
 * for the model, `<session routes>/<id>/media/<sha256>`, to the owner and to
 * team readers alike, whatever happened to the worker file since. The owner
 * falls back to the worker file (results from before the server stored
 * images, images it never stored); a team reader never reads a worker.
 */
const SHA256 = /^[0-9a-f]{64}$/;

/** The session routes this chat's stored images are read through: the
 * owner's, or those of the team a member reads it through. */
export function useSessionMediaBase(): string {
  const access = useChatAccess();
  return access.readOnly ? access.basePath : "/api/sessions";
}

/** The stored copy of the image whose source bytes hash to `sha256`, as its
 * result recorded it, or null without a valid digest. */
export function storedImageUrl(basePath: string, sessionId: string | undefined, sha256: unknown): string | null {
  return sessionId && typeof sha256 === "string" && SHA256.test(sha256) ? `${basePath}/${encodeURIComponent(sessionId)}/media/${sha256}` : null;
}

/** Shows the first of `sources` that loads: `failed(src)` moves on from `src`
 * when it is the one shown, so two elements showing it fail it once. */
export function useImageSources(sources: readonly (string | null | undefined)[]) {
  const list = sources.filter((source): source is string => !!source);
  const signature = list.join("\n");
  const [state, setState] = useState({ signature, attempt: 0 });
  const attempt = state.signature === signature ? state.attempt : 0;
  return {
    src: list[attempt] ?? null,
    /** Which of the given sources is shown, counting only those given. */
    index: attempt,
    /** Nothing was given, or everything failed. */
    exhausted: attempt >= list.length,
    failed: (src: string) =>
      setState((previous) => {
        const current = previous.signature === signature ? previous.attempt : 0;
        return list[current] === src ? { signature, attempt: current + 1 } : previous;
      }),
  };
}

/** An image shown from the first of `sources` that loads, or `fallback`. */
export function FallbackImage({ sources, fallback, ...props }: { sources: readonly (string | null | undefined)[]; fallback: ReactNode } & Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError">) {
  const image = useImageSources(sources);
  const src = image.src;
  if (!src) return <>{fallback}</>;
  return <img {...props} src={src} onError={() => image.failed(src)} />;
}
