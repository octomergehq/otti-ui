/**
 * The public site's pages: the front page and the ones it leads to. Each page's words are Markdown (pages/<name>.md);
 * this module puts them into its sections (look.ts), beside the pictures that show what they say. A text is its title with
 * its words, and one block for each `##`, in the order this module expects them (`PAGES`): a text with more or fewer
 * blocks than its page has places stops the server's start, so words and pictures can't drift apart unnoticed. What a text
 * sets in italics in a heading is the heading's second, muted tone.
 *
 * In a text, a line of its own in braces is a place this module fills: `{get started}`, `{setup prompt}`, `{plans}`, `{limits}`. Pure
 * functions of what they are given: no files, no requests.
 */
import { FILM } from "../landing/film";
import type { drawPictures } from "../landing/pictures";
import type { PlanCards } from "../landing/pricing";
import { linkPlace, type SitePageName } from "./addresses";
import { escapeHtml, icon } from "./chrome";
import type { AppFile } from "./downloads";
import * as look from "./look";
import type { PictureView } from "./templates";

/** A heading and the words under it, as HTML: each Markdown block (a paragraph, a list) by itself. */
export type Words = { heading: string; parts: readonly string[] };
/** A `##` with its words, and under them its `###`: things beside their pictures, facts beside each other. */
export type Block = Words & { items: readonly Words[] };
/** A page's text: its title is a block too, with the page's introduction. */
export type PageText = Block & { blocks: readonly Block[] };

export type Question = { id: string; question: string; answer: string };

/** The pictures of the app (src/landing/pictures/). */
export type PictureName = keyof ReturnType<typeof drawPictures>;

export type PagesContext = {
  /** The product's name. */
  product: string;
  /** The prompt that has a coding agent set the reader's workspace up, with this environment's address in it. */
  setupPrompt: { text: string; address: string };
  /** Who makes it, as the about page has him. */
  maker: { name: string; portrait: PictureView | null };
  /** The address of a published chat anyone can open, which the front page and For teams link, or null. */
  chat: string | null;
  /** The desktop app's file a visitor has just chosen, for the download page, which then says what comes next; else null. */
  chosen: AppFile | null;
  questions: readonly Question[];
  /** The film's file, for a browser without the page's module, and its cover in two sizes, each as AVIF and WebP. */
  film: { file: string; cover: Record<"cover" | "card", { avif: string; webp: string }> };
  /** The film of agents in the reader's browser: its file, its first frame and what it shows. */
  browserFilm: { file: string; poster: string; says: string };
  /** Whether plans are sold here: without billing the texts and pages say nothing of them. */
  billing: boolean;
  /** The community's address, or null for none. */
  community: string | null;
  /** The commands that connect a computer, and the one that starts Octomerge Connect against this environment. */
  commands: { worker: readonly string[]; connect: string };
  /** The poster of the close's Otti, and the two modules of the live one: the page's half and the worker that draws it. */
  otti: { poster: string; module: string; worker: string };
  plans: PlanCards;
  /** Each picture's markup. */
  pictures: Readonly<Record<PictureName, string>>;
};

/** Links whose place has a name of its own in the attribution: Connect your agents keeps the one it had on the front page,
 * so that its counts go on. */
const NAMED_LINKS: Readonly<Record<string, string>> = { "/signin?returnTo=%2Fsettings%2Fagents": "landing-agents" };

/** A paragraph that is only a link leads on to another page: it gets an arrow, and room for a finger. */
const ONLY_A_LINK = /^<p>(<a [^>]*>)([^<]*)<\/a><\/p>\s*$/;
const leadsOn = (part: string) => part.replace(ONLY_A_LINK, (_part, link: string, words: string) => `<p class="on">${link}${words}${icon("i-arrow-right")}</a></p>`);

/** A page being laid out: its name, and what fills the places its text names. */
type Page = { name: SitePageName; places: Readonly<Record<string, string | ((spot: string) => string)>> };

/** The place a part names, if it is one: a line of its own in braces. */
const placeOf = (part: string | undefined) => /^<p>\{([a-z ]+)\}<\/p>\s*$/.exec(part ?? "")?.[1];

/** The parts with their places filled and their lone links leading on; sign-in links say where they sit. A place with
 * nothing in it is no part. A lone link right after `{published chat}` stands in for it while there is none. */
function filled(page: Page, parts: readonly string[], spot: string): string[] {
  return parts.flatMap((part, index) => {
    if (placeOf(parts[index - 1]) === "published chat" && page.places["published chat"] && ONLY_A_LINK.test(part)) return [];
    const named = placeOf(part);
    if (named !== undefined) {
      const content = page.places[named];
      if (content === undefined) throw new Error(`{${named}} is no place src/site/pages.ts fills on this page`);
      const drawn = typeof content === "string" ? content : content(spot);
      return drawn ? [drawn] : [];
    }
    return leadsOn(part).replace(/<a href="(\/(?:signin|contact)(?:\?[^"]*)?)"/g, (_link, href: string) => `<a href="${href}" data-from="${NAMED_LINKS[href] ?? linkPlace(page.name, spot)}"`);
  });
}

