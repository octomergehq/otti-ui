/**
 * Which chats in Needs you have their to-dos folded away, by their row's key, in this browser.
 */
import { useCallback, useState } from "react";

const KEY = "r5d:needs-you-folded";
/** How many are kept, the latest. */
const KEPT = 500;

function read(): readonly string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((key): key is string => typeof key === "string") : [];
  } catch {
    // Storage refused (a private window), or nothing that this app wrote.
    return [];
  }
}

export function useFoldedChats() {
  const [folded, setFolded] = useState(read);
  const toggle = useCallback(
    (key: string) =>
      setFolded((previous) => {
        const next = previous.includes(key) ? previous.filter((other) => other !== key) : [...previous, key].slice(-KEPT);
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          // Storage refused: they stay folded while the list is open.
        }
        return next;
      }),
    [],
  );
  return [folded, toggle] as const;
}
