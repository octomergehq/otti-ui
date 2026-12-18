/** Created once: `toLocaleString` with options builds a formatter per call, and every message's menu and rail mark formats its time on each render. */
let conversationTimestamp: Intl.DateTimeFormat | undefined;

export function formatConversationTimestamp(timestamp?: string): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;

  conversationTimestamp ??= new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return conversationTimestamp.format(date);
}

export function formatConversationDuration(currentTimestamp?: string, previousTimestamp?: string): string | null {
  if (!currentTimestamp || !previousTimestamp) return null;

  const currentMs = Date.parse(currentTimestamp);
  const previousMs = Date.parse(previousTimestamp);
  if (!Number.isFinite(currentMs) || !Number.isFinite(previousMs) || currentMs < previousMs) return null;

  const totalSeconds = Math.floor((currentMs - previousMs) / 1_000);
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m ${totalSeconds % 60}s`;

  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) return `${totalHours}h ${totalMinutes % 60}m`;

  const totalDays = Math.floor(totalHours / 24);
  return `${totalDays}d ${totalHours % 24}h`;
}
