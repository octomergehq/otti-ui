/**
 * The sections of the front page and of the pages it leads to, in their look (src/landing/styles.css): bands that alternate,
 * and one layout for everything that is shown: a heading, a paragraph, one large picture and at most one link (`shown`). A
 * page's words come from its text (pages/<name>.md), already filled; the pictures' markup comes from src/landing/pictures/.
 * Pure functions of what they are given: no files, no requests.
 */
import { filmLength } from "../landing/film";
import { linkPlace } from "./addresses";
import { escapeHtml, icon, initials, MARK } from "./chrome";
import { appFile, BUILDS, FILES, SYSTEMS, type AppFile } from "./downloads";
import type { Block, PagesContext, PictureName, Words } from "./pages";

/** A heading's second tone: what its text sets in italics is the muted clause. Its "A" stays with the word after it, so
 * that no line ends in a letter of its own. */
export const twoTone = (heading: string) => heading.replaceAll("<em>", "<span>").replaceAll("</em>", "</span>").replace(/(^|[\s>])(A|a|I) /g, "$1$2&nbsp;");

/** A paragraph that is only a link leads on to another page: it stands under the words, or under the picture. */
const isLink = (part: string) => part.startsWith('<p class="on">');
const words = (parts: readonly string[]) => parts.filter((part) => !isLink(part)).map((part) => part.replace(/^<p>/, '<p class="body">'));
const links = (parts: readonly string[]) => parts.filter(isLink).join("");

type Tone = "ground" | "band" | "ink";
/** A section of the page: on the ground, on a band, or on the ink. */
const section = (id: string, tone: Tone, content: string, classes = "") =>
  `    <section class="sec${tone === "ground" ? "" : ` sec--${tone}`}${classes}" id="${id}" aria-labelledby="${id}-title">
      <div class="wrap">
${content}
      </div>
    </section>`;

/** A page's title with its introduction beside it. */
const lead = (id: string, { heading, parts }: Words) =>
  `        <div class="lead2">
          <h1 class="h1" id="${id}-title">${twoTone(heading)}</h1>
          <div>${words(parts).join("\n          ")}</div>
        </div>`;

/** The top of a page: its title, its introduction beside it, and under them what `under` makes. */
export const top = (under: (block: Block, context: PagesContext) => string) => (block: Block, id: string, context: PagesContext) => section(id, "ground", [lead(id, block), under(block, context)].join("\n"), " sec--top");

/** What a visitor should see at a glance: a heading, one paragraph, one large picture and at most one link. A text with more
 * of them stops the server's start. */
function row({ heading, parts }: Words, picture: string, level: string, titleId = ""): string {
  const said = words(parts);
  const on = parts.filter(isLink);
  if (said.length !== 1 || on.length > 1) throw new Error(`“${heading}” has ${said.length} paragraphs and ${on.length} links: one paragraph and at most one link stand beside a picture`);
  return `        <div class="show">
          <div class="show__words">
            <${level} class="h2"${titleId ? ` id="${titleId}"` : ""}>${twoTone(heading)}</${level}>
            ${said[0]!.trim()}
          </div>
          <div class="show__picture">${picture}</div>
          ${on.length ? `<div class="show__on">${on[0]!.trim()}</div>` : ""}
        </div>`;
}

/** A section that shows one thing, with a picture of the app. */
export const shown = (tone: Tone, picture: PictureName) => (block: Block, id: string, context: PagesContext) => section(id, tone, row(block, context.pictures[picture], "h2", `${id}-title`));

/** The same with a film of agents in the reader's browser, dark in both schemes. */
export const filmed = (block: Block, id: string, context: PagesContext) => section(id, "ink", row(block, loop(context.browserFilm), "h2", `${id}-title`));

/** Several things under a page's top, each beside its picture. */
export const rows = (items: readonly Words[], names: readonly PictureName[], { pictures }: PagesContext) => {
  if (items.length !== names.length) throw new Error(`there are ${names.length} pictures (${names.join(", ")}) and the text has ${items.length} items (###) for them`);
  return `        <div class="shows">\n${items.map((item, index) => row(item, pictures[names[index]!], "h2")).join("\n")}\n        </div>`;
};

/** A silent film that plays by itself while it is on screen (page.ts), with a button to pause it. Its first frame stands
 * there until then, and for good where a visitor wants less motion or fewer data. */
