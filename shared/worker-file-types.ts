/**
 * What a worker file is by its name: pictures a browser decodes in
 * an image element, and recordings and videos it plays in an audio or video
 * element. The chat's previews choose how to show a file from these, and the
 * server sends a preview's bytes with these types (`workerPreviewType`), so
 * the browser's own elements can stream them. Never HTML or another document:
 * worker files are untrusted.
 */

/** Formats browsers can decode in an image element; never render worker HTML. */
const IMAGE_TYPES = new Map([
  ["png", "image/png"],
  ["apng", "image/apng"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["bmp", "image/bmp"],
  ["ico", "image/x-icon"],
  ["svg", "image/svg+xml"],
]);

/** Recordings and videos browsers play in an audio or video element. A file the browser can't decode says so when it plays. */
const MEDIA_TYPES = new Map<string, { kind: "audio" | "video"; mimeType: string }>([
  ["mp3", { kind: "audio", mimeType: "audio/mpeg" }],
  ["m4a", { kind: "audio", mimeType: "audio/mp4" }],
  ["aac", { kind: "audio", mimeType: "audio/aac" }],
  ["wav", { kind: "audio", mimeType: "audio/wav" }],
  ["ogg", { kind: "audio", mimeType: "audio/ogg" }],
  ["oga", { kind: "audio", mimeType: "audio/ogg" }],
  ["opus", { kind: "audio", mimeType: "audio/ogg" }],
  ["flac", { kind: "audio", mimeType: "audio/flac" }],
  ["weba", { kind: "audio", mimeType: "audio/webm" }],
  ["mp4", { kind: "video", mimeType: "video/mp4" }],
  ["m4v", { kind: "video", mimeType: "video/mp4" }],
  ["mov", { kind: "video", mimeType: "video/quicktime" }],
  ["webm", { kind: "video", mimeType: "video/webm" }],
  ["ogv", { kind: "video", mimeType: "video/ogg" }],
]);

function extension(path: string): string {
  const name = path.split("/").at(-1)!.toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1) : "";
}

export function workerImageType(path: string): string | null {
  return IMAGE_TYPES.get(extension(path)) ?? null;
}

export function workerMediaType(path: string): { kind: "audio" | "video"; mimeType: string } | null {
  return MEDIA_TYPES.get(extension(path)) ?? null;
}

/**
 * The type the server sends a preview's bytes with: a raster picture's, a
 * recording's or a video's, which the browser's image, audio and video
 * elements stream from the file's address. Null for every other file, SVG
 * included (an SVG document runs scripts when opened as one), which goes as
 * inert `application/octet-stream`.
 */
export function workerPreviewType(path: string): string | null {
  const image = workerImageType(path);
  if (image) return image === "image/svg+xml" ? null : image;
  return workerMediaType(path)?.mimeType ?? null;
}
