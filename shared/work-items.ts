import { z } from "zod";
import { BUILT_IN_HOST_KIND_LOOKUP, describeHostItem, type HostItem, type HostKindLookup } from "./git-host-kinds";
import { GIT_PROVIDER_ITEMS } from "./git-providers";

/**
 * Work items: the tracker items a session works on, such as an issue
 * or a review of a git host, an issue of another tracker, or any link. They are
 * stored on the session (`metadata.product.workItems`) and drawn as badges:
 * links to the item in session headers, session lists and team pages.
 *
 * An item carries only what r5d needs to draw it, never which tracker it comes
 * from, so nothing here branches on a tracker:
 * - `url`: the link, and the item's identity. Integrations find their
 *   sessions by it; a session has each URL once.
 * - `label`: the text where there is room (`acme/api#42`, `richies-workspace!358`).
 * - `shortLabel`: the text in compact rows such as sidebar badges (`#42`,
 *   `!358`); `label` when absent.
 * - `title`: the item's title, for tooltips and session names.
 * - `icon`: `issue`, `pull-request` or `link` (the default).
 *
 * Where r5d needs to know which issue or review a URL names (a launch's branch
 * name and repository, a link's label, a branch's linked review) it reads the
 * URL with `workItemRefOf`: the git providers' Items, then the host's kind by
 * the host rules (shared/git-host-kinds.ts), and otherwise nothing.
 *
 * Everything here is display data written by whoever made the launch link or
 * by an agent: readers validate it and drop what does not parse, and a URL is
 * only ever an http(s) link.
 */
export const MAX_WORK_ITEMS = 20;
/** One item's optional snapshot (its Markdown description) in a launch link. */
export const MAX_WORK_ITEM_SNAPSHOT_CHARS = 100_000;
export const MAX_WORK_ITEM_URL_CHARS = 2048;
/** A label may be a whole URL's host and path (`workItemFromUrl`). */
export const MAX_WORK_ITEM_LABEL_CHARS = MAX_WORK_ITEM_URL_CHARS;
export const MAX_WORK_ITEM_TITLE_CHARS = 500;
export const WORK_ITEM_ICONS = ["issue", "pull-request", "link"] as const;
export type WorkItemIcon = (typeof WORK_ITEM_ICONS)[number];

/** An http(s) URL without credentials. */
export function isHttpUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
}

export const workItemUrlSchema = z.string().trim().min(1).max(MAX_WORK_ITEM_URL_CHARS).refine(isHttpUrl, "An http(s) URL without credentials");
export const workItemLabelSchema = z.string().trim().min(1).max(MAX_WORK_ITEM_LABEL_CHARS);
export const workItemTitleSchema = z.string().trim().min(1).max(MAX_WORK_ITEM_TITLE_CHARS);
export const workItemIconSchema = z.enum(WORK_ITEM_ICONS);

/** A work item as sessions store it and every API returns it. */
export const workItemSchema = z.object({
  url: workItemUrlSchema,
  label: workItemLabelSchema,
  shortLabel: workItemLabelSchema.optional(),
  title: workItemTitleSchema.optional(),
  icon: workItemIconSchema.optional(),
});
export type WorkItem = z.infer<typeof workItemSchema>;

/** A work item as a person or an agent adds one (`r5dctl session work-items add`): without a `label` it is
 * labelled from its URL by the account's host rules (`labelWorkItem`): a GitLab merge request is `group/repo!12`,
 * `!12`. */
export const workItemInputSchema = workItemSchema.extend({ label: workItemLabelSchema.optional() });
export type WorkItemInput = z.infer<typeof workItemInputSchema>;

/** An added item with its label: its own, or what `workItemFromUrl` gives its URL with `kindOf`, the item's own
 * short label, title and icon kept. */
export function labelWorkItem(input: WorkItemInput, kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP): WorkItem {
  if (input.label) return workItemOf({ ...input, label: input.label });
  const fromUrl = workItemFromUrl(input.url, input.title, kindOf) ?? { url: input.url.trim(), label: urlHostPath(input.url.trim()) || input.url.trim() };
  return workItemOf({
    ...fromUrl,
    ...(input.shortLabel ? { shortLabel: input.shortLabel } : {}),
    ...(input.icon ? { icon: input.icon } : {}),
  });
}

/** The item with only its known attributes, in a fixed order: anything else a
 * caller sent (such as the `source`, `id` and `kind` of older links) is left out. */
export function workItemOf(item: WorkItem): WorkItem {
  return {
    url: item.url,
    label: item.label,
    ...(item.shortLabel ? { shortLabel: item.shortLabel } : {}),
    ...(item.title ? { title: item.title } : {}),
    ...(item.icon ? { icon: item.icon } : {}),
  };
}

