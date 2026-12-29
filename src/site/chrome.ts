/**
 * The markup every public page shares: the document's head, the top bar with its menu, and the footer. The server puts
 * them around each page's own part once, when it starts. Their look is chrome.css. Pure functions of what they are
 * given: no files, no requests.
 *
 * The menu is a popover, so it opens, and closes on Escape or a tap beside it, without script. Icons are named by the
 * id of their symbol (`#i-menu`); the server puts the symbols a page names into the page.
 */
import { ABOUT_PATH, BLOG_PATH, linkPlace, PAGE_LABELS, SITE_PAGES, TOP_PAGES, type SitePageName } from "./addresses";

/** The product's name and wordmark, as the server's edition names them. */
export type SiteBrand = { name: string; wordmark: { base: string; accent: string } };

/** What the pages link to beside themselves, as the server's edition has it. */
export type SiteLinks = {
  /** The manual's https origin. */
  userDocs: string;
  /** Where people report a problem, or null. */
  issues: string | null;
  /** The community's address on this site, or null. */
  community: string | null;
};

/** What every page has around its main part. */
export type SiteChrome = {
  brand: SiteBrand;
  links: SiteLinks;
  favicon: string;
  /** For the copyright line. */
  year: number;
  /** Where the product is built, which the footer names after the copyright ("Built in <place>"), or null for no place. */
  builtIn: string | null;
};

/** The page's head: its title and description, and what link previews show. */
export type SiteHead = {
  /** The document's title. */
  title: string;
  /** What link previews show as the title. */
  previewTitle: string;
  description: string;
  /** The page's absolute address; none for the page that says nothing is here. */
  url: string | null;
  type: "website" | "article";
  /** The picture's tags (src/landing/link-preview.ts), or none. */
  previewTags: readonly string[];
  /** A post's date (YYYY-MM-DD), its tags and the address of its author's page. */
  article?: { published: string; tags: readonly string[]; author: string | null };
  /** The blog's feed, on the pages that name it. */
  feed?: { href: string; title: string };
  /** The address of the page's text as Markdown, where it has one. */
  text?: string;
  /** Drafts and the page that says nothing is here: kept out of search engines. */
  noindex?: boolean;
};

/** One page: its head, what it is called in links' attribution, its styles and its main part. */
export type SitePage = {
  head: SiteHead;
  /** Its name (`linkPlace`): a page's own, or `about`, `blog`, `terms`. */
  name: string;
  /** Its address, for the bar's current page; null for none. */
  path: string | null;
  /** Its stylesheets, their files at their addresses, inline. */
  styles: string;
  /** The address of a stylesheet it shares with other pages, after its own. */
  sheet?: string;
  /** The addresses of its modules. */
  scripts: readonly string[];
  /** What <main> holds. */
  main: string;
  /** What stands after the footer: a dialog. */
  after?: string;
};

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

/** A name's initials: what stands in a portrait's place until there is one. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return letters.map((word) => [...word][0]!.toUpperCase()).join("");
}

/** An icon of the sprites (`i-…` outlines, `b-…` brand marks), beside words that name it. */
export const icon = (name: string, classes = "i") => `<svg class="${classes}" aria-hidden="true" focusable="false"><use href="#${name}"/></svg>`;

/** Otti, the mark, in its small cut. */
export const MARK = `<svg class="brand__mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M27.5 31A55.11 55.11 0 0 1 22 55M21.5 30A14.54 14.54 0 0 1 8 44.5M36.5 31A55.11 55.11 0 0 0 42 55M42.5 30A14.54 14.54 0 0 0 56 44.5" fill="none" stroke="#8b5cf6" stroke-width="5.6" stroke-linecap="round"/><path d="M16.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM2.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM36.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM50.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM16 20a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM23.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0ZM35.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0Z" fill="#06b6d4" fill-rule="evenodd"/></svg>`;

/** The product's accounts elsewhere, in the footer. */
const ACCOUNTS = [
  { mark: "b-github", name: "GitHub", href: "https://github.com/octomergehq" },
  { mark: "b-x", name: "X", href: "https://x.com/octomergehq" },
  { mark: "b-linkedin", name: "LinkedIn", href: "https://www.linkedin.com/company/octomerge" },
  { mark: "b-youtube", name: "YouTube", href: "https://www.youtube.com/@octomergehq" },
  { mark: "b-tiktok", name: "TikTok", href: "https://www.tiktok.com/@octomerge" },
] as const;

/** The makers' names on the pages are theirs. */
const TRADEMARKS = "Claude Code, Codex and Antigravity are trademarks of Anthropic, OpenAI and Google, which aren't affiliated with";

/** The home link: Otti and the wordmark, its accent in cyan. */
function brand(product: SiteBrand): string {
  const { base, accent } = product.wordmark;
  const word = `${escapeHtml(base)}${accent ? `<span>${escapeHtml(accent)}</span>` : ""}`;
  return `<a class="brand" href="/" aria-label="${escapeHtml(product.name)} home">${MARK}<span class="brand__word">${word}</span></a>`;
}

const pageLink = (name: Exclude<SitePageName, "home">, path: string | null) =>
  `<a href="${SITE_PAGES[name]}"${SITE_PAGES[name] === path ? ' aria-current="page"' : ""}>${PAGE_LABELS[name]}</a>`;

