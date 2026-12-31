/**
 * The app as the pages' pictures show it: its sidebar, a chat's header, the transcript, the plan, the message box and its
 * menus, at the app's own type size and in its own colours (styles.css, "the app in the pictures"), with the words and marks
 * the app has. The pictures (./index.ts) put them together. Each part returns its markup; a picture is one image to a screen
 * reader, so nothing in it can be pressed or read by itself.
 *
 * The sizes are the app's: a row of the list is 28 px, a chat's header 48 px, its text 14 px on 24 px lines. When the app
 * changes what a part shows, change it here, and every picture follows. In a narrow box the parts take the look the app has
 * on a phone, by themselves.
 */
import { escapeHtml, icon } from "../../site/chrome";

const i = (name: string, classes = "") => icon(`i-${name}`, classes ? `i ${classes}` : "i");
const DOT = '<i class="app-dot">·</i>';
/** The turning mark of something at work. */
const spinner = i("loader-circle", "app-spin");

/** The makers whose marks the app shows beside their models. */
export type Maker = "claude" | "openai" | "gemini";
const maker = (name: Maker) => icon(`b-${name}`, name === "claude" ? "b b--claude" : "b");

/** The mark of an effort: four bars, `level` of them filled. */
const effort = (level: number) =>
  `<svg class="app-effort" viewBox="0 0 11 9" aria-hidden="true">${[3, 5, 7, 9].map((height, bar) => `<rect x="${bar * 3}" y="${9 - height}" width="2" height="${height}" rx=".5"${bar < level ? "" : ' opacity=".25"'}/>`).join("")}</svg>`;

/** A model as a chat runs on it. */
export type Model = { maker: Maker; name: string; effort: string; level: number };
export const OPUS: Model = { maker: "claude", name: "Claude Opus 5.6", effort: "High", level: 3 };

/** Lines added and removed. */
const changes = (added: number, removed: number) => `<b class="app-add">+${added}</b> <b class="app-del">−${removed}</b>`;

/* ---- The sidebar */

/** A chat in the list: its state, its name, and when it was last at work. `of` is the initial of the teammate it belongs to,
 * and `worksFor`, in a team's own chat, the initial of the member it works for, where that isn't the reader. `review`: an
 * open pull request of its branch, `subs` how many sub-agents work for it, `under` the sub-agents its row shows, `open` the
 * chat on the screen. */
export type Row = { state: "running" | "asking" | "done" | "new"; name: string; age: string; of?: string; worksFor?: string; review?: boolean; subs?: number; under?: readonly Pick<Row, "state" | "name">[]; open?: boolean };

const STATES = { running: spinner, asking: i("message-circle-question", "app-ask"), done: i("circle-check", "app-ok"), new: "" } as const;
export const state = (name: Row["state"]) => STATES[name];

/** What a phone has at a row's end: its menu, after the way to start a chat there on what can hold one. */
const more = (add = false) => `<span class="app-menus">${add ? i("plus") : ""}${i("ellipsis")}</span>`;

const row = ({ state, name, age, of, worksFor, review, subs, under, open }: Row, touch = false): string =>
  `<p class="app-row${open ? " is-open" : ""}${of ? " is-theirs" : ""}${state === "asking" ? " is-unseen" : ""}">${under ? i("chevron-down", "app-more") : subs ? i("chevron-right", "app-more") : ""}<span class="app-state" data-state>${STATES[state]}</span><span class="app-name">${escapeHtml(name)}</span>${subs ? `<span class="app-subs">${spinner}${subs}</span>` : ""}<span class="app-end">${(of ?? worksFor) ? `<b class="app-face">${of ?? worksFor}</b>` : ""}${review ? i("git-pull-request", "app-ok") : ""}<span class="app-age">${age}</span></span>${touch ? more() : ""}</p>${(under ?? []).map((sub) => `<p class="app-row app-row--sub"><span class="app-state">${STATES[sub.state]}</span><span class="app-name">${escapeHtml(sub.name)}</span></p>`).join("")}`;

const LIGHTS = "<span><i></i><i></i><i></i></span>";

/** The list hidden: what stands over and under it, as icons. */
export const rail = ({ mac = false, small = false } = {}) =>
  `<div class="app-rail${mac ? " app-rail--mac" : ""}${small ? " app-rail--small" : ""}">${mac ? `<p class="app-lights">${LIGHTS}</p>` : ""}${["panel-left-open", "square-pen", "search", "inbox"].map((name) => i(name)).join("")}<i></i>${["chart-column", "users", "settings", "ellipsis"].map((name) => i(name)).join("")}</div>`;

