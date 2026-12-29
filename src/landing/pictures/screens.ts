/**
 * The app's other screens, as the pages' pictures show them, and what stands beside the app in them: the computers in
 * Settings and the agents somebody brings, a branch's history, what a chat used, and an issue on GitHub. Like the parts of a chat (./app.ts) they have the
 * app's sizes, words and marks, and take the look of a phone in a narrow box (screens.css).
 */
import { layoutRepositoryGraph } from "../../app/chat/repository-graph";
import { escapeHtml, icon, MARK } from "../../site/chrome";
import { foot, type Model } from "./app";

const i = (name: string, classes = "") => icon(`i-${name}`, classes ? `i ${classes}` : "i");
const maker = ({ maker: name }: Model) => icon(`b-${name}`, name === "claude" ? "b b--claude" : "b");

/* ---- Settings: the computers */

const SETTINGS: readonly { group?: string; pages: readonly (readonly [string, string])[] }[] = [
  { pages: [["layout-grid", "Overview"]] },
  { group: "Agents", pages: [["sparkles", "Models"], ["bot", "Your agents"], ["book-text", "Instructions"], ["key-round", "Secrets &amp; variables"], ["plug", "MCP servers"]] },
  { group: "Machines", pages: [["laptop", "Workers"], ["globe", "Browser"]] },
  { group: "Account", pages: [["gauge", "Workspace &amp; limits"], ["credit-card", "Billing"], ["sun-moon", "Appearance"], ["bell", "Notifications"]] },
];

/** The app's bar over a page of its own on a phone. */
const BAR = `<p class="set-bar">${i("chevron-left")}1<span>${MARK}octo<i>merge</i></span></p>`;

/** Settings' pages in the list's place, in the desktop app on a Mac. */
export const settingsList = (open: string) => `<div class="app-side app-side--settings">
  <p class="app-lights"><span><i></i><i></i><i></i></span>${i("panel-left-close")}</p>
  <div class="app-nav app-nav--mac"><p>${i("arrow-left")}Back to chats</p></div>
  <p class="set-find">${i("search")}Find a setting<kbd>/</kbd></p>
  ${SETTINGS.map(({ group, pages }) => `${group ? `<p class="set-group">${group}</p>` : ""}${pages.map(([mark, name]) => `<p class="set-page${name === open ? " is-open" : ""}">${i(mark)}${name}</p>`).join("")}`).join("")}
  ${foot("Settings")}
</div>`;

/** A computer among Your workers. */
export type Worker = { name: string; host: string; system: string; agents: number; commands: number; load: readonly [number, number, number] };
export const workers = (list: readonly Worker[]) => `<div class="app-main">${BAR}<div class="set">
  <p class="set-title">Your workers</p>
  <p class="set-about">A worker's cog opens its settings: what it is for (agents read it when they choose one), its command slots and its access. <b>Learn more${i("external-link")}</b></p>
  <p class="set-buttons"><span>${i("refresh-cw")}Refresh</span><span class="is-main">${i("plus")}Add worker or remote</span></p>
  <ul>${list
    .map(
      ({ name, host, system, agents, commands, load: [cpu, memory, disk] }) =>
        `<li><div><p><b>${name}</b><span class="set-ready">Ready</span></p><p>${host} · ${system}</p><p>Connected · up to date</p><p>${agents} ${agents === 1 ? "agent" : "agents"} running · Commands ${commands}/16 · Terminals 0/8 · CPU ${cpu}% · Memory ${memory}% · Disk ${disk}%</p></div>${i("chevron-right")}${i("settings")}${i("ellipsis")}</li>`,
    )
    .join("")}</ul>
</div></div>`;