/** Items in order with each URL once: the first item with a URL wins. */
export function uniqueWorkItems<T extends { url: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    unique.push(item);
  }
  return unique;
}

/** The valid work items of a stored value, in order, each URL once, at most
 * `MAX_WORK_ITEMS`; anything else is dropped. */
export function workItemsOf(value: unknown): WorkItem[] {
  if (!Array.isArray(value)) return [];
  const items: WorkItem[] = [];
  for (const entry of value) {
    const parsed = workItemSchema.safeParse(entry);
    if (!parsed.success || items.some((item) => item.url === parsed.data.url)) continue;
    items.push(workItemOf(parsed.data));
    if (items.length === MAX_WORK_ITEMS) break;
  }
  return items;
}

/**
 * The issue or review a URL names, with its repository, number and labels: the
 * git providers' Items first (GitHub's own on github.com), then the kind of the
 * URL's host by `kindOf` (the account's host rules; the built-in hosts' alone
 * where none are at hand). Null for any other URL.
 */
export function workItemRefOf(url: string, kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP): HostItem | null {
  return describeHostItem(url, kindOf, Object.values(GIT_PROVIDER_ITEMS));
}

/**
 * A URL as `host/path`: what follows `//`, without the query and the fragment,
 * and without the path when it is only `/`. `https://example.com/docs/a?x=1`
 * is `example.com/docs/a`. Plain string operations, so the server's work items
 * backfill computes the same in SQL.
 */
export function urlHostPath(url: string): string {
  const match = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#]*)([^?#]*)/.exec(url);
  if (!match) return url;
  return `${match[1]}${match[2] === "/" ? "" : match[2]}`;
}

/**
 * The work item of a link that names only a URL (and maybe a title): an issue
 * or review URL that `workItemRefOf` reads is labelled as its host labels it
 * (`owner/repo#42`, `#42`; a GitLab merge request `group/repo!12`, `!12`), with
 * an issue or pull request icon; any other http(s) URL is its host and path
 * with a link icon. Null for anything but an http(s) URL. The server's work
 * items backfill converted stored items of the former shape
 * `{ source, id, kind, url, title }` the way this read github.com URLs then,
 * in SQL.
 */
export function workItemFromUrl(url: string, title?: string | null, kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP): WorkItem | null {
  const trimmed = url.trim();
  if (!isHttpUrl(trimmed) || trimmed.length > MAX_WORK_ITEM_URL_CHARS) return null;
  const ref = workItemRefOf(trimmed, kindOf);
  const cleanTitle = title?.trim() ? title.trim().slice(0, MAX_WORK_ITEM_TITLE_CHARS) : undefined;
  const item: WorkItem = ref
    ? { url: trimmed, label: ref.label, shortLabel: ref.shortLabel, icon: ref.type === "review" ? "pull-request" : "issue" }
    : { url: trimmed, label: urlHostPath(trimmed) || trimmed, icon: "link" };
  return cleanTitle ? { ...item, title: cleanTitle } : item;
}

/** Whether an item's label is only what `workItemFromUrl` gives a URL it can't read (its host and path), so that
 * host rules known later may label it better (`relabelWorkItem`). */
export function workItemLabelledByUrl(item: Pick<WorkItem, "url" | "label" | "shortLabel">): boolean {
  return !item.shortLabel && item.label === (urlHostPath(item.url.trim()) || item.url.trim());
}

/** The item labelled by `kindOf` where its label is only its host and path and `kindOf` reads its URL; otherwise
 * the item as it is: a label its author gave stays. */
export function relabelWorkItem<T extends WorkItem>(item: T, kindOf: HostKindLookup): T {
  if (!workItemLabelledByUrl(item)) return item;
  const ref = workItemRefOf(item.url, kindOf);
  if (!ref) return item;
  return { ...item, label: ref.label, shortLabel: ref.shortLabel, icon: item.icon && item.icon !== "link" ? item.icon : ref.type === "review" ? "pull-request" : "issue" };
}

/** The text in compact rows (sidebar badges, the phone header): `#42`. */
export function workItemShortLabel(item: Pick<WorkItem, "label" | "shortLabel">): string {
  return item.shortLabel ?? item.label;
}

/** What an item is called in sentences: what its host calls it when `kindOf` reads its URL ("merge request"),
 * else from its icon: "issue", "review" for the pull-request icon, or "item". */
export function workItemNoun(item: Pick<WorkItem, "url" | "icon">, kindOf: HostKindLookup = BUILT_IN_HOST_KIND_LOOKUP): string {
  const ref = workItemRefOf(item.url, kindOf);
  if (ref && (item.icon === undefined || item.icon === "link" || (item.icon === "pull-request") === (ref.type === "review"))) return ref.noun;
  return item.icon === "pull-request" ? "review" : item.icon === "issue" ? "issue" : "item";
}