const loop = ({ file, poster, says }: PagesContext["browserFilm"]) =>
  `<div class="loop" data-loop="${escapeHtml(file)}"><img class="loop__poster" src="${escapeHtml(poster)}" alt="${escapeHtml(says)}" width="1440" height="810" loading="lazy" decoding="async"><button class="loop__toggle" type="button" aria-label="Pause the film" hidden>${icon("i-pause")}${icon("i-play")}</button></div>`;

/** A heading with its words beside it, and nothing to show: paragraphs, a list, a table. */
export const worded = (tone: Tone) => (block: Block, id: string) =>
  section(
    id,
    tone,
    `        <div class="beside beside--words">
          <h2 class="h2" id="${id}-title">${twoTone(block.heading)}</h2>
          <div class="worded">
            ${[...words(block.parts), links(block.parts)].filter(Boolean).join("\n            ")}
          </div>
        </div>`,
  );

/** The film's cover, as large as the headline beside it, and on a phone a card under the way in. In the page both come after
 * the way in, which the keyboard reaches first. Without the page's module both open the film's file. */
function filmLinks({ film }: PagesContext): { cover: string; card: string } {
  const { cover, card } = film.cover;
  const link = (name: string, place: "picture" | "button", picture: string) =>
    `<a class="${name}" href="${escapeHtml(film.file)}" data-film-open="${place}" aria-haspopup="dialog" aria-label="Watch the film with sound, ${filmLength()}"><picture>${picture}</picture><span class="film-play" aria-hidden="true">${icon("i-play")}</span></a>`;
  const source = (file: { avif: string; webp: string }, media: string) =>
    `<source type="image/avif" media="${media}" srcset="${file.avif}"><source type="image/webp" media="${media}" srcset="${file.webp}">`;
  return {
    cover: link("film-cover", "picture", `<source type="image/avif" srcset="${cover.avif}"><img class="film-cover__img" src="${cover.webp}" alt="" width="680" height="382" loading="lazy" decoding="async">`),
    card: link("film-card", "button", `${source(card, "(max-resolution: 1.49dppx)")}<source type="image/avif" srcset="${cover.avif}"><img class="film-card__img" src="${cover.webp}" alt="" width="680" height="382" loading="lazy" decoding="async">`),
  };
}

/** The setup prompt as the app's composer: the prompt is the message, the bar says what it is for and where to paste it, and
 * Copy sits where Send does. A click anywhere on it copies (page.ts); without script the prompt can be selected and copied
 * by hand. */
export function setupPrompt({ setupPrompt: { text, address } }: PagesContext): string {
  const before = text.slice(0, text.length - address.length);
  const agent = (mark: string, name: string, classes = "b") => `<span class="agent-cta__name">${icon(mark, classes)}${name}</span>`;
  return `<div class="agent-cta" role="group" aria-label="Set up with your coding agent" data-prompt>
              <p class="agent-cta__field"><span data-prompt-text>${escapeHtml(before)}<span class="agent-cta__url">${escapeHtml(address)}<span class="agent-cta__caret" aria-hidden="true"></span></span></span></p>
              <div class="agent-cta__bar">
                <p class="agent-cta__hint"><span class="agent-cta__fail">Couldn't copy it. The prompt is selected, so press Ctrl+C or ⌘C.</span><span class="agent-cta__paste"><b class="agent-cta__ok">Copied.</b> <span class="agent-cta__then">Now paste it into</span><span class="agent-cta__into">For a server or a terminal, paste it into</span> ${agent("b-claude", "Claude Code", "b b--claude")} or ${agent("b-openai", "Codex")}</span></p>
                <button type="button" class="agent-cta__copy" data-copy="${escapeHtml(text)}" aria-label="Copy the setup prompt" title="Copy">${icon("i-copy", "i i-copy")}${icon("i-check", "i i-check")}</button>
              </div>
            </div>`;
}

/** A command as it wraps: at its spaces, and inside a word only where the word is longer than a phone's line. */
const wrapped = (line: string) =>
  line
    .split(" ")
    .map((word) => (word.length > 32 ? escapeHtml(word) : `<span class="nobr">${escapeHtml(word)}</span>`))
    .join(" ");