/** An agent that is signed in on a computer, with the account it uses and its models. */
export type Agent = { model: Pick<Model, "maker">; name: string; version: string; account: string; models: string };
/** Your agents in Settings: a computer that runs Octomerge Connect, and the agents on it. */
export const hosts = ({ name, system, checked, agents }: { name: string; system: string; checked: string; agents: readonly Agent[] }) => `<div class="app-main">${BAR}<div class="set">
  <p class="set-title">Agent hosts</p>
  <p class="set-about">Computers that run Octomerge Connect. Signed-in agents here become available in <u>Settings → Models</u>, where you choose which models to use and which is the default.</p>
  <p class="set-buttons"><span class="is-main">${i("plus")}Connect a computer</span></p>
  <div class="host">
    <div class="host__head"><span>${i("laptop")}</span><div><p><b>${name}</b><span class="set-ready"><i></i>Connected</span></p><p>${system} · Octomerge Connect</p></div>${i("ellipsis")}</div>
    <ul>${agents.map((agent) => `<li>${icon(`b-${agent.model.maker}`, agent.model.maker === "claude" ? "b b--claude" : "b")}<div><p><b>${agent.name}</b><code>${agent.version}</code></p><p><span>${i("check")}Signed in with ${agent.account}</span><i>·</i>${agent.models}</p></div></li>`).join("")}</ul>
    <p class="host__awake"><b>Keep awake while agents work</b>${i("info")}<span><i></i></span></p>
    <p class="host__checked">Checked ${checked}<span>${i("refresh-cw")}Check again</span></p>
  </div>
</div></div>`;

/* ---- A branch's Git page: its history */

export type Commit = { hash: string; parents: readonly string[]; subject: string; by: string; at: string; branch?: string; here?: boolean };
const ROW = 52, EDGE = 12, GAP = 18;
const across = (lane: number) => EDGE + lane * GAP;

/** The branch's commits, newest first, with the lines of the branches that were merged into it, laid out as the app does.
 * `remote`: how the branch stands to its remote. */
export function history(commits: readonly Commit[], remote: string): string {
  const { rows, lanes } = layoutRepositoryGraph(commits);
  const colors = new Map(commits.map(({ branch }, index) => [branch, rows[index]!.color]));
  const lines = (index: number) => {
    const { lane, color, merge, lines: through } = rows[index]!;
    const width = EDGE * 2 + (lanes - 1) * GAP;
    const paths = through.map(({ kind, from, to, color: of }) => {
      const [y1, y2] = kind === "pass" ? [0, ROW] : kind === "in" ? [0, ROW / 2] : [ROW / 2, ROW];
      const middle = (y1! + y2!) / 2;
      return `<path class="lane-${of}" d="${from === to ? `M${across(from)} ${y1}V${y2}` : `M${across(from)} ${y1}C${across(from)} ${middle} ${across(to)} ${middle} ${across(to)} ${y2}`}"/>`;
    });
    return `<svg width="${width}" height="${ROW}" viewBox="0 0 ${width} ${ROW}">${paths.join("")}<circle class="lane-${color}${merge ? " is-merge" : ""}" cx="${across(lane)}" cy="${ROW / 2}" r="${merge ? 5 : 4.5}"/></svg>`;
  };
  return `<div class="git">
  <p class="git__tabs"><span><span>${i("git-compare-arrows")}Compare</span><span class="is-on">${i("history")}History</span></span>${i("refresh-cw")}</p>
  <ul>${commits.map(({ hash, subject, by, at, branch, here }, index) => `<li>${lines(index)}<div><p>${escapeHtml(subject)}</p><p>${escapeHtml(by)} · ${at} · <code>${hash}</code></p></div>${branch ? `<span class="git__ref ${here ? "is-here" : `lane-${colors.get(branch)}`}">${here ? i("git-branch") : ""}${escapeHtml(branch)}</span>` : ""}</li>`).join("")}</ul>
  <p class="git__foot">${remote}<span>${i("download")}Pull</span><span>${i("upload")}Push</span></p>
</div>`;
}

/* ---- What a chat used */

