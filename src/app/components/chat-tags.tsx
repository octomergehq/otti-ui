/**
 * Chat tags in the sidebar and the top bar: badges on rows, the Tags…
 * dialog of the chat menu and of a selection of chats, and Manage tags in
 * More; Latest's filter is in latest-filter.tsx. Tags are the owner's own;
 * team pages never show them.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Loader2, Minus, PenLine, Plus, Tag, Trash2, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  CHAT_TAG_COLORS,
  CHAT_TAG_NAME_MAX_LENGTH,
  defaultChatTagColor,
  isValidChatTagName,
  normalizeChatTagInput,
  type ChatTag,
  type ChatTagColor,
} from "../../../shared/chat-tags";

const TAGS_QUERY_KEY = ["getChatTags"] as const;
type TagsPayload = { tags: Array<ChatTag & { chatCount: number }>; sessions: Array<{ sessionId: string; tagIds: string[] }> };
type TagsData = { status: 200; payload: TagsPayload };

/** Each palette colour as a badge (tinted background, readable text) and as a dot, in light and dark mode. */
export const TAG_COLOR_CLASSES: Record<ChatTagColor, { badge: string; dot: string; label: string }> = {
  gray: { badge: "bg-zinc-500/15 text-zinc-700 dark:bg-zinc-400/15 dark:text-zinc-300", dot: "bg-zinc-500 dark:bg-zinc-400", label: "Gray" },
  red: { badge: "bg-red-500/15 text-red-700 dark:bg-red-400/15 dark:text-red-300", dot: "bg-red-500 dark:bg-red-400", label: "Red" },
  orange: { badge: "bg-orange-500/15 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300", dot: "bg-orange-500 dark:bg-orange-400", label: "Orange" },
  amber: { badge: "bg-amber-500/20 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300", dot: "bg-amber-500 dark:bg-amber-400", label: "Amber" },
  green: { badge: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300", dot: "bg-emerald-500 dark:bg-emerald-400", label: "Green" },
  teal: { badge: "bg-teal-500/15 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300", dot: "bg-teal-500 dark:bg-teal-400", label: "Teal" },
  blue: { badge: "bg-blue-500/15 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300", dot: "bg-blue-500 dark:bg-blue-400", label: "Blue" },
  violet: { badge: "bg-violet-500/15 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300", dot: "bg-violet-500 dark:bg-violet-400", label: "Violet" },
  pink: { badge: "bg-pink-500/15 text-pink-700 dark:bg-pink-400/15 dark:text-pink-300", dot: "bg-pink-500 dark:bg-pink-400", label: "Pink" },
};

function patchTags(update: (data: TagsPayload) => TagsPayload) {
  queryClient.setQueryData<TagsData>([...TAGS_QUERY_KEY], (previous) => (previous?.status === 200 ? { ...previous, payload: update(previous.payload) } : previous));
}
const refreshTags = () =>
  Promise.all([queryClient.invalidateQueries({ queryKey: [...TAGS_QUERY_KEY] }), queryClient.invalidateQueries({ queryKey: ["getRecentChats"] })]);

/** The user's tags and which chats carry them; the change feed refreshes them. */
export function useChatTags(enabled = true) {
  const query = api.getChatTags.useQuery({ queryKey: [...TAGS_QUERY_KEY], queryData: {}, enabled });
  const payload = query.data?.status === 200 ? query.data.payload : null;
  return useMemo(() => {
    const tags = payload?.tags ?? [];
    const byId = new Map(tags.map((tag) => [tag.id, tag]));
    const bySession = new Map((payload?.sessions ?? []).map((entry) => [entry.sessionId, entry.tagIds]));
    return {
      tags,
      byId,
      loaded: !!payload,
      /** A chat's tags in the order they were put on it. */
      tagsOf: (sessionId: string): ChatTag[] => (bySession.get(sessionId) ?? []).flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])),
      hasTag: (sessionId: string, tagId: string) => bySession.get(sessionId)?.includes(tagId) ?? false,
    };
  }, [payload]);
}