/** A branch over its chats, in the list grouped by branches. One that is the reader's `own` can hold a new chat and shows its
 * open pull request (`review`). A phone's list ends before a `later` one. */
export type Branch = { name: string; own?: boolean; review?: boolean; later?: boolean; rows: readonly Row[] };
const branch = ({ name, own, review, later, rows }: Branch, touch: boolean) => {
  const last = name.lastIndexOf("/") + 1;
  const all = `<p class="app-row app-row--branch"><span class="app-state">${i("git-branch")}</span><code class="app-name">${last ? `<i>${escapeHtml(name.slice(0, last))}</i>` : ""}${escapeHtml(name.slice(last))}</code>${review ? `<span class="app-end">${i("git-pull-request", "app-ok")}</span>` : ""}${touch && own ? more(true) : ""}</p>${rows.map((chat) => row(chat, touch)).join("")}`;
  return later ? `<div class="app-later">${all}</div>` : all;
};

/** What stands under the list, and on a phone along the screen's foot. */
export const foot = (open = "") => `<p class="app-foot">${[["chart-column", "Usage"], ["users", "Teams"], ["settings", "Settings"], ["ellipsis", "More"]].map(([mark, name]) => `<span${name === open ? ' class="is-open"' : ""}>${i(mark!)}${name}</span>`).join("")}</p>`;

/** The field over the list, which finds chats and projects by their names. */
const FIND = `${i("search")}Find a chat or project`;

/** The list of chats with what stands over and under it, and the icons that take its place where the window has no room for
 * it. `branches`: the list grouped by them. `mac`: in the desktop app on a Mac, the window's buttons stand over it. `touch`:
 * it also has what a phone shows around the list, where it is a screen of its own (`app` with `list`). */
export const sidebar = ({ rows = [], branches = [], needsYou = 1, mac = false, touch = false }: { rows?: readonly Row[]; branches?: readonly Branch[]; needsYou?: number; mac?: boolean; touch?: boolean }) => `<div class="app-side">
  ${touch ? `<p class="app-screen">Chats${i("search")}${i("git-branch")}${i("list-tree")}</p><p class="app-find app-find--phone">${FIND}</p><p class="app-narrow"><span>Needs you<b>${needsYou}</b></span><span>View${i("chevron-down")}</span>${i("plus")}</p>` : ""}
  ${mac ? `<p class="app-lights">${LIGHTS}${i("panel-left-close")}</p>` : ""}
  <div class="app-nav${mac ? " app-nav--mac" : ""}">
    <p>${i("square-pen")}New chat${mac ? "" : i("panel-left-close")}</p>
    <p>${i("search")}Search<kbd>⌘K</kbd></p>
    <p>${i("inbox")}Needs you<b>${needsYou}</b></p>
  </div>
  <p class="app-chats"><span class="app-find">${FIND}</span><span>View${i("chevron-down")}</span>${i("plus")}</p>
  <p class="app-project"><b>ST</b>storefront<span class="app-team">${i("users")}Acme</span>${touch ? more(true) : ""}</p>
  ${rows.map((chat) => row(chat, touch)).join("")}${branches.map((one) => branch(one, touch)).join("")}
  ${touch ? `<p class="app-new">${i("plus")}New chat</p>` : ""}
  ${foot()}
  ${touch ? `<p class="app-foot app-tabs"><span class="is-open">${i("messages-square")}<b>${needsYou}</b>Chats</span><span>${i("folder-git-2")}Projects</span><span>${i("users")}Teams</span><span>${i("settings")}Settings</span><span>${i("ellipsis")}More</span></p>` : ""}
</div>${rail({ mac, small: true })}`;

/* ---- A chat's header */

export type Head = {
  title: string;
  branch: string;
  /** The teammate whose chat it is. */
  owner?: string;
  /** Its branch's pull request, open. */
  review?: string;
  /** Sub-agents at work. */
  subs?: number;
  /** Lines added and removed, once there are any. */
  diff?: readonly [number, number];
  shared?: boolean;
  /** The team whose own chat it is. */
  team?: string;
  /** How many chats wait for the reader: the way back on a phone says it. */
  waiting?: number;
};

