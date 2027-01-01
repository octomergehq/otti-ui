/**
 * The time by the server's clock. The server says until when something counts by its own (a confirmation, an approval, a
 * pairing), and this computer's clock may be hours away from it: on a PC that runs both Windows and Linux, or with an empty
 * battery. So what the page decides by such a time, it compares with `serverNow()`. The server checks it again itself.
 */

/** Clocks this near to each other are the same: an answer's way here counts as well. */
const SAME_MS = 10_000;

/** How far the server's clock is ahead of this computer's, by its latest answer. */
let aheadMs = 0;

/** Reads the time that the server put on an answer. */
export function noteServerTime(answer: Response): void {
  const ahead = Date.parse(answer.headers.get("date") ?? "") - Date.now();
  if (Number.isFinite(ahead)) aheadMs = Math.abs(ahead) < SAME_MS ? 0 : ahead;
}

/** Now, by the server's clock; by this computer's before the server's first answer. */
export const serverNow = (): number => Date.now() + aheadMs;
