/**
 * The funnel's analytics, as the server and the web app share them: the answers to /welcome's optional "How did you hear
 * about r5d?", and an account's objection to usage analytics. Where a visit came from is attribution.ts's.
 */
import { z } from "zod";

/** "How did you hear about r5d?" on /welcome: one optional answer from this list, with no
 * text box, so the answer stays in the catalog. The answer is stored as text (`analytics_accounts.heardFrom`), so a
 * new one needs no migration. */
export const HEARD_FROM = [
  { value: "search", label: "Search engine" },
  { value: "hacker_news", label: "Hacker News" },
  { value: "product_hunt", label: "Product Hunt" },
  { value: "reddit", label: "Reddit" },
  { value: "x", label: "X (Twitter)" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "youtube", label: "YouTube" },
  { value: "github", label: "GitHub" },
  { value: "newsletter_or_blog", label: "A newsletter or blog" },
  { value: "friend", label: "A friend or colleague" },
  { value: "other", label: "Other" },
] as const;
export type HeardFrom = (typeof HEARD_FROM)[number]["value"];
export const heardFromSchema = z.enum(HEARD_FROM.map((option) => option.value) as [HeardFrom, ...HeardFrom[]]);

/** Where an account's settings (`user.settings`) keep its objection to usage analytics
 * (Settings → Privacy → Help improve r5d): the time it turned them off. Absent: on. */
export const ANALYTICS_OPT_OUT_SETTING = "analyticsOptedOutAt";

/** Whether an account's parsed settings object to usage analytics. */
export function analyticsOptedOut(settings: unknown): boolean {
  return !!settings && typeof settings === "object" && typeof (settings as Record<string, unknown>)[ANALYTICS_OPT_OUT_SETTING] === "string";
}
