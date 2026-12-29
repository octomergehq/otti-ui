/**
 * What a chat that opens at its first message needs to show it: its transport starts with the latest items, so the
 * items its first rows show are loaded before the page shows them.
 */
import type { ChatSessionClient } from "../../../shared/chat-session-client";
import { DEFAULT_CHAT_WINDOW_SIZE, pathIdsByDepth } from "../../../shared/chat-window";
import { buildTranscriptRows, missingDepths, resolveTranscriptOutline, type TranscriptItem } from "./transcript-model";

/** More rows than a tall window shows. */
const FIRST_ROWS = 24;
/** Items at most this far apart load together. */
const LOAD_GAP = 8;

/** Loads the items that the chat's first rows show and `client` doesn't hold: folded work, which needs none, loads
 * nothing. What fails to load loads again as its row shows. */
export async function loadFirstRows(client: ChatSessionClient): Promise<void> {
  const { conversation } = client.getState();
  const { path, outline } = conversation.window;
  const items = pathIdsByDepth(conversation).map((id, depth): TranscriptItem => ({ depth, id, node: id ? conversation.responses[id] : undefined }));
  const { rows } = buildTranscriptRows({
    items,
    outline: resolveTranscriptOutline(items, outline, { active: path.active, headOnPath: true }),
    active: path.active,
    headDepth: path.active - 1,
    running: false,
    streamingText: false,
    streamingCalls: 0,
    isOpen: () => false,
  });
  const depths = [...missingDepths(rows.slice(0, FIRST_ROWS), items)].sort((left, right) => left - right);
  const ranges: Array<[from: number, to: number]> = [];
  for (const depth of depths) {
    const last = ranges.at(-1);
    if (last && depth - last[1] < LOAD_GAP && depth - last[0] < DEFAULT_CHAT_WINDOW_SIZE) last[1] = depth + 1;
    else ranges.push([depth, depth + 1]);
  }
  await Promise.all(ranges.map(([from, to]) => client.loadRange(from, to)));
}
