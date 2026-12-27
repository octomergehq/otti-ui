import { useRef } from "react";

/**
 * A value as it was when `held` came true, for as long as it is; the current one otherwise. A dialog says what was
 * confirmed with it: while it works, which empties the lists its numbers come from, and while it closes, once its owner
 * has forgotten what it was about ("Delete 0 chats?").
 */
export function useHeld<T>(value: T, held: boolean): T {
  const last = useRef(value);
  if (!held) last.current = value;
  return last.current;
}
