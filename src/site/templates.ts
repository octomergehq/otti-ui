/**
 * The markup of the pages that are an article: the about page, the blog's lists, its posts and its guides, and a page that
 * is one text; and a guide's form as plain Markdown. The page around them is chrome.ts's, their look site.css's. The server
 * renders them once when it starts, from the Markdown of this folder. Pure functions of what they are given: no files, no
 * requests, no scripts.
 */
import { BLOG_PATH, GUIDES_PATH } from "./addresses";
import { escapeHtml, initials } from "./chrome";

export type PictureView = { src: string; alt: string; width: number; height: number };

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

/** A guide as the guides' list shows it: the place where the reader's agents run, and what a reader chooses it by. */
export type GuideSummaryView = { href: string; place: string; cost: string; available: string; why: string };
/** `title` is the blog's, of which this is the second list. */
export type GuidesIndexView = { title: string; description: string; guides: readonly GuideSummaryView[]; html: string };
/** `checked` is the day its steps were last checked, or null. */
export type GuideView = { title: string; checked: string | null; html: string };

/** "4 December 2026". */
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dateLabel = (date: string) => DATE.format(new Date(`${date}T00:00:00Z`));

const picture = (view: PictureView, attributes: string) =>
  `<img src="${escapeHtml(view.src)}" alt="${escapeHtml(view.alt)}" width="${view.width}" height="${view.height}"${attributes}>`;

/** A page that is one text: its title and the text under it. */
export const articleMain = (view: { title: string; html: string }) => `    <article class="article">
      <header class="article__head">
        <h1>${view.title}</h1>
      </header>
      <div class="prose">
${view.html}      </div>
    </article>`;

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

/** The head of the blog's two lists: its title, a tab for each list, and what this one holds. */
function listHead(view: { title: string; description: string; html?: string }, current: string): string {
  const link = (href: string, label: string) => `<a href="${href}"${href === current ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<header class="index__head">
        <h1>${escapeHtml(view.title)}</h1>
        <nav class="index__lists" aria-label="Blog">${link(BLOG_PATH, "Posts")}${link(GUIDES_PATH, "Guides")}</nav>
        <p class="lede">${escapeHtml(view.description)}</p>
${view.html ? `        <div class="prose">\n${view.html}        </div>\n` : ""}      </header>`;
}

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
      ${listHead(view, BLOG_PATH)}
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
        <p class="byline"><span>By ${author}</span><time datetime="${view.date}">${dateLabel(view.date)}</time><span>${view.minutes} min read</span></p>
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

/** /blog/guides: the guides, in the order somebody chose, and what else there is under them. */
export const guidesIndexMain = (view: GuidesIndexView) => `    <div class="index">
      ${listHead({ title: view.title, description: view.description }, GUIDES_PATH)}
      <ul class="posts">
${view.guides
  .map(
    (guide) => `        <li>
          <article class="post-card post-card--guide">
            <h2><a href="${escapeHtml(guide.href)}">${escapeHtml(guide.place)}</a></h2>
            <p class="byline"><span>${escapeHtml(guide.cost)}</span><span>${escapeHtml(guide.available)}</span></p>
            <p class="post-card__description">${escapeHtml(guide.why)}</p>
          </article>
        </li>`,
  )
  .join("\n")}
      </ul>
      <div class="prose index__more">
${view.html}      </div>
    </div>`;

const checkedLabel = (checked: string) => `Last checked ${dateLabel(checked)}`;

/** /blog/guides/<name>: a guide. Nobody signs it: where a post has its byline, it says when its steps were last checked. */
export const guideMain = (view: GuideView) => `    <article class="article">
      <header class="article__head">
        <p class="kicker"><a href="${GUIDES_PATH}">Guides</a></p>
        <h1>${escapeHtml(view.title)}</h1>${view.checked ? `\n        <p class="byline"><time datetime="${view.checked}">${checkedLabel(view.checked)}</time></p>` : ""}
      </header>
      <div class="prose">
${view.html}      </div>
      <footer class="article__foot">
        <a href="${GUIDES_PATH}">All guides</a>
      </footer>
    </article>`;

/** The guides' list as plain Markdown: the same guides, in the table their facts make. */
export function guidesIndexText(view: Omit<GuidesIndexView, "html"> & { text: string }): string {
  const cell = (words: string) => words.replaceAll("|", "\\|");
  const rows = view.guides.map((guide) => `| [${cell(guide.place)}](${guide.href}) | ${cell(guide.cost)} | ${cell(guide.available)} | ${cell(guide.why)} |`);
  return [`# ${view.title}`, view.description, ["| Where | Cost | Runs | Why |", "| --- | --- | --- | --- |", ...rows].join("\n"), ...(view.text ? [view.text] : [])].join("\n\n") + "\n";
}

/** A guide as plain Markdown. */
export const guideText = (view: Omit<GuideView, "html"> & { text: string }) => [`# ${view.title}`, ...(view.checked ? [checkedLabel(view.checked)] : []), view.text].join("\n\n") + "\n";

/** Any other address under /about or /blog. */
export function notFoundMain(): string {
  return `    <div class="article">
      <h1>Not found</h1>
      <p class="lede">There's no page at this address.</p>
      <p class="not-found__links"><a href="/blog">All posts</a><a href="/">Home</a></p>
    </div>`;
}
