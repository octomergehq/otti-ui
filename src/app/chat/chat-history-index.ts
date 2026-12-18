import type { MessageGroup } from "./chat-state";

export interface ChatHistoryIndex {
  groupByNodeId: Map<string, MessageGroup>;
  parentByChildId: Map<string, string | null>;
  sortedChildrenByParentId: Map<string | null, string[]>;
  rootNodeIds: string[];
}

export function buildChatHistoryIndex(messageGroups: MessageGroup[], childrenMap?: Map<string | null, string[]>): ChatHistoryIndex {
  const groupByNodeId = new Map(messageGroups.map((group) => [group.nodeId, group]));
  const parentByChildId = new Map<string, string | null>();
  const sortedChildrenByParentId = new Map<string | null, string[]>();

  for (const [parentId, children] of childrenMap ?? []) {
    const sortedChildren = [...children].sort((leftId, rightId) =>
      (groupByNodeId.get(leftId)?.startTime ?? "").localeCompare(groupByNodeId.get(rightId)?.startTime ?? ""),
    );
    sortedChildrenByParentId.set(parentId, sortedChildren);
    for (const childId of children) parentByChildId.set(childId, parentId);
  }

  const indexedRootNodeIds = sortedChildrenByParentId.get(null);
  const rootNodeIds = indexedRootNodeIds ?? messageGroups.map((group) => group.nodeId).filter((nodeId) => !parentByChildId.has(nodeId));
  return { groupByNodeId, parentByChildId, sortedChildrenByParentId, rootNodeIds };
}

export function getVisibleMessageGroups(
  messageGroups: MessageGroup[],
  index: ChatHistoryIndex,
  selectedBranches: Map<string | null, string>,
  activePath?: Set<string>,
): MessageGroup[] {
  if (index.sortedChildrenByParentId.size === 0) return messageGroups;

  const visibleNodeIds = new Set<string>();
  const selectedRoot = selectedBranches.get(null);
  const activeRoot = index.rootNodeIds.find((nodeId) => activePath?.has(nodeId));
  const rootNodeId = selectedRoot ?? activeRoot ?? index.rootNodeIds[0];
  const queue = rootNodeId ? [rootNodeId] : [];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const nodeId = queue[cursor]!;
    if (visibleNodeIds.has(nodeId)) continue;
    visibleNodeIds.add(nodeId);

    const children = index.sortedChildrenByParentId.get(nodeId);
    if (!children?.length) continue;
    const selectedChild = selectedBranches.get(nodeId);
    const activeChild = children.find((childId) => activePath?.has(childId));
    const next = selectedChild ?? activeChild ?? children[0];
    if (next) queue.push(next);
  }

  return messageGroups.filter((group) => visibleNodeIds.has(group.nodeId));
}