/** Commands to run in a terminal, with their Copy button. Those `forWindows` stand right before the ones for everybody else,
 * and styles.css shows the visitor's. */
function command(title: string, lines: readonly string[], forWindows = false): string {
  return `<div class="cmd${forWindows ? " cmd--windows" : ""}" role="group" aria-label="${escapeHtml(title)}" data-command>
          <div class="cmd__head"><span>${escapeHtml(title)}</span><button type="button" class="copybtn" data-copy="${escapeHtml(lines.join("\n"))}">${icon("i-copy", "i i-copy")}${icon("i-check", "i i-check")}<span class="copybtn__copy">Copy</span><span class="copybtn__copied">Copied</span></button></div>
          <pre class="cmd__body"><code>${lines.map((line) => `<span class="t-cmd"><span class="t-p">${forWindows ? "&gt;" : "$"}</span> ${wrapped(line)}</span>`).join("\n")}</code></pre>
        </div>`;
}

/** The front page's first screen: the headline, the way in, the film, and one chat on three devices. */
export function hero({ heading, parts: intro }: Block, _id: string, context: PagesContext): string {
  const film = filmLinks(context);
  const [lede, start] = intro;
  if (!lede || !start || intro.length !== 2) throw new Error(`the introduction has ${intro.length} parts, not the two its layout sets: a paragraph and {get started}`);
  return `    <section class="hero" aria-labelledby="hero-title">
      <div class="wrap hero__wrap">
        <h1 class="hero__title" id="hero-title">${twoTone(heading)}</h1>
        <div class="hero__row">
          ${lede.replace(/^<p>/, '<p class="hero__lede">')}
          <div class="hero__cta">
            ${start}
            ${film.card}
          </div>
        </div>
        ${film.cover}
        ${context.pictures.stage}
      </div>
    </section>`;
}

/** Who makes it: his words and his name, beside one month in figures. */
export function note(block: Block, id: string, { maker }: PagesContext): string {
  if (block.parts.length !== 5) throw new Error(`“${block.heading}” has ${block.parts.length} parts, not the five its layout sets: his words, his name, a link, the figures' month and the figures`);
  const [said, name, why, month, figures] = block.parts as [string, string, string, string, string];
  const { portrait } = maker;
  const photo = portrait
    ? `<img class="note__av note__av--photo" src="${escapeHtml(portrait.src)}" alt="${escapeHtml(portrait.alt)}" width="${portrait.width}" height="${portrait.height}" loading="lazy" decoding="async">`
    : `<span class="note__av" aria-hidden="true">${escapeHtml(initials(maker.name))}</span>`;
  const stats = [...figures.matchAll(/<li><strong>([^<]*)<\/strong>\s*([^<]*)<\/li>/g)].map(([, figure, what]) => `<div><dt>${what!.trim()}</dt><dd>${figure}</dd></div>`);
  if (!stats.length) throw new Error(`“${block.heading}” has no figures: a list whose lines start with the figure in bold`);
  const plain = (part: string, name: string) => part.replace(/^<p>/, `<p class="${name}">`);
  return `    <section class="sec sec--band sec--note" id="${id}" aria-labelledby="${id}-title">
      <div class="wrap">
        <h2 class="sr-only" id="${id}-title">${block.heading}</h2>
        <div class="note">
          <div class="note__main">
            <blockquote class="note__text">${said}</blockquote>
            <div class="note__by">
              ${photo}
              ${plain(name, "note__who")}
              ${why}
            </div>
          </div>
          <div class="note__proof">
            ${plain(month, "note__when")}
            <dl class="note__stats">${stats.join("")}</dl>
          </div>
        </div>
      </div>
    </section>`;
}

/** Get started, with the accounts one signs in with. */
export const getStarted = (page: string, place: string) => `<a class="cta" href="/signin" data-from="${linkPlace(page, place)}"><span class="cta__marks" aria-hidden="true">${["b-google", "b-apple", "b-github"].map((mark) => icon(mark, "b")).join("")}</span><span class="cta__text"><span class="cta__label">Get started</span><span class="sr-only">: </span><span class="cta__sub">Sign in with Google, Apple or GitHub</span></span>${icon("i-arrow-right", "i cta__arrow")}</a>`;