/** Put a tag on chats or take it off them, shown at once. */
async function setChatsTag(sessionIds: readonly string[], tagId: string, on: boolean) {
  await queryClient.cancelQueries({ queryKey: [...TAGS_QUERY_KEY] });
  patchTags((data) => {
    const bySession = new Map(data.sessions.map((entry) => [entry.sessionId, entry.tagIds]));
    let change = 0;
    for (const sessionId of sessionIds) {
      const current = bySession.get(sessionId) ?? [];
      if (on === current.includes(tagId)) continue;
      bySession.set(sessionId, on ? [...current, tagId] : current.filter((id) => id !== tagId));
      change += on ? 1 : -1;
    }
    return {
      tags: data.tags.map((tag) => (tag.id === tagId ? { ...tag, chatCount: Math.max(0, tag.chatCount + change) } : tag)),
      sessions: [...bySession].flatMap(([sessionId, tagIds]) => (tagIds.length ? [{ sessionId, tagIds }] : [])),
    };
  });
  try {
    await client.setChatsTag({ params: { tagId }, body: { sessionIds: [...sessionIds], tagged: on } });
  } finally {
    void refreshTags();
  }
}

/** A tag as a small coloured badge. Where space is tight, it shortens its name. The name's line is the badge's 16 px,
 * not its 10 px words: a name that shortens clips to its line, and a 10 px line would cut off its descenders. */
export function ChatTagBadge({ tag, className }: { tag: ChatTag; className?: string }) {
  return (
    <span className={cn("inline-flex h-4 min-w-0 max-w-[9rem] items-center rounded px-1 text-[10px] font-medium leading-4", TAG_COLOR_CLASSES[tag.color].badge, className)}>
      <span className="truncate">{tag.name}</span>
    </span>
  );
}

export function ChatTagDot({ color, className }: { color: ChatTagColor; className?: string }) {
  return <span aria-hidden="true" className={cn("inline-block size-2 shrink-0 rounded-full", TAG_COLOR_CLASSES[color].dot, className)} />;
}

/**
 * A chat's tags on one line, with "+2" for the rest. A row that is too narrow
 * for them beside its other details puts them on a line of their own; there
 * the badges shorten their names rather than overflow.
 */
export function ChatTagBadges({ tags, max = 2, className }: { tags: readonly ChatTag[]; max?: number; className?: string }) {
  if (!tags.length) return null;
  const shown = tags.slice(0, max);
  const rest = tags.length - shown.length;
  const label = `Tags: ${tags.map((tag) => tag.name).join(", ")}`;
  return (
    <span className={cn("flex min-w-0 max-w-full items-center gap-1 overflow-hidden", className)} title={label} aria-label={label} role="img">
      {shown.map((tag) => (
        <ChatTagBadge key={tag.id} tag={tag} />
      ))}
      {rest > 0 ? <span className="shrink-0 text-[10px] font-medium leading-none text-muted-foreground tabular-nums">+{rest}</span> : null}
    </span>
  );
}

/** Colour choices for a tag. */
function ColorSwatches({ value, onChange, disabled, size = "md" }: { value: ChatTagColor; onChange: (color: ChatTagColor) => void; disabled?: boolean; size?: "sm" | "md" }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Colour">
      {CHAT_TAG_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={TAG_COLOR_CLASSES[color].label}
          title={TAG_COLOR_CLASSES[color].label}
          disabled={disabled}
          onClick={() => onChange(color)}
          className={cn(
            "flex cursor-pointer items-center justify-center rounded-full ring-offset-2 ring-offset-background transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
            size === "sm" ? "size-5" : "size-6",
            TAG_COLOR_CLASSES[color].dot,
            value === color && "ring-2 ring-foreground/70",
          )}
        >
          {value === color ? <Check className={cn("text-white", size === "sm" ? "size-3" : "size-3.5")} aria-hidden="true" /> : null}
        </button>
      ))}
    </div>
  );
}

/**
 * Tags… for one chat, or for a selection of chats: a bottom sheet on phones, a
 * dialog on desktop. `description` names what is tagged: the chat, or how
 * many chats. For several chats, a tag shows how many of them have it, and
 * Remove takes it off all of them at once.
 */
export function ChatTagsDialog({
  sessionIds,
  description,
  open,
  onOpenChange,
}: {
  sessionIds: readonly string[];
  description: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const isMobile = useIsMobile();
  const body = open ? <ChatTagsEditor sessionIds={sessionIds} onDone={() => onOpenChange(false)} autoFocus={!isMobile} /> : null;
  if (isMobile)
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="max-h-[85dvh] pb-[env(safe-area-inset-bottom)]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Tags</DrawerTitle>
            <DrawerDescription className="truncate">{description}</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 overflow-y-auto px-4 pb-4">{body}</div>
        </DrawerContent>
      </Drawer>
    );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* A zero-minimum grid track keeps long chat titles from widening the editor past the dialog. */}
      <DialogContent className="grid-cols-1 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tags</DialogTitle>
          <DialogDescription className="truncate">{description}</DialogDescription>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}