export const head = ({ title, branch, owner, review, subs, diff, shared, team, waiting = 1 }: Head) => {
  // A branch's settings are its owner's, or an admin's in a team's own project.
  const views = [`${i("git-compare-arrows")}${diff ? changes(...diff) : "<em>Git</em>"}`, ...(owner ? [] : [`${i("terminal")}<em>Shell</em>`]), `${i("code-xml")}<em>Code</em>`, ...(owner || team ? [] : [`${i("settings")}<em>Settings</em>`])];
  return `<div class="app-head">
  <span class="app-back">${i("chevron-left")}${waiting}</span>
  <p class="app-title"><b>${escapeHtml(title)}</b><span>storefront<i>/</i><code>${escapeHtml(branch)}</code>${owner ? `<i>·</i>${escapeHtml(owner)}` : ""}</span></p>
  ${review ? `<span class="app-review">${i("git-pull-request")}${escapeHtml(review)}<b>Open</b></span>` : ""}
  <span class="app-tools">${subs ? `<span class="app-agents">${i("bot")}${subs}${spinner}</span>` : ""}<span class="app-views">${views.map((view) => `<span>${view}</span>`).join("")}</span>${shared || team ? `<span class="app-shared">${i("users")}<em>${team ? escapeHtml(team) : "Shared"}</em></span>` : ""}${i("panel-right", "app-panel")}${i("ellipsis-vertical")}</span>
</div>`;
};

/** The header of a branch's own pages, with the page that is open marked: here its Git page. */
export const branchHead = ({ branch, project, chats }: { branch: string; project: string; chats: number }) => `<div class="app-head">
  <span class="app-back">${i("chevron-left")}1</span>
  <p class="app-title"><b><code>${escapeHtml(branch)}</code></b><span>${escapeHtml(project)}</span></p>
  <span class="app-tools"><span class="app-views app-views--words"><span>${i("messages-square")}<em>Chats</em>${chats}</span><span class="is-on">${i("git-compare-arrows")}<em>Git</em></span><span>${i("terminal")}<em>Shell</em></span><span>${i("code-xml")}<em>Code</em></span><span>${i("settings")}<em>Settings</em></span></span><span class="app-shared">${i("plus")}<em>New chat</em></span>${i("ellipsis-vertical")}</span>
</div>`;

/* ---- The transcript */

/** A chat somebody mentioned with @: its owner's initial and its name. */
export const mention = (name: string, face: string) => `<span class="app-mention"><b class="app-face">${face}</b>${escapeHtml(name)}</span>`;

/** Someone's message, with what they mentioned after it. A teammate's says who wrote it. */
export const message = (text: string, by?: string, mentioned = "") => `<div class="app-msg">${by ? `<span>${escapeHtml(by)}</span>` : ""}<p>${escapeHtml(text)}${mentioned ? ` ${mentioned}` : ""}</p></div>`;
/** What the agent said, as HTML. */
export const said = (...paragraphs: string[]) => `<div class="app-say">${paragraphs.map((text) => `<p>${text}</p>`).join("")}</div>`;
/** Work that is done, folded into one line. */
export const worked = (time: string) => `<p class="app-line app-line--worked">${i("chevron-right")}<span>Worked for ${time}</span></p>`;
/** The end of a turn: its model, its computer, when it ended and how long it took. Whoever reads a teammate's chat doesn't see
 * the computer (`computer: ""`). */
export const turn = ({ model = OPUS, computer = "hetzner-vps", at, took }: { model?: Model; computer?: string; at: string; took: string }) =>
  `<p class="app-turn"><i></i><span>${maker(model.maker)}${escapeHtml(model.name)}${DOT}${effort(model.level)}${model.effort}</span>${computer ? `<span>${i("monitor")}${computer}</span>` : ""}<span><time>${at}</time>+${took}</span></p>`;
/** The reply to the agent's question, by somebody else than the reader: who gave it, what was asked, and what they chose. */
export const answered = ({ by, question, choice }: { by: string; question: string; choice: string }) =>
  `<div class="app-answer"><p>Answered by ${escapeHtml(by)}.</p><div><p>${escapeHtml(question)}</p><p><b>${escapeHtml(choice)}</b></p></div><p>View question${i("chevron-right")}</p></div>`;

