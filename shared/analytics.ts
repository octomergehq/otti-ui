/**
 * The funnel's analytics, as the server and the web app
 * share them: the categorical attribution a sign-in carries from the landing
 * page (never an identifier: the same for everyone who came the same way), and
 * the answers to /welcome's optional "How did you hear about r5d?".
 */
import { z } from "zod";

/** The query parameters of a sign-in link that say where it came from: which link (`from`), the referring site's
 * host (`ref`) and the visit's campaign tags. The landing page writes them into its sign-in links for each response;
 * /signin passes them on to /api/auth/login. */
export const ATTRIBUTION_PARAMS = ["from", "ref", "utm_source", "utm_medium", "utm_campaign"] as const;
export type AttributionParam = (typeof ATTRIBUTION_PARAMS)[number];
export type Attribution = Partial<Record<AttributionParam, string>>;

const TOKEN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/** A link name or campaign tag as analytics records it: lowercased, `[a-z0-9._-]`, at most 64 characters; anything
 * else is no value, so free text (or an email someone put in a tag) is never recorded. */
export function attributionToken(value: string | null | undefined): string | null {
  const token = value?.trim().toLowerCase();
  return token && TOKEN.test(token) ? token : null;
}

/** A referring site as analytics records it: `direct`, `internal`, or a host name without its path or query. */
export function referrerHostToken(value: string | null | undefined): string | null {
  const host = value?.trim().toLowerCase().replace(/^www\./, "");
  if (!host) return null;
  if (host === "direct" || host === "internal") return host;
  return HOST.test(host) ? host : null;
}

/** The attribution a URL's query carries, each value checked; unknown parameters are ignored. */
export function attributionOf(params: URLSearchParams): Attribution {
  const attribution: Attribution = {};
  for (const name of ATTRIBUTION_PARAMS) {
    const values = params.getAll(name);
    if (values.length !== 1) continue;
    const value = name === "ref" ? referrerHostToken(values[0]) : attributionToken(values[0]);
    if (value) attribution[name] = value;
  }
  return attribution;
}

/** `attribution` as query parameters to append to a URL. */
export function attributionQuery(attribution: Attribution): URLSearchParams {
  const query = new URLSearchParams();
  for (const name of ATTRIBUTION_PARAMS) if (attribution[name]) query.set(name, attribution[name]!);
  return query;
}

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