type TagState = "on" | "off" | "some";

function ChatTagsEditor({ sessionIds, onDone, autoFocus }: { sessionIds: readonly string[]; onDone: () => void; autoFocus: boolean }) {
  const tags = useChatTags();
  const [search, setSearch] = useState("");
  const [newColor, setNewColor] = useState<ChatTagColor | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  const exact = tags.tags.find((tag) => tag.name === search);
  const matches = search ? tags.tags.filter((tag) => tag.name.includes(search)) : tags.tags;
  const canCreate = isValidChatTagName(search) && !exact;
  const color = newColor ?? defaultChatTagColor(search);
  const several = sessionIds.length > 1;
  // How many of the chats have the tag, and whether that is all, none or some of them.
  const countOf = (tagId: string) => sessionIds.filter((sessionId) => tags.hasTag(sessionId, tagId)).length;
  const stateOf = (count: number): TagState => (count === 0 ? "off" : count === sessionIds.length ? "on" : "some");

  const setTag = (tagId: string, on: boolean) => {
    setError(null);
    void setChatsTag(sessionIds, tagId, on).catch((cause) => setError(apiErrorMessage(cause, "The tag could not be changed")));
  };
  // A tag that some or none of the chats have goes on all of them; one they all have comes off.
  const toggle = (tagId: string) => setTag(tagId, stateOf(countOf(tagId)) !== "on");
  const create = async () => {
    if (!canCreate || creating) return;
    setCreating(true);
    setError(null);
    try {
      await client.createChatTag({ body: { name: search, color, sessionIds: [...sessionIds] } });
      setSearch("");
      setNewColor(null);
      await refreshTags();
    } catch (cause) {
      setError(apiErrorMessage(cause, "The tag could not be created"));
    } finally {
      setCreating(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (exact) toggle(exact.id);
    else void create();
  };

  return (
    <div className="space-y-3">
      <Input
        ref={inputRef}
        value={search}
        onChange={(event) => {
          setSearch(normalizeChatTagInput(event.target.value));
          setError(null);
        }}
        onKeyDown={onKeyDown}
        placeholder={tags.tags.length ? "Search or create a tag" : "Name a new tag, such as bug-fix"}
        aria-label="Search or create a tag"
        maxLength={CHAT_TAG_NAME_MAX_LENGTH}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
      />
      {several ? (
        <p className="text-xs text-muted-foreground">
          Select a tag to put it on all {sessionIds.length} chats, or one they all have to take it off. A dash means only some of them have it; Remove takes
          a tag off all of them.
        </p>
      ) : null}
      <div className="max-h-64 space-y-0.5 overflow-y-auto" role="group" aria-label="Tags">
        {matches.map((tag) => {
          const count = countOf(tag.id);
          const state = stateOf(count);
          const removeLabel = `Remove ${tag.name} from ${state === "on" ? `all ${count} chats` : count === 1 ? "the chat that has it" : `the ${count} chats that have it`}`;
          return (
            <div key={tag.id} className="flex items-center gap-1 rounded-md transition-colors hover:bg-muted">
              <button
                type="button"
                role="checkbox"
                aria-checked={state === "on" ? true : state === "some" ? "mixed" : false}
                title={state === "some" ? `${count} of the ${sessionIds.length} chats have it: select to put it on all of them` : undefined}
                onClick={() => toggle(tag.id)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left text-sm"
              >
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                    state === "off" ? "border-muted-foreground/40" : "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {state === "on" ? <Check className="size-3" aria-hidden="true" /> : state === "some" ? <Minus className="size-3" aria-hidden="true" /> : null}
                </span>
                <ChatTagDot color={tag.color} />
                <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                {state === "some" ? (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {count} of {sessionIds.length}
                  </span>
                ) : null}
              </button>
              {/* Untags all the chats at once, also those of a tag only some of them have. */}
              {several && state !== "off" ? (
                <Button
                  variant="ghost"
                  size="xs"
                  aria-label={removeLabel}
                  title={removeLabel}
                  onClick={() => setTag(tag.id, false)}
                  className="mr-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/10"
                >
                  <X />
                  Remove
                </Button>
              ) : null}
            </div>
          );
        })}
        {tags.loaded && !matches.length && !canCreate ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">
            {search ? (search.endsWith("-") ? "A tag ends with a letter or a digit." : "No tag matches.") : "No tags yet. Type a name to create one."}
          </p>
        ) : null}
      </div>
      {canCreate ? (
        <div className="space-y-2 rounded-md border border-dashed p-2">
          <button
            type="button"
            onClick={() => void create()}
            disabled={creating}
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-muted disabled:opacity-50"
          >
            {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            <span className="min-w-0 truncate">
              Create <ChatTagBadge tag={{ id: "new", name: search, color }} className="h-5 align-middle text-xs" />
              {several ? ` for the ${sessionIds.length} chats` : null}
            </span>
            <kbd className="ml-auto hidden rounded border px-1 text-[10px] text-muted-foreground sm:inline">Enter</kbd>
          </button>
          <ColorSwatches value={color} onChange={setNewColor} disabled={creating} size="sm" />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button variant="outline" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

/** Manage tags, in the sidebar's More tab: rename, recolour and delete. */
export function ManageChatTags() {
  const tags = useChatTags();
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<(ChatTag & { chatCount: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deleteMutation = api.deleteChatTag.useMutation();
  return (
    <section aria-label="Tags" className="space-y-1">
      <h3 className="flex items-center gap-1.5 px-3 pt-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
        <Tag className="size-3" aria-hidden="true" />
        Tags
      </h3>
      {!tags.loaded ? (
        <p className="px-3 py-1 text-xs text-muted-foreground">Loading tags…</p>
      ) : tags.tags.length === 0 ? (
        <p className="px-3 py-1 text-xs text-muted-foreground">No tags yet. Add one from a chat's menu with Tags….</p>
      ) : (
        <ul className="space-y-0.5 px-1">
          {tags.tags.map((tag) =>
            editing === tag.id ? (
              <li key={tag.id}>
                <TagEditor tag={tag} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={tag.id} className="group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60">
                <ChatTagDot color={tag.color} />
                <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums" title={`${tag.chatCount} chat${tag.chatCount === 1 ? "" : "s"}`}>
                  {tag.chatCount}
                </span>
                <Button variant="ghost" size="icon-xs" aria-label={`Edit tag ${tag.name}`} title="Rename or recolour" onClick={() => setEditing(tag.id)}>
                  <PenLine />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete tag ${tag.name}`}
                  title="Delete"
                  onClick={() => {
                    setError(null);
                    setDeleting(tag);
                  }}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 />
                </Button>
              </li>
            ),
          )}
        </ul>
      )}
      <Dialog open={deleting !== null} onOpenChange={(open) => !open && !deleteMutation.isPending && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete tag {deleting?.name}?</DialogTitle>
            <DialogDescription>
              {deleting?.chatCount
                ? deleting.chatCount === 1
                  ? "It is removed from the chat that has it. The chat stays."
                  : `It is removed from the ${deleting.chatCount} chats that have it. The chats stay.`
                : "No chat has it."}
            </DialogDescription>
          </DialogHeader>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={deleteMutation.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (!deleting) return;
                deleteMutation.mutate(
                  { params: { tagId: deleting.id } },
                  {
                    onSuccess: () => setDeleting(null),
                    onError: (cause) => setError(apiErrorMessage(cause, "The tag could not be deleted")),
                    onSettled: () => void refreshTags(),
                  },
                );
              }}
            >
              {deleteMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function TagEditor({ tag, onDone }: { tag: ChatTag; onDone: () => void }) {
  const [name, setName] = useState(tag.name);
  const [color, setColor] = useState<ChatTagColor>(tag.color);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = isValidChatTagName(name);
  const save = async () => {
    if (!valid || saving) return;
    if (name === tag.name && color === tag.color) return onDone();
    setSaving(true);
    setError(null);
    try {
      await client.updateChatTag({ params: { tagId: tag.id }, body: { name, color } });
      await refreshTags();
      onDone();
    } catch (cause) {
      setError(apiErrorMessage(cause, "The tag could not be saved"));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div
      className="space-y-2 rounded-md border bg-background p-2"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onDone();
        }
      }}
    >
      <Input
        autoFocus
        value={name}
        aria-label="Tag name"
        onChange={(event) => {
          setName(normalizeChatTagInput(event.target.value));
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void save();
          }
        }}
        maxLength={CHAT_TAG_NAME_MAX_LENGTH}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="h-8 text-sm"
      />
      <ColorSwatches value={color} onChange={setColor} disabled={saving} size="sm" />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="xs" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
        <Button size="xs" onClick={() => void save()} disabled={!valid || saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Check />}
          Save
        </Button>
      </div>
    </div>
  );
}