/** One step of the work: what the agent did, to what, and how it went. */
export type Step = { icon?: string; verb: string; code?: string; text?: string; model?: Model; about?: readonly string[]; diff?: readonly [number, number]; output?: string };
export const step = ({ icon: name, verb, code, text, model, about = [], diff, output }: Step) => {
  const parts = [
    ...(diff ? [["app-about app-about--lines", changes(...diff)]] : []),
    ...(model ? [["app-about", `${maker(model.maker)} ${escapeHtml(model.name)} ${effort(model.level)} ${model.effort}`]] : []),
    ...about.map((part) => ["app-about", escapeHtml(part)]),
  ];
  return `<p class="app-line">${i(output ? "chevron-down" : "chevron-right", "app-more")}${name ? i(name) : spinner}<span>${escapeHtml(verb)}</span>${code ? `<code>${escapeHtml(code)}</code>` : ""}${text ? `<span class="app-arg">${escapeHtml(text)}</span>` : ""}${parts.map(([name, part]) => `<span class="${name}">${DOT}<span>${part}</span></span>`).join("")}</p>${output ? `<pre class="app-output">${output}</pre>` : ""}`;
};
/** Work that is done, with its steps open. */
export const steps = (time: string, list: readonly Step[]) => `<div class="app-work"><p class="app-line app-line--worked">${i("chevron-down")}<span>Worked for ${time}</span></p><div>${list.map(step).join("")}</div></div>`;
/** Work that goes on: how much of it there was, and its steps. */
export const working = (calls: number, time: string, steps: readonly Step[]) =>
  `<div class="app-work"><p class="app-line app-line--now">${spinner}<b>Working</b><span class="app-about">${DOT}<span>${calls} tool call${calls === 1 ? "" : "s"} · <time data-clock>${time}</time></span></span></p><div>${steps.map(step).join("")}</div></div>`;

/* ---- Under the transcript */

/** Who may prompt here, and until when. */
export const access = (name: string, until: string) => `<p class="app-note">${i("message-square-plus")}<span><b>${escapeHtml(name)}</b> can prompt this chat as you, until ${until}</span><span class="app-button">Manage</span></p>`;

/** Commands that run on while the agent does something else. */
export const processes = (count: number) => `<p class="app-note app-note--runs">${i("terminal")}<b>${count} processes running in this chat and its sub-agents</b></p>`;

/** The plan the agent works from. */
export const plan = ({ title, now, done, of }: { title: string; now: string; done: number; of: number }) =>
  `<div class="app-plan">${i("list-checks")}<p><span>Working on</span> <b>${escapeHtml(title)}</b><span class="app-count">${done}/${of} done</span></p><p><span>now</span> <b>${escapeHtml(now)}</b></p><i><i style="width:${(done / of) * 100}%"></i></i>${i("chevron-down")}</div>`;

/** A model's name in the message box: the agent's in it ("Claude Code · ") has no room on a phone. */
const boxName = (name: string) => {
  const own = name.lastIndexOf(" · ") + 1;
  return own ? `<span class="app-agent">${escapeHtml(name.slice(0, own + 2))}</span>${escapeHtml(name.slice(own + 2))}` : escapeHtml(name);
};
/** The message box: what is written in it, the model and the computer it goes to, and Stop while the agent works. `menu` is
 * the menu that hangs on one of the two. A team's own chat has no `browser`. */
export type Box = { text?: string; mentions?: string; used: string; share: number; window?: string; model?: Model; computer?: string; browser?: boolean; button?: "stop" | "send" | "ready" | "idle"; menu?: { on: "model" | "computer"; html: string } };
export const box = ({ text, mentions: above = "", used, share, window = "1M", model = OPUS, computer = "hetzner-vps", browser = true, button = "stop", menu }: Box) => {
  const chip = (on: "model" | "computer", content: string) => `<span class="app-chip app-chip--${on}${menu?.on === on ? " is-on" : ""}">${content}${i("chevron-down", "app-down")}${menu?.on === on ? menu.html : ""}</span>`;
  const buttons = {
    stop: `<span class="app-stop">${i("square")}</span>`,
    send: `<span class="app-send">${i("send")}<span>${i("clock")}${i("chevron-down", "app-down")}</span></span>`,
    ready: `<span class="app-send app-send--draft">${i("file-pen")}<span>${i("send")}</span></span>`,
    idle: `<span class="app-send app-send--draft app-send--idle">${i("file-pen")}<span>${i("send")}</span></span>`,
  } as const;
  return `<div class="app-box${text ? " is-written" : ""}">${above}
  <p class="app-box__top">${i("paperclip")}<span class="app-used"><b>${used}</b><i><i style="width:${share}%"></i></i>/${window}</span></p>
  <p class="app-box__text" data-text>${text ? escapeHtml(text) : "Ask a question or describe a task..."}</p>
  <div class="app-box__bar">${chip("model", `${maker(model.maker)}<b>${boxName(model.name)}</b><span>${DOT}</span>${effort(model.level)}<em>${model.effort}</em>`)}${chip("computer", `${i("monitor")}${computer}`)}${browser ? `<span class="app-chip app-chip--browser">${i("app-window")}</span>` : ""}${buttons[button]}</div>
</div>`;
};