/** The app's download for the visitor's computer, by the system the server read from the request (`data-os`) and the chip the
 * browser may tell (`data-chip`, page.ts). Every variant is in the page, and styles.css shows the one that fits; none where a
 * finger is the pointer. `second` is the button beside Get started, else it is the page's first. */
function appDownload(page: string, place: string, second: boolean): string {
  const from = ` data-from="${linkPlace(page, place)}"`;
  const button = (href: string, mark: string, label: string, detail: string) =>
    `<a class="cta${second ? " cta--second" : ""}" href="${escapeHtml(href)}"${from}><span class="cta__marks cta__marks--one" aria-hidden="true">${mark}</span><span class="cta__text"><span class="cta__label">${escapeHtml(label)}</span><span class="sr-only">: </span><span class="cta__sub">${escapeHtml(detail)}</span></span>${icon("i-download", "i cta__arrow")}</a>`;
  const more = (links: readonly { href: string; label: string }[]) => `<span class="start__more">${links.map(({ href, label }) => `<a href="${escapeHtml(href)}"${from}>${escapeHtml(label)}</a>`).join("")}</span>`;
  const all = second ? [{ href: "/download", label: "All downloads" }] : [];
  const way = (computer: string, content: string) => `<div class="start start--${computer}">${content}</div>`;
  return [
    // The download page has every file under its button already.
    second ? way("any", button("/download", MARK, "Download Octomerge", "For Mac, Windows and Linux")) : "",
    ...BUILDS.map(({ system, chip, label, detail, file, other }) => way(chip ? `${system}-${chip}` : system, `${button(appFile(file), icon(FILES[system].icon, FILES[system].icon.startsWith("b-") ? "b" : "i"), label, detail)}${other ? more([other, ...all]) : ""}`)),
  ].filter(Boolean).join("\n              ");
}

/** The way in: Get started, and beside it the app's download for a visitor at a computer. */
export const wayIn = (page: string, place: string) => `<div class="ways">
              ${getStarted(page, place)}
              ${appDownload(page, place, true)}
            </div>`;

/** The download page's own first button: the app's download, and Get started on a phone or a tablet, where Octomerge runs in
 * the browser. */
export const downloadFirst = (page: string, place: string) =>
  `${appDownload(page, place, false)}\n            <div class="start start--touch">${getStarted(page, place)}<span class="start__more">On a phone or a tablet, Octomerge runs in the browser. The files below are for your computer.</span></div>`;

/** The line of a step that fits the file: its list has one for each system or kind of file (`**Mac and Linux:** …`). A line
 * for the system's kind (`**Windows .zip:** …`) goes before one for the kind, and that before one for the system. A step
 * without a list is the same for all. */
function stepFor(file: AppFile, { heading, parts }: Words): string {
  const lines = parts.flatMap((part) => [...part.matchAll(/<li><strong>([^<]*):<\/strong>\s*([\s\S]*?)<\/li>/g)].map(([, about, said]) => ({ about: about!.split(/, | and /), said: said!.trim() })));
  if (!lines.length) return words(parts).join("");
  const names = [`${file.system} ${file.kind}`, file.kind, file.system].map((name) => name.toLowerCase());
  const [line] = names.flatMap((name) => lines.filter(({ about }) => about.some((one) => one.toLowerCase() === name)));
  if (!line) throw new Error(`“${heading}” has no line for ${file.name}: a list whose lines start with the systems or the kinds of files in bold`);
  return `<p class="body">${line.said}</p>`;
}

/** What stands in the download page's top once a visitor has chosen a file (page.ts leads there, and starts it): where the
 * file is, the steps to a first chat, and the way to the other files. */
export function started(block: Block, id: string, { chosen }: PagesContext): string {
  if (!chosen) return "";
  const from = ` data-from="${linkPlace("download", id)}"`;
  const [said] = block.parts;
  if (!said?.includes('<a href="/download">') || block.parts.length !== 1) throw new Error(`“${block.heading}” needs one paragraph with a link to /download, which leads to the file again`);
  const other = BUILDS.find((build) => build.file === chosen.name)?.other;
  return section(
    id,
    "ground",
    `        <h1 class="h1" id="${id}-title">${twoTone(block.heading)}</h1>
        ${words([said.replace('<a href="/download">', `<a href="${appFile(chosen.name)}"${from} data-again>`)]).join("").trim()}
        <p class="next__other">${other ? `<a href="${escapeHtml(other.href)}"${from}>${escapeHtml(other.label)}</a>` : ""}<a href="/download">All downloads</a></p>
        <ol class="facts next">
          ${block.items.map((item, index) => `<li class="fact"><h2 class="h3"><span class="next__no">${index + 1}</span> ${twoTone(item.heading)}</h2>${stepFor(chosen, item).replaceAll('class="body"', 'class="body body--sm"')}</li>`).join("\n          ")}
        </ol>`,
    " sec--top sec--next",
  );
}

