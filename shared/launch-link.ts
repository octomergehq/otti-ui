import { z } from "zod";
import {
  MAX_WORK_ITEM_SNAPSHOT_CHARS,
  MAX_WORK_ITEMS,
  relabelWorkItem,
  uniqueWorkItems,
  workItemFromUrl,
  workItemIconSchema,
  workItemLabelSchema,
  workItemOf,
  workItemRefOf,
  workItemTitleSchema,
  workItemUrlSchema,
} from "./work-items";
import { BUILT_IN_HOST_KIND_LOOKUP, type HostKindLookup } from "./git-host-kinds";
import { BRANCH_NAME_MAX_BYTES } from "@ricsam/r5d-api/branch-names";

/**
 * Launch links: `/launch#<payload>` opens a confirmation dialog in the
 * user's signed-in r5d, prefilled from the link. Nothing starts until the user
 * confirms. The payload is versioned JSON, compressed with deflate (the zlib
 * format, `CompressionStream("deflate")`, Node's `zlib.deflateSync`) and
 * base64url-encoded. It travels in the URL fragment, which browsers never send
 * to a server. Hand-written links may use readable query parameters instead
 * (`launchPayloadFromQuery`). See https://docs.octomerge.dev/platform/launch-links.
 */
export const LAUNCH_PAYLOAD_VERSION = 1;
/** Basic sanity bounds only: there are no size limits beyond these. */
export const MAX_LAUNCH_FRAGMENT_CHARS = 1_000_000;
export const MAX_LAUNCH_PAYLOAD_BYTES = 2_000_000;
export const MAX_LAUNCH_PROMPT_CHARS = 100_000;
/**
 * The first message of a launched session, as JSON-encoded UTF-8 bytes. The
 * runtime keeps a message's text twice in its input record, which holds at
 * most 256 KB, so a longer first message could never be sent.
 */
export const MAX_LAUNCH_MESSAGE_BYTES = 120_000;

/** The size `MAX_LAUNCH_MESSAGE_BYTES` bounds. */
export function launchMessageBytes(message: string): number {
  return new TextEncoder().encode(JSON.stringify(message)).length;
}

/** Display text a link may send empty: an empty string counts as absent. */
const optionalText = (schema: z.ZodString) =>
  z.preprocess((value) => (typeof value === "string" && !value.trim() ? undefined : value), schema.optional());

/**
 * A link's work item (shared/work-items.ts): its `url`, and how r5d draws it,
 * `label`, `shortLabel`, `title` and `icon`. Without a `label` the item is
 * built from its URL and title (`workItemFromUrl`), as for hand-written
 * `?url=` links: an issue or review URL of a host r5d knows gives its labels
 * (`owner/repo#42`, `#42`) and icon, any other URL its host and path with a
 * link icon; the dialog labels it again with the account's host rules
 * (`relabelLaunchItems`). An icon r5d doesn't know is the default, and
 * attributes it doesn't know (such as the `source`, `id` and `kind` older link
 * makers send) are dropped.
 */
export const launchWorkItemSchema = z
  .object({
    url: workItemUrlSchema,
    label: optionalText(workItemLabelSchema),
    shortLabel: optionalText(workItemLabelSchema),
    title: optionalText(workItemTitleSchema),
    icon: workItemIconSchema.optional().catch(undefined),
    /** The item's description as Markdown. The dialog offers it to view and copy; it reaches the agent only when the user pastes it into the first message. */
    snapshot: z.string().max(MAX_WORK_ITEM_SNAPSHOT_CHARS).optional(),
  })
  .transform(({ snapshot, label, ...item }) => ({
    ...(label ? workItemOf({ ...item, label }) : workItemFromUrl(item.url, item.title)!),
    ...(snapshot !== undefined ? { snapshot } : {}),
  }));
export type LaunchWorkItem = z.output<typeof launchWorkItemSchema>;

/** A branch name a link gives: every name the server accepts fits (a name
 * has at most as many UTF-16 code units as UTF-8 bytes); the dialog says
 * when it refuses one and offers another. */
const branchNameInput = z.string().trim().min(1).max(BRANCH_NAME_MAX_BYTES);
export const launchPayloadSchema = z.object({
  v: z.literal(LAUNCH_PAYLOAD_VERSION),
  /** The repository: matched against the identifying remote of the user's projects. */
  remote: z.string().trim().min(1).max(2048).optional(),
  /**
   * `new`: a new branch (`name`, suggested when absent) from `from` (the
   * project's default branch when absent). `use`: the user's r5d branch
   * `name` if it exists, otherwise one created from `origin/<name>`,
   * otherwise a new branch from the default branch.
   */
  branch: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("new"), name: branchNameInput.optional(), from: branchNameInput.optional() }),
      z.object({ mode: z.literal("use"), name: branchNameInput }),
    ])
    .optional(),
  /** Each URL once: the first item with a URL wins. */
  workItems: z.array(launchWorkItemSchema).max(MAX_WORK_ITEMS).transform((items) => uniqueWorkItems(items)).optional(),
  prompt: z.string().max(MAX_LAUNCH_PROMPT_CHARS).optional(),
  /** A model ID (`r5dctl get models`), preselected on the provider that offers it. */
  model: z.string().trim().min(1).max(200).optional(),
  /** One of the model's efforts (`MODEL_EFFORTS`); absent, its default effort. */
  effort: z.string().trim().min(1).max(20).optional(),
  /** A worker label of the user's account. */
  worker: z.string().trim().min(1).max(128).optional(),
  /** Sharing with a team: the team's slug, and whether the session, its
   * branch or its project is shared. The dialog preselects it; the user decides. */
  share: z.object({ team: z.string().trim().min(1).max(100), scope: z.enum(["session", "branch", "project"]) }).optional(),
});
export type LaunchPayload = z.infer<typeof launchPayloadSchema>;

