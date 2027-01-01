/**
 * What a chat that opens at its first message needs to show it: its transport starts with the latest items, so the
 * items its first rows show are loaded before the page shows them.
 */
import type { ChatSessionClient } from "../../../shared/chat-session-client";
import { outlineGapAt } from "../../../shared/chat-outline";
import { DEFAULT_CHAT_WINDOW_SIZE } from "../../../shared/chat-window";
import { buildTranscriptRows, missingDepths, resolveTranscriptOutline, transcriptItems } from "./transcript-model";

/** More rows than a tall window shows. */
const FIRST_ROWS = 24;
/** Items at most this far apart load together. */
const LOAD_GAP = 8;

/** Loads the items that the chat's first rows show and `client` doesn't hold: folded work, which needs none, loads
 * nothing. What fails to load loads again as its row shows. */
export async function loadFirstRows(client: ChatSessionClient): Promise<void> {
  // A long chat starts with a gap: the section there says what its rows are.
  if (outlineGapAt(client.getState().conversation.window.outline, 0)) await client.loadSection(0);
  const { conversation } = client.getState();
  const { path, outline } = conversation.window;
  const items = transcriptItems(conversation, new Map());
  const { rows } = buildTranscriptRows({
    items,
    outline: resolveTranscriptOutline(items, outline, { active: path.active, headOnPath: true }),
    active: path.active,
    headDepth: path.active - 1,
    running: false,
    paused: false,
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