/** What stands in the message box's place in a teammate's chat: whose it is, on which model, and the way to ask for prompt
 * access. */
export const reading = (name: string, model: Model = OPUS) =>
  `<div class="app-reading"><b class="app-face">${escapeHtml(name[0]!)}</b><b>${escapeHtml(name)}</b><span>${maker(model.maker)}${escapeHtml(model.name)}<span class="app-how">${DOT}${effort(model.level)}${model.effort}</span></span><span class="app-button">${i("message-square-plus")}<span>Request<em> prompt access</em></span></span></div>`;

/* ---- Giving somebody prompt access */

/** The part of the Share dialog where the owner lets a teammate prompt in the chat: who, for how long, and what their
 * messages run on. The choices for how long are open. */
export const giveAccess = ({ who, choices, chosen, model = OPUS, computer = "hetzner-vps" }: { who: string; choices: readonly string[]; chosen: string; model?: Model; computer?: string }) => `<div class="app-over"><div class="app-dialog">
  <p class="app-dialog__head">${i("message-square-plus")}Prompt access${i("info")}</p>
  <div><p>Who can prompt</p><p class="app-field">${escapeHtml(who)}${i("chevron-down")}</p></div>
  <div><p>For</p><p class="app-field">${chosen}${i("chevron-down")}</p><p class="app-choices">${choices.map((choice) => `<span${choice === chosen ? ' class="is-on"' : ""}>${i("check")}${choice}</span>`).join("")}</p></div>
  <div class="app-dialog__on"><p>Their messages run on</p><p class="app-field"><span>${maker(model.maker)}<b>${escapeHtml(model.name)}</b>${DOT}${effort(model.level)}${model.effort}${i("chevron-down", "app-down")}</span><span>${i("monitor")}${computer}${i("chevron-down", "app-down")}</span></p></div>
  <p class="app-dialog__give"><span>${i("message-square-plus")}Give prompt access</span></p>
</div></div>`;

/* ---- The message box's menus */

/** The chats whose name has what is typed after @, whose they are and how they stand. */
export const mentions = (typed: string, chats: readonly { name: string; face: string; who: string; how: string; state: Row["state"] }[]) => `<div class="app-mentions"><p>Mention a chat <span>matching “${escapeHtml(typed)}”</span></p>
  ${chats.map(({ name, face, who, how, state }, index) => `<p class="app-chat${index ? "" : " is-on"}"><span>${STATES[state]}${escapeHtml(name)}</span><span><b class="app-face">${face}</b>${escapeHtml(who)} · ${how}</span></p>`).join("")}
</div>`;

export type Offered = { maker: Maker; name: string; efforts: string; chosen?: boolean };
/** The models a chat can run on, by who provides them, and the efforts of the chosen one. */
export const models = (groups: readonly { name: string; note?: string; models: readonly Offered[] }[], { id, efforts, effort: chosen }: { id: string; efforts: readonly string[]; effort: string }) => `<span class="app-menu app-menu--models">
  ${groups.map(({ name, note, models: offered }) => `<span class="app-group"><b>${escapeHtml(name)}</b>${note ? ` ${escapeHtml(note)}` : ""}</span>${offered.map((model) => `<span class="app-option${model.chosen ? " is-on" : ""}">${maker(model.maker)}<b>${escapeHtml(model.name)}</b>${model.chosen ? '<span class="app-default">default</span>' : ""}<span>${model.efforts}</span>${i("check")}</span>`).join("")}`).join("")}
  <span class="app-efforts"><b>Effort</b><span>${efforts.map((name) => `<b${name === chosen ? ' class="is-on"' : ""}>${name}</b>`).join("")}</span></span>
  <span class="app-sent"><code>${id}</code> · effort <code>${chosen.toLowerCase()}</code> · applies to the next message</span>
</span>`;