/** The download page's top: its title, the way in, and every file by system, each with what to know about it. */
export function downloads(block: Block, id: string, { chosen }: PagesContext): string {
  if (chosen) return "";
  const { heading, items } = block;
  if (items.length !== SYSTEMS.length) throw new Error(`there are ${SYSTEMS.length} systems (${SYSTEMS.join(", ")}) and the text has ${items.length} items (###)`);
  const [said, start] = block.parts;
  if (!said || !start || block.parts.length !== 2) throw new Error(`the introduction has ${block.parts.length} parts, not the two its layout sets: a paragraph and {download}`);
  const card = (system: (typeof SYSTEMS)[number], item: Words) => `<article class="dl dl--${system}" id="${system}">
            <h2 class="dl__name">${icon(FILES[system].icon, FILES[system].icon.startsWith("b-") ? "b" : "i")}${twoTone(item.heading)}</h2>
            <dl class="dl__files">${FILES[system].rows.map(({ chip, files }) => `<div><dt>${chip}</dt><dd>${files.map(({ name, kind }) => `<a href="${appFile(name)}" data-from="${linkPlace("download", "files")}" aria-label="${escapeHtml(`${item.heading}, ${chip}: ${kind}`)}">${kind}</a>`).join("")}</dd></div>`).join("")}</dl>
            ${words(item.parts).join("\n            ").replaceAll('class="body"', 'class="body body--sm"')}
          </article>`;
  return section(
    id,
    "ground",
    `        <div class="lead2">
          <h1 class="h1" id="${id}-title">${twoTone(heading)}</h1>
          <div>${words([said]).join("")}</div>
        </div>
        <div class="dl__start">${start}</div>
        <div class="dls">
          ${items.map((item, index) => card(SYSTEMS[index]!, item)).join("\n          ")}
        </div>`,
    " sec--top sec--download",
  );
}

/** How a server is connected: the words, and beside them the setup prompt and the commands. */
export const server = (tone: Tone) => (block: Block, id: string, { commands }: PagesContext) => {
  const prompt = block.parts.find((part) => part.startsWith("<div"));
  if (!prompt) throw new Error(`“${block.heading}” has no {setup prompt}`);
  return section(
    id,
    tone,
    `        <div class="beside">
          <div class="beside__words">
            <h2 class="h2" id="${id}-title">${twoTone(block.heading)}</h2>
            ${words(block.parts.filter((part) => part !== prompt)).join("\n            ")}
            ${links(block.parts)}
          </div>
          <div class="dl__server">
            ${prompt}
            ${command("In the server's terminal", commands.worker)}
          </div>
        </div>`,
  );
};

/** The last section: Otti, whose live self takes the poster's place (page.ts), the way in, and a small link to the community
 * where there is one. */
export function close(block: Block, id: string, { otti, community }: PagesContext): string {
  const [said, start, join] = block.parts;
  if (!said || !start || !join || block.parts.length !== 3) throw new Error(`“${block.heading}” has ${block.parts.length} parts, not the three its layout sets: a paragraph, {get started} and the link to the community`);
  return `    <section class="close" id="${id}" aria-labelledby="${id}-title">
      <div class="wrap close__inner">
        <div class="close__otti" aria-hidden="true" data-otti3d data-otti3d-module="${escapeHtml(otti.module)}" data-otti3d-worker="${escapeHtml(otti.worker)}"><img class="close__otti-poster" src="${escapeHtml(otti.poster)}" alt="" width="176" height="176" loading="lazy" decoding="async"></div>
        <h2 class="close__title" id="${id}-title">${twoTone(block.heading)}</h2>
        ${said.replace(/^<p>/, '<p class="close__body">')}
        <div class="close__cta">${start}</div>
        ${community ? `<div class="close__join">${icon("b-discord", "b")}${join.trim()}</div>` : ""}
      </div>
    </section>`;
}

