import { z } from "zod";

/**
 * What a restore tells people: the transcript notice of each conversation the
 * restore stopped, and the banner of each account that lost work.
 */

/** What was restored: a backup bundle, a point in time of the database's archive, or a drill's scratch copy. */
export const restoreSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("bundle"), backup: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$/) }).strict(),
  z.object({ kind: z.literal("point-in-time") }).strict(),
  z.object({ kind: z.literal("drill") }).strict(),
]);
export type RestoreSource = z.infer<typeof restoreSourceSchema>;
export const RESTORE_SOURCE_KINDS = ["bundle", "point-in-time", "drill"] as const satisfies readonly RestoreSource["kind"][];
export type RestoreSourceKind = (typeof RESTORE_SOURCE_KINDS)[number];
/** A recorded source's kind; persisted data is untrusted, so anything else is none. */
export const restoreSourceKind = (value: unknown): RestoreSourceKind | undefined =>
  (RESTORE_SOURCE_KINDS as readonly unknown[]).includes(value) ? (value as RestoreSourceKind) : undefined;

/**
 * How a sentence names the restore: a backup bundle "restored from a backup
 * taken at <T>", a point in time "restored to <T>". "Restored to <T>" is true of every restore, so it is also the
 * words for a drill's scratch copy, which nobody is shown, and for a recorded restore whose source is not known.
 */
export const restoredText = (source: RestoreSourceKind | undefined, at: string) =>
  source === "bundle" ? `restored from a backup taken at ${at}` : `restored to ${at}`;

/**
 * What a restore does with the removals made after its restore point: `reapply` them, the default, so that nothing a
 * person deleted or took away comes back; or `keep-restored`, for an administrator who knows of bugged data after the
 * restore point: the restored copy keeps all of them, erasures included, each is recorded, and the administrator
 * decides case by case what to re-apply. Either way, a credential replaced since takes the replaced database's current
 * value. A request without it re-applies.
 */
export const RESTORE_REMOVALS = ["reapply", "keep-restored"] as const;
export const restoreRemovalsSchema = z.enum(RESTORE_REMOVALS);
export type RestoreRemovals = z.infer<typeof restoreRemovalsSchema>;

/** A restore's Stop records this in its payload (`restored`): the restore, and the instant its data describes.
 * `family`: the conversation was not working itself, but a conversation below it was, and its report would have
 * started it. */
export type RestoreStopFact = { restoreId: string; restorePoint: string; source: RestoreSource; family?: true };
const RESTORE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$/;
/** The fact as recorded; persisted data is untrusted, so anything else is no fact. */
export function restoreStopFact(value: unknown): RestoreStopFact | undefined {
  const fact = value as { restoreId?: unknown; restorePoint?: unknown; source?: unknown; family?: unknown } | null | undefined;
  if (!fact || typeof fact !== "object" || typeof fact.restoreId !== "string" || !RESTORE_ID.test(fact.restoreId)) return undefined;
  if (typeof fact.restorePoint !== "string" || !Number.isFinite(Date.parse(fact.restorePoint))) return undefined;
  const source = restoreSourceSchema.safeParse(fact.source);
  return source.success ? { restoreId: fact.restoreId, restorePoint: restorePointIso(fact.restorePoint), source: source.data,
    ...(fact.family === true ? { family: true as const } : {}) } : undefined;
}

/** A recorded restore point, kept to the microsecond: the canonical UTC text the settlement records
 * stays as it is, and any other time that parses is normalised, to the millisecond. */
export function restorePointIso(value: string): string {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(value) && Number.isFinite(Date.parse(value)) ? value : new Date(value).toISOString();
}

/** "2026-11-24 09:15 UTC": a restore point in words, to the minute. */
export const restorePointText = (restorePoint: string) => `${new Date(restorePoint).toISOString().slice(0, 16).replace("T", " ")} UTC`;
/** "2026-11-24 09:15:03 UTC": to the second, for agents and operations to compare with what they see. */
export const restorePointSecond = (restorePoint: string) => `${new Date(restorePoint).toISOString().slice(0, 19).replace("T", " ")} UTC`;