/** Lays a block out: its words, filled, and its id on the page. */
type Layout = (block: Block, id: string, context: PagesContext) => string;

/** Each page: how its title and introduction stand, and its blocks in their order, each with its id on the page. The front
 * page's ids are none of the addresses its earlier sections had, but for the browser's (addresses.ts): those lead on to the
 * page that has their subject. */
const PAGES: { [name in Exclude<SitePageName, "security">]: { top: Layout; blocks: (context: PagesContext) => readonly (readonly [string, Layout])[] } } = {
  home: {
    top: look.hero,
    blocks: () => [
      // Five problems, all shown the same way.
      ["chat", look.shown("band", "read-chat")],
      ["prompt", look.shown("ground", "prompt-chat")],
      ["computers", look.shown("band", "computers")],
      ["browser", look.filmed],
      ["own-agents", look.shown("ground", "agents-menu")],
      ["maker", look.note],
      ["plans", look.plans],
      ["start", look.close],
    ],
  },
  "for-teams": {
    top: look.top((block, context) => look.rows(block.items, ["read-in-project", "give-access", "mention-chat"], context)),
    blocks: (context) => [
      ["pull-requests", look.shown("band", "issue")],
      ["server", look.shown("ground", "shared-server")],
      ...(context.billing ? ([["cost", look.worded("band")]] as const) : []),
    ],
  },
  "how-it-works": {
    top: look.top((block, context) => `        <div class="wide">${context.pictures.setup}</div>\n${look.connectComputer(block.items, context)}`),
    blocks: () => [
      ["files", look.shown("band", "files")],
      ["sub-agents", look.shown("ground", "branches")],
      ["models", look.shown("band", "models")],
      ["record", look.shown("ground", "usage")],
    ],
  },
  "your-agents": {
    top: look.agents,
    blocks: () => [["limit", look.shown("band", "limit")]],
  },
  pricing: {
    top: look.pricing,
    blocks: (context) => [
      ...(context.billing ? ([["limits", look.worded("band")]] as const) : []),
      ["bring", look.worded("ground")],
      ...(context.billing ? ([["team", look.worded("band")]] as const) : []),
    ],
  },
  faq: { top: look.questions, blocks: () => [] },
  download: {
    top: look.downloads,
    blocks: () => [
      // In the top's place once a file is chosen, and nowhere before.
      ["started", look.started],
      ["needs", look.worded("band")],
      ["server", look.server("ground")],
    ],
  },
};

/** The page's main part: its text, laid out. */
export function pageMain(name: Exclude<SitePageName, "security">, text: PageText, context: PagesContext): string {
  const { top, blocks } = PAGES[name];
  const places = blocks(context);
  // The FAQ's blocks are its questions, however many there are.
  const written = name === "faq" ? [] : text.blocks;
  if (written.length !== places.length)
    throw new Error(`the text has ${written.length} blocks (##) and its page has ${places.length} places for them, in this order: ${places.map(([id]) => id).join(", ")}. Change src/site/pages.ts with it`);
  const page: Page = {
    name,
    places: {
      "setup prompt": look.setupPrompt(context),
      "published chat": context.chat ? leadsOn(`<p><a href="${escapeHtml(context.chat)}">Open a real chat</a></p>`) : "",
      // The front page's last section has been `close` in the links' names since before its id.
      "get started": (spot) => look.wayIn(name, spot === "start" ? "close" : spot),
      download: (spot) => look.downloadFirst(name, spot),
      plans: name === "home" ? context.plans.front : context.plans.all,
      limits: context.plans.limits,
    },
  };
  const fill = (block: Block, spot: string): Block => ({
    heading: block.heading,
    parts: filled(page, block.parts, spot),
    items: block.items.map((item) => ({ heading: item.heading, parts: filled(page, item.parts, spot) })),
  });
  return [top(fill(text, name === "home" ? "hero" : "head"), "page", context), ...written.map((block, index) => places[index]![1](fill(block, places[index]![0]), places[index]![0], context))]
    .filter(Boolean)
    .join("\n\n");
}

/** The film's player: a dialog over the page, empty until the film is opened; page.ts puts the video into it (16:9, or
 * 9:16 on a phone held upright) with its captions on, and takes it out when the dialog closes. Under it, what the film
 * says (`transcript`, a sentence each). */
export const filmPlayer = ({ posters, transcript }: { posters: { landscape: string; portrait: string }; transcript: readonly string[] }) => `<dialog class="film" id="film" aria-labelledby="film-title" data-film-player data-poster-landscape="${escapeHtml(posters.landscape)}" data-poster-portrait="${escapeHtml(posters.portrait)}">
    <div class="film__frame">
      <div class="film__head">
        <h2 class="film__title" id="film-title">${escapeHtml(FILM.title)}</h2>
        <button class="film__close" type="button" aria-label="Close the film" title="Close the film" data-film-close>${icon("i-x")}</button>
      </div>
      <div class="film__screen" data-film-screen></div>
      <details class="film__transcript">
        <summary>Transcript</summary>
        <div class="film__lines">${transcript.map((sentence) => `<p>${escapeHtml(sentence)}</p>`).join("")}</div>
      </details>
    </div>
  </dialog>`;
