/**
 * The markup of the about page and the blog: the page around them (its head with the link previews, the header and
 * the footer) and each page's main. The server renders them once when it starts, from the Markdown of this folder;
 * their look is site.css, which every page carries inline. Pure functions of what they are given: no files, no
 * requests, no scripts.
 *
 * Every text here that names the product takes the name the server's edition gives it.
 */

/** The product's name and wordmark, as the server's edition names them. */
export type SiteBrand = { name: string; wordmark: { base: string; accent: string } };
export type PictureView = { src: string; alt: string; width: number; height: number };

/** What every page has around its main. */
export type SiteChrome = {
  brand: SiteBrand;
  /** site.css, its files at their addresses. */
  styles: string;
  favicon: string;
  feed: { href: string; title: string };
  /** The manual's https origin. */
  userDocs: string;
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
  /** Drafts and the page that says nothing is here: kept out of search engines. */
  noindex?: boolean;
};

export type SiteSection = "about" | "blog";

/** A link of the about page's row: an https address or a path of this site. */
export type LinkView = { label: string; href: string };
export type AboutView = { title: string; author: string; portrait: PictureView | null; links: readonly LinkView[]; html: string };
export type PostSummaryView = { href: string; title: string; description: string; date: string; tags: readonly string[]; draft: boolean };
export type BlogIndexView = {
  title: string;
  description: string;
  html: string;
  feedHref: string;
  posts: readonly PostSummaryView[];
  /** What the index says while it lists no post; null for "No posts yet." */
  empty: string | null;
  /** The about page, which the empty index sends its reader on to. */
  about: LinkView;
};
export type PostView = PostSummaryView & {
  author: string;
  /** The author's page, where the author is the about page's. */
  authorHref: string | null;
  minutes: number;
  cover: PictureView | null;
  html: string;
  feedHref: string;
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

/** "4 December 2026". */
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dateLabel = (date: string) => DATE.format(new Date(`${date}T00:00:00Z`));

/** Otti, the mark, in its small cut (as the legal pages and the contact form draw it). */
const MARK = `<svg class="brand__mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M27.5 31A55.11 55.11 0 0 1 22 55M21.5 30A14.54 14.54 0 0 1 8 44.5M36.5 31A55.11 55.11 0 0 0 42 55M42.5 30A14.54 14.54 0 0 0 56 44.5" fill="none" stroke="#8b5cf6" stroke-width="5.6" stroke-linecap="round"/><path d="M16.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM2.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM36.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM50.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM16 20a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM23.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0ZM35.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0Z" fill="#06b6d4" fill-rule="evenodd"/></svg>`;

/** The home link: Otti and the wordmark, its accent in cyan. */
function brand(product: SiteBrand, variant: string): string {
  const { base, accent } = product.wordmark;
  const word = `${escapeHtml(base)}${accent ? `<span>${escapeHtml(accent)}</span>` : ""}`;
  return `<a class="brand${variant}" href="/" aria-label="${escapeHtml(product.name)} home">${MARK}<span class="brand__word">${word}</span></a>`;
}

const picture = (view: PictureView, attributes: string) =>
  `<img src="${escapeHtml(view.src)}" alt="${escapeHtml(view.alt)}" width="${view.width}" height="${view.height}"${attributes}>`;

/** The whole document: `main` in the page around it, the header naming `section` as the current one. */
export function sitePage(chrome: SiteChrome, head: SiteHead, section: SiteSection | null, main: string): string {
  const product = escapeHtml(chrome.brand.name);
  const meta = [
    `<meta name="description" content="${escapeHtml(head.description)}">`,
    ...(head.noindex ? [`<meta name="robots" content="noindex">`] : []),
    ...(head.url ? [`<link rel="canonical" href="${escapeHtml(head.url)}">`] : []),
    `<link rel="alternate" type="application/rss+xml" title="${escapeHtml(chrome.feed.title)}" href="${escapeHtml(chrome.feed.href)}">`,
    `<link rel="icon" type="image/svg+xml" href="${escapeHtml(chrome.favicon)}">`,
    `<meta property="og:site_name" content="${product}">`,
    `<meta property="og:type" content="${head.type}">`,
    `<meta property="og:title" content="${escapeHtml(head.previewTitle)}">`,
    `<meta property="og:description" content="${escapeHtml(head.description)}">`,
    ...(head.url ? [`<meta property="og:url" content="${escapeHtml(head.url)}">`] : []),
    ...(head.article
      ? [
          `<meta property="article:published_time" content="${head.article.published}">`,
          ...(head.article.author ? [`<meta property="article:author" content="${escapeHtml(head.article.author)}">`] : []),
          ...head.article.tags.map((tag) => `<meta property="article:tag" content="${escapeHtml(tag)}">`),
        ]
      : []),
    ...head.previewTags,
    `<meta name="twitter:title" content="${escapeHtml(head.previewTitle)}">`,
    `<meta name="twitter:description" content="${escapeHtml(head.description)}">`,
  ].join("\n  ");
  const nav = (["about", "blog"] as const)
    .map((key) => `<a href="/${key}"${key === section ? ' aria-current="page"' : ""}>${key === "about" ? "About" : "Blog"}</a>`)
    .join("\n        ");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(head.title)}</title>
  ${meta}
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#060b18">
  <style>
${chrome.styles}
  </style>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap">
      ${brand(chrome.brand, "")}
      <nav aria-label="Site">
        ${nav}
      </nav>
    </div>
  </header>

  <main id="main">
${main}
  </main>

  <footer class="site-footer">
    <div class="wrap">
      ${brand(chrome.brand, " brand--foot")}
      <nav aria-label="Footer">
        <a href="/about">About</a>
        <a href="/blog">Blog</a>
        <a href="${escapeHtml(chrome.feed.href)}">RSS</a>
        <a href="${escapeHtml(chrome.userDocs)}">Docs</a>
        <a href="/contact">Contact</a>
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/cookies">Cookies</a>
      </nav>
      <p class="site-footer__copy">© ${chrome.year} ${product}${chrome.builtIn ? ` · Built in ${escapeHtml(chrome.builtIn)}` : ""}</p>
    </div>
  </footer>
</body>
</html>
`;
}

/** The first letters of a name's first and last words: what stands in the portrait's place until there is one. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return letters.map((word) => [...word][0]!.toUpperCase()).join("");
}

/**
 * /about: a letter from its author. The title and the name stand beside the portrait, upright (4 : 5); without a
 * portrait in the front matter its place holds the author's initials, so the page is laid out the same before the
 * photo arrives. Then the text, and under it the row of links, where the author is elsewhere.
 */
export function aboutMain(view: AboutView): string {
  const portrait = view.portrait
    ? picture(view.portrait, ` class="about__portrait" fetchpriority="high"`)
    : `<div class="about__portrait about__portrait--none" role="img" aria-label="${escapeHtml(view.author)}">${escapeHtml(initials(view.author))}</div>`;
  const links = view.links.length
    ? `
      <nav class="article__foot" aria-label="${escapeHtml(view.author)} elsewhere">
${view.links.map((link) => `        <a href="${escapeHtml(link.href)}"${link.href.startsWith("/") ? "" : ' rel="me noopener"'}>${escapeHtml(link.label)}</a>`).join("\n")}
      </nav>`
    : "";
  return `    <article class="article article--about">
      <header class="article__head about__head">
        <h1>${escapeHtml(view.title)}</h1>
        <p class="about__name">${escapeHtml(view.author)}</p>
        ${portrait}
      </header>
      <div class="prose">
${view.html}      </div>${links}
    </article>`;
}

const draftBadge = (draft: boolean) => (draft ? `<span class="badge">Draft</span>` : "");
const tagList = (tags: readonly string[]) =>
  tags.length ? `<ul class="tags" aria-label="Tags">${tags.map((tag) => `<li>${escapeHtml(tag)}</li>`).join("")}</ul>` : "";

/** The brand's picture, a git octopus merge: branches leave one line and come back to it in one commit. Its colours
 * are the page's (site.css), so it follows the scheme. */
const MERGE = `<svg class="merge" viewBox="0 0 720 300" aria-hidden="true" focusable="false"><g fill="none" stroke-width="5" stroke-linecap="round"><path class="merge__main" d="M40 150H680"/><path class="merge__branch" d="M160 150C205 150 200 54 245 54H470C520 54 515 150 560 150"/><path class="merge__branch" d="M160 150C200 150 200 104 240 104H470C515 104 515 150 560 150"/><path class="merge__branch" d="M160 150C200 150 200 196 240 196H470C515 196 515 150 560 150"/><path class="merge__branch" d="M160 150C205 150 200 246 245 246H470C520 246 515 150 560 150"/></g><circle class="merge__commit merge__main" cx="80" cy="150" r="10"/><circle class="merge__commit merge__main" cx="160" cy="150" r="10"/><circle class="merge__commit merge__branch" cx="300" cy="54" r="10"/><circle class="merge__commit merge__branch" cx="410" cy="54" r="10"/><circle class="merge__commit merge__branch" cx="330" cy="104" r="10"/><circle class="merge__commit merge__branch" cx="280" cy="196" r="10"/><circle class="merge__commit merge__branch" cx="400" cy="196" r="10"/><circle class="merge__commit merge__branch" cx="350" cy="246" r="10"/><circle class="merge__ring" cx="560" cy="150" r="24"/><circle class="merge__done" cx="560" cy="150" r="15"/><circle class="merge__commit merge__main" cx="640" cy="150" r="10"/></svg>`;

/** /blog: the posts, newest first. While it lists none, it says so under the brand's picture and sends its reader on
 * to the about page; the feed's link stands below either way. */
export function blogIndexMain(view: BlogIndexView): string {
  const posts = view.posts.length
    ? `<ul class="posts">
${view.posts
  .map(
    (post) => `        <li>
          <article class="post-card">
            <h2><a href="${escapeHtml(post.href)}">${escapeHtml(post.title)}</a></h2>
            <p class="byline"><time datetime="${post.date}">${dateLabel(post.date)}</time>${draftBadge(post.draft)}</p>
            <p class="post-card__description">${escapeHtml(post.description)}</p>
            ${tagList(post.tags)}
          </article>
        </li>`,
  )
  .join("\n")}
      </ul>`
    : `<div class="empty">
        ${MERGE}
        <p class="empty__text">${escapeHtml(view.empty ?? "No posts yet.")}</p>
        <p class="empty__on"><a href="${escapeHtml(view.about.href)}">${escapeHtml(view.about.label)}</a></p>
      </div>`;
  return `    <div class="index">
      <header class="index__head">
        <h1>${escapeHtml(view.title)}</h1>
        <p class="lede">${escapeHtml(view.description)}</p>
${view.html ? `        <div class="prose">\n${view.html}        </div>\n` : ""}      </header>
      ${posts}
      <p class="index__feed"><a href="${escapeHtml(view.feedHref)}">RSS feed</a></p>
    </div>`;
}

/** /blog/<slug>: a post with its byline. */
export function postMain(view: PostView): string {
  const author = view.authorHref ? `<a href="${escapeHtml(view.authorHref)}" rel="author">${escapeHtml(view.author)}</a>` : escapeHtml(view.author);
  const cover = view.cover ? `\n      <figure class="cover">${picture(view.cover, ` fetchpriority="high"`)}</figure>` : "";
  return `    <article class="article">
      <header class="article__head">
        <p class="kicker"><a href="/blog">Blog</a>${draftBadge(view.draft)}</p>
        <h1>${escapeHtml(view.title)}</h1>
        <p class="byline"><span>By ${author}</span><span class="sep" aria-hidden="true">·</span><time datetime="${view.date}">${dateLabel(view.date)}</time><span class="sep" aria-hidden="true">·</span><span>${view.minutes} min read</span></p>
        ${tagList(view.tags)}
      </header>${cover}
      <div class="prose">
${view.html}      </div>
      <footer class="article__foot">
        <a href="/blog">All posts</a>
        <a href="${escapeHtml(view.feedHref)}">RSS feed</a>
      </footer>
    </article>`;
}

/** Any other address under /about or /blog. */
export function notFoundMain(): string {
  return `    <div class="article">
      <h1>Not found</h1>
      <p class="lede">There's no page at this address.</p>
      <p class="not-found__links"><a href="/blog">All posts</a><a href="/">Home</a></p>
    </div>`;
}