/** A restore as the settlement's steps name it: the instant the restored data describes, and
 * what was restored. */
export type RestoreMoment = { restorePoint: string; source: Pick<RestoreSource, "kind"> };

/** What a call or an operation in flight at the restore point says: whatever happened to it after that went with the
 * timeline the restore discarded. A run's recorded restore may lack its source. */
export function restoredInFlightText(productName: string, restore: { restorePoint: string; source?: Pick<RestoreSource, "kind"> }, what: string) {
  return `${productName} was ${restoredText(restore.source?.kind, restorePointSecond(restore.restorePoint))}; this ${what} was in flight then and may have run afterwards.`;
}

/**
 * What a restore takes away and what it keeps, in the words of the banner and the transcript notice: the work
 * after the restore point is gone from the server (transcripts, conversations, projects), but every worker keeps what is
 * on its disk. A worker whose workspace is ahead of the restored server merges its files onto the restored head and
 * publishes them, and a checkout of a branch made after the point stays on it as it is, with its commits
 * (packages/r5d-worker/src/runtime/workspace/sync/README.md, "After a restore of the server's database"). So the texts
 * say the files and commits workers hold are kept, which is true for every account, with a worker or without:
 * "merged back" or "published again" is not (a branch made after the point stays on its worker unpublished).
 */

/** The transcript notice where a restore stopped a conversation. */
export function restoreStopText(fact: Pick<RestoreStopFact, "restorePoint" | "source" | "family">, productName: string) {
  const restored = `${productName} was ${restoredText(fact.source.kind, restorePointText(fact.restorePoint))}.`;
  if (fact.family) return `${restored} A conversation under this one was working then and was stopped, so this one was stopped too, ` +
    "instead of going on by itself when it reports: what they did after that point is gone from their transcripts. Files and commits " +
    "they made on a worker are kept. Check what they were doing before you continue.";
  return `${restored} This conversation was working then, so it was stopped instead of going on by itself: ` +
    "what it did after that point is gone from its transcript, and calls it had in flight are marked unknown. Files and commits it " +
    "made on a worker are kept. Check what it was doing before you continue it.";
}

/** What one account sees of a restore that discarded work of theirs (GET /api/maintenance). */
export const restoreNoticeViewSchema = z.object({
  restoreId: z.string(),
  restorePoint: z.string(),
  /** What was restored, by kind (its settlement's `source`); null when that is not known. */
  source: z.enum(RESTORE_SOURCE_KINDS).nullable(),
  restoredAt: z.string(),
  /** How many of the account's conversations were working at the restore point and are stopped. */
  stoppedSessions: z.number().int().nonnegative(),
  expiresAt: z.string(),
});
export type RestoreNoticeView = z.infer<typeof restoreNoticeViewSchema>;

/** The banner's words; `at` formats the restore point for the reader. A bundle's reads "Restored from a backup of
 * <T>.", any other "Restored to <T>."; then what is gone and what is kept (above), and the conversations it stopped. */
export function restoreBannerText(notice: Pick<RestoreNoticeView, "restorePoint" | "source" | "stoppedSessions">, at: (iso: string) => string = restorePointText) {
  const base = notice.source === "bundle" ? `Restored from a backup of ${at(notice.restorePoint)}.` : `Restored to ${at(notice.restorePoint)}.`;
  const lost = `${base} Work after it is gone, but the files and commits your workers hold are kept.`;
  if (!notice.stoppedSessions) return lost;
  const one = notice.stoppedSessions === 1;
  const count = one ? "1 of your conversations was" : `${notice.stoppedSessions} of your conversations were`;
  return `${lost} ${count} working then and ${one ? "is" : "are"} stopped: check what ${one ? "it was" : "they were"} doing before you continue ${one ? "it" : "them"}.`;
}