/** What stands under How it works' first picture: how a computer is connected, beside the way in and the commands for a server. */
export function connectComputer([item]: readonly Words[], { commands }: PagesContext): string {
  if (!item) throw new Error("the introduction has no item (###) that says how a computer is connected");
  const start = item.parts.find((part) => part.startsWith("<div"));
  if (!start) throw new Error(`“${item.heading}” has no {get started}`);
  return `        <div class="connect">
          <div>
            <h2 class="h3 h3--lead">${twoTone(item.heading)}</h2>
            ${words(item.parts.filter((part) => part !== start)).join("\n            ")}
            ${links(item.parts)}
          </div>
          <div class="connect__ways">
            ${start}
            ${command("In a server's terminal", commands.worker)}
          </div>
        </div>`;
}

/** Facts beside each other, each with its icon. */
export function facts(items: readonly Words[], icons: readonly string[]): string {
  if (items.length !== icons.length) throw new Error(`there are ${icons.length} places for facts and the text has ${items.length} items (###)`);
  return `        <ul class="facts">
          ${items.map((item, index) => `<li class="fact"><h2 class="h3">${icon(icons[index]!)}${twoTone(item.heading)}</h2>${words(item.parts).join("").replaceAll('class="body"', 'class="body body--sm"')}</li>`).join("\n          ")}
        </ul>`;
}

/** The top of Your agents: its title beside its words, the way to connect them and the command that starts Octomerge Connect;
 * under them the agents as Settings shows them, and what a reader asks first. */
export function agents(block: Block, id: string, { commands, pictures }: PagesContext): string {
  const button = links(block.parts).replace('<p class="on"><a ', '<a class="btn agents__start" ').replace("</p>", "");
  if (!button) throw new Error("the introduction has no link of its own to Connect your agents");
  // PowerShell refuses npm's script for `npx` until somebody allows scripts there, and runs `npx.cmd`.
  const onWindows = commands.connect.replace(/^npx(?=\s)/, "npx.cmd");
  return section(
    id,
    "ground",
    `        <div class="lead2 lead2--high">
          <h1 class="h1" id="${id}-title">${twoTone(block.heading)}</h1>
          <div>
            ${words(block.parts).join("").trim()}
            <div class="agents__cta">
              ${button}
              ${command("Or run it now", [onWindows], true)}
              ${command("Or run it now", [commands.connect])}
            </div>
          </div>
        </div>
        <div class="wide">${pictures["your-agents"]}</div>
${facts(block.items, ["i-shield-check", "i-moon", "i-file-text"])}`,
    " sec--top",
  );
}

/** The front page's plans: their heading, the cards, and the way to all of them. */
export const plans = (block: Block, id: string) =>
  section(id, "ground", `        <h2 class="h2" id="${id}-title">${twoTone(block.heading)}</h2>\n        ${block.parts.filter((part) => !isLink(part)).join("\n        ")}\n        <div class="plans__on">${links(block.parts)}</div>`);

/** The pricing page's top: its title, every plan's card, and what a buyer needs to know before choosing. */
export const pricing = (block: Block, id: string) =>
  section(
    id,
    "ground",
    `        <h1 class="h1" id="${id}-title">${twoTone(block.heading)}</h1>\n        ${block.parts.map((part) => part.replace(/^<p>/, '<p class="plans__fine">')).join("\n        ")}`,
    " sec--top",
  );

/** The FAQ: every question in the text's order, however many there are. The answers open without script. */
export const questions = (block: Block, id: string, context: PagesContext) =>
  section(
    id,
    "ground",
    `        <div class="faq">
          <h1 class="h1" id="${id}-title">${twoTone(block.heading)}</h1>
          <div class="questions">
            ${context.questions
              .map(({ id: answerId, question, answer }) => `<details class="question" name="questions"><summary>${question}${icon("i-plus")}</summary><div class="question__answer" id="${escapeHtml(answerId)}">${answer.replaceAll("<p>", '<p class="body">')}</div></details>`)
              .join("\n            ")}
          </div>
        </div>`,
    " sec--top",
  );