export class LaunchLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LaunchLinkError";
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new LaunchLinkError("The link's payload is not base64url");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  let binary: string;
  try {
    binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  } catch {
    throw new LaunchLinkError("The link's payload is not base64url");
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number): Promise<Uint8Array> {
  const reader = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new LaunchLinkError("The link's payload is too large");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

/** Encodes a payload for `/launch#<fragment>`. */
export async function encodeLaunchPayload(payload: LaunchPayload): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(launchPayloadSchema.parse(payload)));
  return base64UrlEncode(await transform(json, new CompressionStream("deflate"), MAX_LAUNCH_PAYLOAD_BYTES));
}

/** Parses an already decoded payload, naming what is wrong with it. */
export function parseLaunchPayload(value: unknown): LaunchPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new LaunchLinkError("The link's payload is not a JSON object");
  const version = (value as { v?: unknown }).v;
  if (version !== LAUNCH_PAYLOAD_VERSION)
    throw new LaunchLinkError(version === undefined ? "The link's payload has no version" : `This installation does not understand launch links of version ${String(version)}`);
  const parsed = launchPayloadSchema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new LaunchLinkError(`The link's payload is invalid${issue ? ` at ${issue.path.join(".") || "its root"}: ${issue.message}` : ""}`);
  }
  return parsed.data;
}

/**
 * Decodes `/launch#<fragment>`: base64url of deflate-compressed JSON. Raw
 * deflate and uncompressed JSON are accepted too, so a link generator may
 * use whichever its platform makes easy.
 */
export async function decodeLaunchPayload(fragment: string): Promise<LaunchPayload> {
  const value = fragment.replace(/^#/, "").trim();
  if (!value) throw new LaunchLinkError("The link has no payload");
  if (value.length > MAX_LAUNCH_FRAGMENT_CHARS) throw new LaunchLinkError("The link's payload is too large");
  const bytes = base64UrlDecode(value);
  let text: string | null = null;
  for (const format of ["deflate", "deflate-raw"] as const) {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(await transform(bytes, new DecompressionStream(format), MAX_LAUNCH_PAYLOAD_BYTES));
      break;
    } catch (error) {
      if (error instanceof LaunchLinkError) throw error;
    }
  }
  if (text === null) {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new LaunchLinkError("The link's payload could not be decompressed");
    }
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new LaunchLinkError("The link's payload is not JSON");
  }
  return parseLaunchPayload(json);
}

/** The readable query parameters of hand-written links. */
export const LAUNCH_QUERY_PARAMETERS = ["remote", "branch", "from", "url", "title", "prompt", "model", "effort", "worker", "team", "share"] as const;

/**
 * A payload from readable query parameters, or null when the URL has none:
 * `remote`, `branch` (with `from`: a new branch from `from`; alone: use that
 * branch), `from`, `url` and `title` (one work item), `prompt`, `model` and
 * `effort`, `worker`, and `team` with `share` (`session`, `branch` or `project`).
 */
export function launchPayloadFromQuery(search: URLSearchParams): LaunchPayload | null {
  if (!LAUNCH_QUERY_PARAMETERS.some((name) => search.has(name))) return null;
  const read = (name: (typeof LAUNCH_QUERY_PARAMETERS)[number]) => search.get(name)?.trim() || undefined;
  const branch = read("branch"), from = read("from"), url = read("url"), team = read("team"), share = read("share");
  const item = url ? workItemFromUrl(url, read("title")) : null;
  if (url && !item) throw new LaunchLinkError("The link's url is not an http(s) URL");
  if (share && share !== "session" && share !== "branch" && share !== "project") throw new LaunchLinkError("The link's share is not session, branch or project");
  return parseLaunchPayload({
    v: LAUNCH_PAYLOAD_VERSION,
    ...(read("remote") ? { remote: read("remote") } : {}),
    ...(branch ? { branch: from ? { mode: "new", name: branch, from } : { mode: "use", name: branch } } : from ? { branch: { mode: "new", from } } : {}),
    ...(item ? { workItems: [item] } : {}),
    ...(search.get("prompt") ? { prompt: search.get("prompt") } : {}),
    ...(read("model") ? { model: read("model") } : {}),
    ...(read("effort") ? { effort: read("effort") } : {}),
    ...(read("worker") ? { worker: read("worker") } : {}),
    ...(team ? { share: { team, scope: share ?? "session" } } : {}),
  });
}

/** The link's remote, or the repository of its first work item that names one: an issue or review URL of a host
 * the git providers' Items or the host rules (`kindOf`, the account's) read (`https://github.com/acme/api`). */
export function launchRemoteOf(payload: Pick<LaunchPayload, "remote" | "workItems">, kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP): string | null {
  if (payload.remote) return payload.remote;
  for (const item of payload.workItems ?? []) {
    const repository = workItemRefOf(item.url, kindOf)?.repositoryUrl;
    if (repository) return repository;
  }
  return null;
}

/** The link's work items labelled with the account's host rules where only their URL labelled them. */
export function relabelLaunchItems<T extends LaunchWorkItem>(items: readonly T[], kindOf: HostKindLookup): T[] {
  return items.map((item) => relabelWorkItem(item, kindOf));
}