export type Used = { name: string; model: Model; steps: number; cache: number; tokens: string; cost: string };
/** Usage & cost: the chat and its sub-agents, what they took together, and each by itself. */
export const usage = ({ title, place, total, figures, agents: [own, ...subs] }: { title: string; place: readonly [string, string]; total: { cost: string; tokens: string; steps: number; share: number; own: string; subs: string }; figures: readonly (readonly [string, string, string?])[]; agents: readonly Used[] }) => {
  const line = ({ name, model, steps, cache, tokens, cost }: Used, tree: string, main: boolean) =>
    `<tr${main ? ' class="is-main"' : ""}><td>${tree ? `<i>${tree}</i>` : ""}${i("circle-check")}<b>${escapeHtml(name)}</b>${main ? "<span>Main agent</span>" : ""}</td><td>${maker(model)}${escapeHtml(model.name)}<code>${model.effort.toLowerCase()}</code></td><td>${steps}</td><td>${cache}%</td><td>${tokens}</td><td>${cost}</td></tr>`;
  return `<div class="used">
  <div class="used__head">${i("chart-column")}<div><p>${escapeHtml(title)}</p><p>Usage &amp; cost · ${place[0]} / <code>${place[1]}</code></p></div><span>Open Usage${i("arrow-up-right")}</span>${i("x")}</div>
  <div class="used__body">
    <div class="used__sum"><div><p>${total.cost}</p><p>${total.tokens} tokens · ${total.steps} steps · API estimate</p></div>
      <div><p><i class="is-own"></i>Main agent <b>${total.own}</b> <em>(${total.share}%)</em><span><i class="is-subs"></i>${subs.length} sub-agents <b>${total.subs}</b> <em>(${100 - total.share}%)</em></span></p><p class="used__bar"><i class="is-own" style="width:${total.share}%"></i><i class="is-subs"></i></p></div></div>
    <dl>${figures.map(([name, value, more]) => `<div><dt>${name}</dt><dd>${value}${more ? ` <span>${more}</span>` : ""}</dd></div>`).join("")}</dl>
    <p class="used__agents"><b>Agents</b>Click any sub-agent to open its chat</p>
    <table><tr><th>Agent</th><th>Model</th><th>Steps</th><th>Cache</th><th>Tokens</th><th>Est. cost</th></tr>${line(own!, "", true)}${subs.map((sub, index) => line(sub, index === subs.length - 1 ? "└─" : "├─", false)).join("")}</table>
  </div>
</div>`;
};

/* ---- An issue on GitHub */

/** What an issue says, first its own text and then the comments: by a person (an initial) or by Octomerge's app, with
 * `when` and the text as HTML. `author`: by who opened it. */
export type Comment = { by: string; face?: string; when: string; author?: boolean; text: string };
export const issue = ({ repository: [owner, name], title, number, comments, beside }: { repository: readonly [string, string]; title: string; number: number; comments: readonly Comment[]; beside: readonly (readonly [string, string])[] }) => `<div class="hub">
  <p class="hub__top">${icon("b-github", "b")}<span>${owner}</span><i>/</i><b>${name}</b></p>
  <p class="hub__tabs"><span>${i("code-xml")}Code</span><span class="is-on">${i("circle-dot")}Issues<b>12</b></span><span>${i("git-pull-request")}Pull requests<b>4</b></span><span>${i("play")}Actions</span><span class="hub__more">More${i("chevron-down")}</span></p>
  <div class="hub__issue">
    <p class="hub__title"><span>${escapeHtml(title)} <i>#${number}</i></span><b>New issue</b></p>
    <p class="hub__state">${i("circle-dot")}Open</p>
    <div class="hub__body">
      <div>${comments.map(({ by, face, when, author, text }) => `<div class="hub__comment"><div class="hub__by"><b class="hub__face${face ? "" : " is-app"}">${face ?? MARK}</b><p><span>${by}${face ? "" : " <em>Bot</em>"}</span><span>${when}</span></p>${author ? "<em>Author</em>" : ""}${i("ellipsis")}</div><div class="hub__text">${text}</div></div>`).join("")}</div>
      <div class="hub__beside">${beside.map(([what, value]) => `<div><p>${what}</p><p>${value}</p></div>`).join("")}</div>
    </div>
  </div>
</div>`;