/** A computer in the menu: how much runs on it, or since when it is away. */
export type Computer = { name: string; about: string } & ({ agents: number; commands: number; load: readonly [number, number, number]; chosen?: boolean } | { away: string });
const meter = (name: string, share: number) => `<span>${i(name)}<i><i style="width:${share}%"></i></i></span>`;
/** The computers an agent can work on. */
export const computers = (list: readonly Computer[]) => `<span class="app-menu app-menu--computers">
  ${list
    .map((computer) =>
      "away" in computer
        ? `<span class="app-computer is-away"><i class="app-light"></i><b>${computer.name}</b><span>${escapeHtml(computer.about)}</span><span>${escapeHtml(computer.away)}</span></span>`
        : `<span class="app-computer${computer.chosen ? " is-on" : ""}"><i class="app-light"></i><b>${computer.name}</b>${computer.chosen ? i("check") : ""}<span>${escapeHtml(computer.about)}</span><span class="app-load"><span>${i("bot")}${computer.agents}</span><span>${i("square-terminal")}${computer.commands}/16</span>${meter("cpu", computer.load[0])}${meter("memory-stick", computer.load[1])}${meter("hard-drive", computer.load[2])}</span></span>`,
    )
    .join("")}
  <span class="app-add-computer">${i("plus")}Add worker or remote${i("settings")}</span>
</span>`;

/* ---- The app as a whole, and what it stands in */

/** The app: its sidebar, where there is room for one, and a chat. `log` is its transcript, which starts at the top and
 * whose newest lines stay in view once it is longer, `dock` what stands under it. On another page of the app its `screen`
 * stands in their place. `over` is a dialog over all of it. `list`: a phone shows the list, not the chat. */
export const app = ({ side = "", top, log = [], dock = [], screen, over = "", list = false }: { side?: string; top: string; log?: readonly string[]; dock?: readonly string[]; screen?: string; over?: string; list?: boolean }) =>
  `<div class="app${list ? " app--list" : ""}">${side}<div class="app-main">${top}${screen ?? `<div class="app-log"><div data-log>${log.join("")}</div></div><div class="app-dock">${dock.join("")}</div>`}</div>${over}</div>`;

/** A window: a browser's, with its address, or without one the desktop app's. */
export const framed = (content: string, { address, classes = "" }: { address?: string; classes?: string } = {}) =>
  `<div class="frame${classes ? ` ${classes}` : ""}">${address ? `<p class="frame__bar"><span class="frame__dots"><i></i><i></i><i></i></span><span class="frame__address">${i("lock")}${escapeHtml(address)}</span></p>` : ""}${content}</div>`;

/** A phone with the app on it. */
export const phone = (content: string, time: string) => `<div class="iphone"><div class="iphone__screen"><div class="iphone__app">
  <p class="iphone__status"><time>${time}</time><span><svg viewBox="0 0 18 12"><rect y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" width="3" height="12" rx="1"/></svg><svg viewBox="0 0 17 12"><path d="M1.6 4.4a9.8 9.8 0 0 1 13.8 0M4.2 7.1a6 6 0 0 1 8.6 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="8.5" cy="10" r="1.6"/></svg><svg viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3.3" fill="none" stroke="currentColor" opacity=".45"/><rect x="2" y="2" width="15" height="8" rx="2"/><rect x="24" y="4" width="1.5" height="4" rx=".75" opacity=".5"/></svg></span></p>
  ${content}
</div></div></div>`;

/** A terminal, with its lines as HTML. */
export const terminal = (title: string, lines: readonly string[]) => `<div class="tty"><p class="tty__bar"><span class="frame__dots"><i></i><i></i><i></i></span><span>${escapeHtml(title)}</span></p><pre data-tty>${lines.join("\n")}</pre></div>`;
/** A shell's prompt: whose it is and in which folder, as bash or, on a Mac, zsh writes it. */
export const prompt = (who: string, folder = "") => `<span class="t-p">${who}</span>:<span class="t-k">~${folder && `/${folder}`}</span>$`;
export const zsh = (who: string, folder: string) => `<span class="t-p">${who}</span> <span class="t-k">${folder}</span> %`;
/** A command someone typed. */
export const typed = (command: string) => `<span class="t-p">~ $</span> <span class="t-v">${escapeHtml(command)}</span>`;
