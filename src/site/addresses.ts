/**
 * The public site's pages by address, their names in the top bar and the footer, and where the front page's earlier
 * sections went. The server serves and counts the pages by this list, and the pages' script reads the sections.
 */

/** The pages whose text is src/site/pages/<name>.md, by that name. */
export const SITE_PAGES = {
  home: "/",
  "for-teams": "/for-teams",
  "how-it-works": "/how-it-works",
  "your-agents": "/your-agents",
  pricing: "/pricing",
  security: "/security",
  faq: "/faq",
  download: "/download",
} as const;
export type SitePageName = keyof typeof SITE_PAGES;
export const SITE_PAGE_NAMES = Object.keys(SITE_PAGES) as SitePageName[];

export const ABOUT_PATH = "/about";
export const BLOG_PATH = "/blog";
/** The guides, the blog's second list. A guide is at `/blog/guides/<name>`. */
export const GUIDES_PATH = "/blog/guides";

/** Each page's name in the top bar, the menu and the footer. */
export const PAGE_LABELS: Readonly<Record<Exclude<SitePageName, "home">, string>> = {
  "for-teams": "For teams",
  "how-it-works": "How it works",
  "your-agents": "Your agents",
  pricing: "Pricing",
  security: "Security",
  faq: "FAQ",
  download: "Download",
};

/** The pages the top bar links, before the manual. The footer has them all. */
export const TOP_PAGES = ["for-teams", "how-it-works", "your-agents", "pricing", "security", "download"] as const;

/**
 * The front page was one long page whose sections had addresses of their own (`/#pricing`). Links to them are in the
 * manual, in posts and in messages, so the front page's script leads each to the page that has its subject now. A
 * browser never sends the part after `#`, so the server can't. Agents in the reader's browser are on the front page still,
 * at `/#browser`.
 */
export const MOVED_SECTIONS: Readonly<Record<string, string>> = {
  machines: "/how-it-works",
  memory: "/how-it-works#files",
  subagents: "/how-it-works#sub-agents",
  models: "/how-it-works#models",
  record: "/how-it-works#record",
  agents: "/your-agents",
  tools: "/how-it-works",
  teams: "/for-teams",
  pricing: "/pricing",
  // The app's own old address for signing in.
  login: "/signin",
};

/**
 * Where a link to sign-in or the contact form sits, as the visit's attribution names it (`data-from`): the page, then
 * the place on it. The front page's names start with `landing`, every other page's with its address, so
 * `landing-nav-start` and `pricing-nav-start` are the same button on two pages.
 */
export const linkPlace = (page: string, place: string) => `${page === "home" ? "landing" : page}-${place}`;
