import { getLanguageForFile } from "@/project/components/monaco/monaco-utils";
import { svgDataUrl } from "@/lib/worker-file";
import { codeFileKind } from "../../../shared/code-file-kinds";
import { workerImageType, workerMediaType } from "../../../shared/worker-file-types";

/** How a worker file is shown. Text variants carry the decoded content. */
export type WorkerFilePreview =
  | { kind: "image"; mimeType: string }
  | { kind: "audio" | "video"; mimeType: string }
  | { kind: "svg"; text: string; imageUrl: string }
  | { kind: "markdown"; text: string }
  | { kind: "code"; language: string; text: string }
  | { kind: "text"; text: string }
  | { kind: "binary" };

/** Text without syntax highlighting. Other unrecognized files are shown as text only when they decode as UTF-8. */
const PLAIN_TEXT_EXTENSIONS = new Set(["txt", "text", "log", "csv", "tsv", "jsonl", "ndjson", "toml", "conf", "cfg", "env", "diff", "patch", "sass"]);

function strictUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function extensionOf(path: string) {
  const name = path.split("/").at(-1)!.toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1) : "";
}

/**
 * The start of a file cut at a character's boundary: a UTF-8 sequence the cut
 * split is left out whole (at most three bytes), so the start of a larger
 * file decodes like the file does.
 */
function wholeCharacters(bytes: Uint8Array): Uint8Array {
  let end = bytes.byteLength;
  // Back over continuation bytes to the lead byte of the last sequence.
  let lead = end - 1;
  while (lead >= 0 && end - lead < 4 && (bytes[lead]! & 0xc0) === 0x80) lead--;
  if (lead < 0) return bytes;
  const byte = bytes[lead]!;
  const length = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1;
  if (lead + length > end) end = lead;
  return bytes.subarray(0, end);
}

/** Formats no preview shows that the code viewer's formats that aren't text (`codeFileKind`) leave out: disk images. */
const NOT_PREVIEWED_EXTENSIONS = new Set(["img"]);

/**
 * Whether a preview can show a file of this name: a picture, a recording or a
 * video the browser shows, or any file whose name doesn't say it isn't text.
 * Documents, archives, programs, fonts, databases and models, and pictures and
 * videos the browser can't decode are formats a preview never shows ("Preview
 * is not available for this file type"), by the code viewer's list of them
 * (`codeFileKind`): opening one downloads it instead (`downloadUnpreviewable`).
 * A name that could be text either way (`.key`, `.ts`) or that no list names
 * is read, and its bytes tell.
 */
export function previewableName(path: string): boolean {
  if (workerImageType(path) || workerMediaType(path)) return true;
  return codeFileKind(path) !== "binary" && !NOT_PREVIEWED_EXTENSIONS.has(extensionOf(path));
}

/**
 * Choose a preview from the file name, then confirm from the bytes that text is not
 * binary. HTML is only ever highlighted source and SVG is rendered as an image, so no
 * previewed document can run script. Recordings and videos play in the browser's own
 * player, and so do pictures larger than what a preview reads: both stream from
 * the file's address. `bytes` is all of the file, or its start when `whole` is false:
 * text then shows that start, and an SVG too large to read whole shows as its source.
 */
export function workerFilePreview(path: string, bytes: Uint8Array, whole = true): WorkerFilePreview {
  const extension = extensionOf(path);
  const mimeType = workerImageType(path);
  if (mimeType && mimeType !== "image/svg+xml") return { kind: "image", mimeType };
  const media = workerMediaType(path);
  if (media) return media;
  // A NUL byte marks binary data whatever the name claims.
  if (bytes.includes(0)) return { kind: "binary" };
  const text = whole ? bytes : wholeCharacters(bytes);
  const language = getLanguageForFile(path);
  if (extension === "svg")
    return whole ? { kind: "svg", text: new TextDecoder().decode(text), imageUrl: svgDataUrl(bytes) } : { kind: "code", language: "xml", text: new TextDecoder().decode(text) };
  if (language === "markdown") return { kind: "markdown", text: new TextDecoder().decode(text) };
  if (language !== "plaintext") return { kind: "code", language, text: new TextDecoder().decode(text) };
  if (PLAIN_TEXT_EXTENSIONS.has(extension)) return { kind: "text", text: new TextDecoder().decode(text) };
  const decoded = strictUtf8(text);
  return decoded === null ? { kind: "binary" } : { kind: "text", text: decoded };
}