/** The top bar, and the menu its button opens where the bar has no room for the links. */
function topBar(chrome: SiteChrome, page: Pick<SitePage, "name" | "path">): string {
  const links = [...TOP_PAGES.map((name) => pageLink(name, page.path)), `<a href="${escapeHtml(chrome.links.userDocs)}">Docs</a>`];
  return `<header class="top">
    <div class="wrap top__row">
      ${brand(chrome.brand)}
      <nav class="top__links" aria-label="Main">
        ${links.join("\n        ")}
      </nav>
      <div class="top__actions">
        <a class="top__signin" href="/signin" data-from="${linkPlace(page.name, "nav-signin")}">Sign in</a>
        <a class="btn top__start" href="/signin" data-from="${linkPlace(page.name, "nav-start")}">Get started</a>
        <button class="top__menu" type="button" popovertarget="menu" aria-label="Menu">${icon("i-menu")}</button>
      </div>
    </div>
  </header>
  <div class="menu" id="menu" popover>
    <nav class="wrap" aria-label="Menu">
      ${links.join("\n      ")}
      <a href="/signin" data-from="${linkPlace(page.name, "menu")}">Sign in</a>
    </nav>
  </div>`;
}

const column = (links: readonly string[]) => `<ul>${links.map((link) => `<li>${link}</li>`).join("")}</ul>`;

function footer(chrome: SiteChrome, page: Pick<SitePage, "name" | "path">): string {
  const { links, brand: product } = chrome;
  const name = escapeHtml(product.name);
  const plain = (href: string, label: string) => `<a href="${escapeHtml(href)}"${href === page.path ? ' aria-current="page"' : ""}>${label}</a>`;
  const accounts = [
    ...ACCOUNTS.map(({ mark, name: site, href }) => `<li><a href="${href}" rel="me noopener" aria-label="${name} on ${site}">${icon(mark, "b")}</a></li>`),
    ...(links.community ? [`<li><a href="${escapeHtml(links.community)}" aria-label="${name} on Discord">${icon("b-discord", "b")}</a></li>`] : []),
  ];
  return `<footer class="foot">
    <div class="wrap foot__row">
      <div>
        ${brand(product)}
        <ul class="foot__social" aria-label="${name} elsewhere">
          ${accounts.join("\n          ")}
        </ul>
      </div>
      <nav class="foot__links" aria-label="Footer">
        ${column((Object.keys(PAGE_LABELS) as (keyof typeof PAGE_LABELS)[]).map((name_) => pageLink(name_, page.path)))}
        ${column([
          plain(ABOUT_PATH, "About"),
          plain(BLOG_PATH, "Blog"),
          plain(links.userDocs, "Docs"),
          ...(links.community ? [plain(links.community, "Community")] : []),
          ...(links.issues ? [plain(links.issues, "Report a problem")] : []),
          `<a href="/contact" data-from="${linkPlace(page.name, "footer")}">Contact</a>`,
        ])}
        ${column([plain("/terms", "Terms"), plain("/privacy", "Privacy"), plain("/cookies", "Cookies")])}
      </nav>
      <div class="foot__small">
        <p class="foot__copy"><span>© ${chrome.year} ${name}</span>${chrome.builtIn ? `<span>Built in ${escapeHtml(chrome.builtIn)}</span>` : ""}</p>
        <p>${TRADEMARKS} ${name}.</p>
      </div>
    </div>
  </footer>`;
}

function head(chrome: SiteChrome, page: SitePage): string {
  const { head: view } = page;
  const description = escapeHtml(view.description);
  const previewTitle = escapeHtml(view.previewTitle);
  return [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${escapeHtml(view.title)}</title>`,
    `<meta name="description" content="${description}">`,
    ...(view.noindex ? [`<meta name="robots" content="noindex">`] : []),
    ...(view.url ? [`<link rel="canonical" href="${escapeHtml(view.url)}">`] : []),
    ...(view.feed ? [`<link rel="alternate" type="application/rss+xml" title="${escapeHtml(view.feed.title)}" href="${escapeHtml(view.feed.href)}">`] : []),
    ...(view.text ? [`<link rel="alternate" type="text/markdown" href="${escapeHtml(view.text)}">`] : []),
    `<link rel="icon" type="image/svg+xml" href="${escapeHtml(chrome.favicon)}">`,
    `<meta property="og:site_name" content="${escapeHtml(chrome.brand.name)}">`,
    `<meta property="og:type" content="${view.type}">`,
    `<meta property="og:title" content="${previewTitle}">`,
    `<meta property="og:description" content="${description}">`,
    ...(view.url ? [`<meta property="og:url" content="${escapeHtml(view.url)}">`] : []),
    ...(view.article
      ? [
          `<meta property="article:published_time" content="${view.article.published}">`,
          ...(view.article.author ? [`<meta property="article:author" content="${escapeHtml(view.article.author)}">`] : []),
          ...view.article.tags.map((tag) => `<meta property="article:tag" content="${escapeHtml(tag)}">`),
        ]
      : []),
    ...view.previewTags,
    `<meta name="twitter:site" content="@octomergehq">`,
    `<meta name="twitter:title" content="${previewTitle}">`,
    `<meta name="twitter:description" content="${description}">`,
    `<meta name="color-scheme" content="light dark">`,
    `<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">`,
    `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#060b18">`,
    `<style>\n${page.styles}\n  </style>`,
    ...(page.sheet ? [`<link rel="stylesheet" href="${escapeHtml(page.sheet)}">`] : []),
    ...page.scripts.map((script) => `<script type="module" src="${escapeHtml(script)}"></script>`),
  ].join("\n  ");
}

/** The whole document. */
export function siteDocument(chrome: SiteChrome, page: SitePage): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  ${head(chrome, page)}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  ${topBar(chrome, page)}

  <main id="main">
${page.main}
  </main>

  ${footer(chrome, page)}${page.after ? `\n  ${page.after}` : ""}
</body>
</html>
`;
}
