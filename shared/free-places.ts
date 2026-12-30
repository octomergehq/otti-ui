/**
 * Who takes the places that the accounts on Free share for their agents. An account that runs many agents leaves the
 * last places to the accounts that run few, so that a newcomer's first agent finds one: it starts another only while it
 * runs fewer than three times as many as there are places open. Of 32 places, one account alone reaches 24, and two
 * reach 14 each. With one place left, an account's first, second or third agent takes it.
 */
const PER_OPEN_PLACE = 3;

/** Whether an account that runs `mine` agents starts another, while the accounts on Free run `running` in `places`. */
export const startsOnFree = (mine: number, running: number, places: number): boolean => mine < PER_OPEN_PLACE * (places - running);

/** How many more it starts, one after the other. */
export const startsLeftOnFree = (mine: number, running: number, places: number): number =>
  Math.max(0, Math.ceil((PER_OPEN_PLACE * (places - running) - mine) / (PER_OPEN_PLACE + 1)));

/** `startsOnFree` in SQL, for the numbers that these expressions give. */
export const startsOnFreeSql = (mine: string, running: string, places: string): string => `(${mine})<${PER_OPEN_PLACE}*(${places}-(${running}))`;
