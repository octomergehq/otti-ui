/**
 * The pictures of the app on the pages: what a visitor sees of it beside each heading. They are made of the app's own parts
 * (./app.ts), with a small team's work in them: Sam Rivera, who looks at it, Alex Kim and Priya Shah work on one shop.
 *
 * Each is one image to a screen reader, with a sentence that says what it shows. The first screen's plays on: its button
 * sends the message that is written on the phone, and the chat goes on in the window, on the phone and in the terminal
 * (../stage.ts). What happens then is in the page already, in a template, step by step.
 */
import { escapeHtml, icon } from "../../site/chrome";
import * as a from "./app";
import * as screens from "./screens";

/** A picture: the drawing, and what it shows in words. `tall` and `slim` are the window's height in pixels, on a desktop where
 * it isn't the usual one and on a phone: chosen so that no line is cut and a long chat starts between two messages. */
const picture = (says: string, drawing: string, classes = "", { tall, slim }: { tall?: number; slim?: number } = {}) => {
  const heights = [tall && `--tall:${tall}px`, slim && `--slim:${slim}px`].filter(Boolean).join(";");
  return `<div${classes ? ` class="${classes}"` : ""}${heights ? ` style="${heights}"` : ""} role="img" aria-label="${escapeHtml(says)}">${drawing}</div>`;
};

/** The chats of the team's project, as Sam sees them. */
const CHATS: readonly a.Row[] = [
  { state: "running", name: "Rate limit the public API", age: "now", subs: 2 },
  { state: "running", name: "Faster product search", age: "now", of: "P" },
  { state: "asking", name: "Upgrade Bun to 1.5", age: "4m" },
  { state: "done", name: "Dead-letter queue", age: "12m", of: "A", review: true },
  { state: "done", name: "Retry failed webhooks", age: "2h" },
  { state: "done", name: "Fix the flaky checkout test", age: "3h" },
  { state: "done", name: "Keep people signed in", age: "1d", of: "P", review: true },
  { state: "done", name: "Update the tax rates", age: "1d" },
];
const chats = (open: string, first: readonly a.Row[] = []) => [...first, ...CHATS].map((chat) => (chat.name === open ? { ...chat, open: true } : chat));

/** The same chats under their branches, those with the latest work first. Sam tried Alex's branch in a chat of his own, so it
 * is one of his too, with its pull request. */
const TRIED: a.Row = { state: "done", name: "Try the replay command", age: "5m" };
const BRANCHES: readonly (Omit<a.Branch, "rows"> & { chats: readonly string[] })[] = [
  { name: "main", own: true, chats: ["Rate limit the public API", "Upgrade Bun to 1.5", "Fix the flaky checkout test", "Update the tax rates"] },
  { name: "ft/search", chats: ["Faster product search"] },
  { name: "ft/dead-letters", own: true, review: true, chats: [TRIED.name, "Dead-letter queue"] },
  { name: "…/412-retry-failed-webhooks", own: true, later: true, chats: ["Retry failed webhooks"] },
];
const branched = (open: string): a.Branch[] => {
  const all = chats(open, [TRIED]);
  return BRANCHES.map(({ chats: names, ...branch }) => ({ ...branch, rows: all.filter(({ name }) => names.includes(name)).map((chat) => ({ ...chat, review: false })) }));
};

/* ---- The first screen: one chat in a browser, on a phone and in a terminal */

const LIMITER = "Rate limit the public API";
const ASKED = "Limit the public API to 100 requests a minute per key, then ask GPT to review it on a branch of its own.";
const SENT = "Also exempt /healthz from the limiter.";
const REVIEW_PLAN = a.plan({ title: "Rate limiting", now: "Review by GPT on its own branch", done: 3, of: 5 });
const LIMITER_HEAD = a.head({ title: LIMITER, branch: "main", subs: 2, diff: [148, 9], shared: true });
const LIMITER_LOG = [
  a.message(ASKED),
  a.worked("11m 36s"),
  a.said("The limiter and its tests are in place, and the integration suite passes."),
  a.turn({ at: "23:41", took: "11m 40s" }),
  a.message("Our partners share one key. Give theirs 1,000 a minute.", "Priya Shah"),
  a.working(4, "1m 08s", [
    { icon: "code-xml", verb: "Edited", code: "src/middleware/rate-limit.ts", diff: [12, 2], about: ["1s"] },
    { icon: "git-branch", verb: "Started sub-agent", code: "review/rate-limit", about: ["GPT 6.2 Sol", "High"] },
    { icon: "git-branch", verb: "Started sub-agent", code: "test/rate-limit-load", about: ["mac-mini"] },
    { verb: "Waiting", text: "for the review and the load test" },
  ]),
];
const boxed = (options: Partial<a.Box> = {}) => a.box({ used: "62k", share: 6, ...options });

/** What the button plays: each part comes `after` so many milliseconds to the end of each place `to` names, where what `out`
 * names makes room for it. `printed` are lines of the terminal. */
const part = (after: number, to: string, html: string, out = "") => `<div data-after="${after}" data-to="${to}"${out ? ` data-out="${out}"` : ""}>${html}</div>`;
const printed = (after: number, ...lines: string[]) => `<pre data-after="${after}" data-to="[data-tty]">${lines.join("\n")}\n</pre>`;
const NEXT = [
  part(0, ".stage__phone [data-box]", boxed(), ".app-box"),
  part(0, "[data-log]", [a.worked("1m 14s"), a.turn({ at: "23:47", took: "1m 17s" }), a.message(SENT)].join(""), ".app-work"),
  printed(0, "", '<span class="t-k">### 14. user</span>', escapeHtml(SENT), ""),
  part(1000, "[data-log]", a.working(1, "1s", [{ icon: "code-xml", verb: "Edited", code: "src/middleware/rate-limit.ts", diff: [3, 0], about: ["1s"] }])),
  printed(1000, '<span class="t-k">### 15. assistant</span>', "#### Tool call: edit", "Path: src/middleware/rate-limit.ts", ""),
  part(2300, ".app-work > div", a.step({ verb: "Running", text: "Integration tests" })),
  printed(2300, '<span class="t-k">### 16. assistant</span>', "#### Tool call: shell", "Description: Integration tests", ""),
  part(5200, ".app-work > div", a.step({ icon: "terminal", verb: "Ran", text: "Integration tests", about: ["exit 0", "3s"] }), ".app-line:last-child"),
  part(6000, "[data-log]", [a.worked("6s"), a.said("Done. <code>/healthz</code> is exempt, and the integration suite passes."), a.turn({ at: "23:47", took: "7s" })].join(""), ".app-work"),
  part(6000, "[data-box]", boxed({ button: "idle" }), ".app-box"),
  part(6000, ".app-row.is-open > [data-state]", a.state("done"), ".i"),
  printed(6000, '<span class="t-k">### 17. assistant</span>', "Done. /healthz is exempt, and the integration suite passes."),
];

const stage = () => {
  const inBox = (html: string) => `<div data-box>${html}</div>`;
  const browser = a.framed(a.app({ side: a.sidebar({ rows: chats(LIMITER) }), top: LIMITER_HEAD, log: LIMITER_LOG, dock: [REVIEW_PLAN, inBox(boxed())] }), { address: "octomerge.dev/b/storefront/main/chat/4f2a91c" });
  const handset = a.phone(a.app({ top: LIMITER_HEAD, log: LIMITER_LOG, dock: [REVIEW_PLAN, inBox(boxed({ text: SENT, button: "send" }))] }), "23:47");
  const tty = a.terminal("macbook: zsh", [
    a.typed("otti session status 4f2a91c"),
    "Status: running",
    "Worker: hetzner-vps",
    "Model: claude-opus-5-6",
    "Child sessions: 2 active of 2",
    a.typed("otti -s 4f2a91c conversation -f"),
    '<span class="t-k">### 13. assistant</span>',
    "#### Tool call: wait",
    "",
  ]);
  return `<div class="stage" data-stage>
  ${picture(
    `One chat of a team, open in a browser, on a phone and in a terminal. The agent works on a rate limiter on a server. Priya Shah, a teammate, asked for a higher limit for partners, and two sub-agents review and test it. Beside it stand the team's other chats.`,
    `<div class="stage__window">${browser}</div><div class="stage__terminal">${tty}</div><div class="stage__phone">${handset}</div>`,
    "stage__devices",
  )}
  <p class="stage__try"><button type="button" data-send>Send a message from the phone</button><button type="button" data-replay hidden>${icon("i-refresh-cw")}Replay</button></p>
  <template data-next>${NEXT.join("")}</template>
</div>`;
};

/* ---- The front page's problems */

/** The chat behind a pull request, as a teammate reads it. */
const deadLetters = (side: string, list = false) =>
  a.framed(
    a.app({
      side,
      list,
      top: a.head({ title: "Dead-letter queue", branch: "ft/dead-letters", owner: "Alex Kim", review: "#418", diff: [214, 12] }),
      log: [
        a.message("What happens to a webhook after the last attempt?", "Alex Kim"),
        a.worked("48s"),
        a.said("It's lost. <code>src/webhooks/retry.ts</code> tries 8 times, then drops it."),
        a.turn({ at: "11:02", took: "52s", computer: "" }),
        a.message("Keep those in a dead-letter queue, with a command that sends them again.", "Alex Kim"),
        a.worked("14m 02s"),
        a.said("Done. They stay in <code>webhook_dead_letters</code> for 30 days, and <code>bun run webhooks:replay</code> sends them again."),
        a.turn({ at: "11:19", took: "14m 06s", computer: "" }),
      ],
      dock: [a.reading("Alex Kim")],
    }),
    { address: "octomerge.dev/t/acme/s/7c1e2d0" },
  );
const readChat = () =>
  picture(
    "Alex Kim's chat behind pull request 418, as a teammate reads it: what Alex asked, what the agent answered and how long it worked. The team's other chats stand beside it.",
    deadLetters(a.sidebar({ rows: chats("Dead-letter queue") })),
    "shot",
    { slim: 444 },
  );

const RETRIES_HEAD = a.head({ title: "Retry failed webhooks", branch: "…/412-retry-failed-webhooks", diff: [96, 4], shared: true });
const RETRIES_LOG = [
  a.message("Send failed webhooks again until they arrive, and add tests."),
  a.worked("11m 40s"),
  a.said("Done. Each one is sent again, up to 8 times. The tests pass."),
  a.turn({ at: "9:31", took: "11m 44s" }),
];
/** A teammate who prompts in Sam's chat. */
const promptChat = () =>
  picture(
    "Sam Rivera's chat, in which Alex Kim wrote a message to the agent, which works on it. A line under the chat says that Alex Kim can prompt it until 16:45.",
    a.framed(
      a.app({
        side: a.sidebar({ rows: chats("Retry failed webhooks").map((chat) => (chat.open ? { ...chat, state: "running", age: "now" } : chat)), mac: true }),
        top: RETRIES_HEAD,
        log: [
          ...RETRIES_LOG,
          a.message("Give up after a day. The shop closes old orders then.", "Alex Kim"),
          a.working(2, "14s", [
            { icon: "code-xml", verb: "Edited", code: "src/webhooks/retry.ts", diff: [9, 2], about: ["1s"] },
            { verb: "Running", text: "Test the 24-hour limit" },
          ]),
        ],
        dock: [a.access("Alex Kim", "16:45"), a.box({ used: "48k", share: 5 })],
      }),
    ),
    "shot",
    { slim: 469 },
  );

/** The computers an agent can work on: the laptop is closed, and the work goes on. */
const COMPUTERS: readonly a.Computer[] = [
  { name: "hetzner-vps", about: "Always-on server, for long runs", agents: 3, commands: 5, load: [46, 52, 34], chosen: true },
  { name: "mac-mini", about: "Mac mini with Xcode, always on", agents: 1, commands: 2, load: [14, 38, 56] },
  { name: "macbook", about: "MacBook Pro, for the day's work", away: "Disconnected · last seen 2 h ago" },
];
const computers = () =>
  picture(
    "A chat whose agent has worked for more than two hours on a server. The menu of the computers shows the server and a Mac mini at work, and the macbook as disconnected since two hours.",
    a.framed(
      a.app({
        side: a.rail(),
        top: LIMITER_HEAD,
        log: [
          a.message("Test it with 1,000 requests a second, and fix what breaks."),
          a.working(38, "2h 14m", [
            { icon: "terminal", verb: "Ran", text: "Load test", about: ["exit 1", "10m 04s"] },
            { icon: "code-xml", verb: "Edited", code: "src/middleware/rate-limit.ts", diff: [6, 4], about: ["1s"] },
            { icon: "terminal", verb: "Ran", text: "Integration tests", about: ["exit 0", "42s"] },
            { verb: "Running", text: "Load test" },
          ]),
        ],
        dock: [a.processes(3), REVIEW_PLAN, boxed({ used: "118k", share: 12, menu: { on: "computer", html: a.computers(COMPUTERS) } })],
      }),
      { address: "octomerge.dev/b/storefront/main/chat/4f2a91c" },
    ),
    "shot",
    { slim: 475 },
  );

/** The model menu with the agents people bring. */
const CLAUDE_CODE: a.Model = { maker: "claude", name: "Claude Code · Opus 5.6", effort: "High", level: 3 };
const agentsMenu = () =>
  picture(
    "The model menu of a new chat. Your agents, from Octomerge Connect on your macbook: Claude Code with Opus 5.6, which is chosen, or with Sonnet 5.6, Codex and Antigravity. Under them a model of OpenAI, with an API key.",
    a.framed(
      a.app({
        side: a.sidebar({ rows: chats("New Chat", [{ state: "new", name: "New Chat", age: "now" }]), mac: true }),
        top: a.head({ title: "New Chat", branch: "main" }),
        log: [],
        dock: [
          a.box({
            used: "0",
            share: 0,
            model: CLAUDE_CODE,
            button: "idle",
            menu: {
              on: "model",
              html: a.models(
                [
                  {
                    name: "Your agents",
                    note: "Octomerge Connect · macbook",
                    models: [
                      { maker: "claude", name: "Claude Code · Opus 5.6", efforts: "low–max", chosen: true },
                      { maker: "claude", name: "Claude Code · Sonnet 5.6", efforts: "low–max" },
                      { maker: "openai", name: "Codex · GPT 6.2 Sol", efforts: "low–max" },
                      { maker: "openai", name: "Codex · GPT 6.3 Astra", efforts: "low–max" },
                      { maker: "gemini", name: "Antigravity · Gemini 4 Neon", efforts: "low–xhigh" },
                    ],
                  },
                  { name: "OpenAI", models: [{ maker: "openai", name: "GPT 6.3 Astra", efforts: "low–max" }] },
                ],
                { id: "claude-code-opus", efforts: ["Low", "Medium", "High", "XHigh", "Max"], effort: "High" },
              ),
            },
          }),
        ],
      }),
    ),
    "shot",
  );

/* ---- For teams */

/** Where a teammate's chat is: in the project, under its branch, which has the pull request. */
const readInProject = () =>
  picture(
    "The team's chats in the project storefront, grouped by branches. The branch ft/dead-letters has a pull request, and under it stand a chat of Sam's and Alex Kim's chat, Dead-letter queue, which is open.",
    deadLetters(a.sidebar({ branches: branched("Dead-letter queue"), touch: true }), true),
    "shot",
    { slim: 680 },
  );

/** Sam lets Alex prompt in a chat, and chooses for how long. */
const giveAccess = () =>
  picture(
    "Sam Rivera gives Alex Kim prompt access to a chat. The menu says for how long: 1 hour, 8 hours, 1 day, 7 days, or until I revoke it. Alex's messages run on Claude Opus on Sam's server hetzner-vps.",
    a.framed(
      a.app({
        side: a.sidebar({ rows: chats("Retry failed webhooks"), mac: true }),
        top: RETRIES_HEAD,
        log: RETRIES_LOG,
        dock: [a.box({ used: "48k", share: 5, button: "idle" })],
        over: a.giveAccess({ who: "Alex Kim (@alex)", choices: ["1 hour", "8 hours", "1 day", "7 days", "Until I revoke it"], chosen: "1 day" }),
      }),
    ),
    "shot",
    { tall: 556, slim: 540 },
  );

/** A message that points the agent at a teammate's chat. */
const mentionChat = () =>
  picture(
    "Sam Rivera writes a message to the agent: write down how to send a lost webhook again. After an @ the message box offers the chats whose name fits, first Alex Kim's Dead-letter queue.",
    a.framed(
      a.app({
        side: a.sidebar({ rows: chats("Retry failed webhooks"), mac: true }),
        top: RETRIES_HEAD,
        log: RETRIES_LOG,
        dock: [
          a.box({
            text: "Write down how to send a lost webhook again. See @dead",
            mentions: a.mentions("dead", [
              { name: "Dead-letter queue", face: "A", who: "Alex Kim", how: "done", state: "done" },
              { name: "Remove the dead feature flags", face: "S", who: "You", how: "done", state: "done" },
            ]),
            used: "48k",
            share: 5,
            button: "ready",
          }),
        ],
      }),
    ),
    "shot",
    { slim: 464 },
  );

const ago = (time: string) => `<u class="hub__when">${time} ago</u>`;
/** What GitHub says of a comment that an app wrote. */
const BY_APP = "– with <u>Octomerge agents</u>";
/** An issue whose chat was started from a comment. */
const issue = () =>
  picture(
    "GitHub issue 412, Retry failed webhooks. A comment says /otti implement. Octomerge's app answers with a link that starts the chat, and then with its status: running, on a branch of its own.",
    a.framed(
      screens.issue({
        repository: ["acme", "storefront"],
        title: "Retry failed webhooks",
        number: 412,
        comments: [
          { by: "samrivera", face: "S", when: "opened 2d ago", text: "<p>When a shop's server is down, its webhooks are lost. Send them again until they arrive.</p>" },
          { by: "samrivera", face: "S", when: ago("4m"), author: true, text: "<p>/otti implement</p>" },
          { by: "octomerge-agents", when: `${ago("4m")} ${BY_APP}`, text: '<p><u>Implement #412 with Octomerge</u></p><p class="hub__small">No branch is created and nothing starts until you confirm.</p>' },
          { by: "octomerge-agents", when: `${ago("2m")} ${BY_APP}`, text: `<p class="hub__status">${icon("i-loader-circle", "i app-spin")}<b>Running</b> <u>Retry failed webhooks</u></p><p class="hub__small">Started by samrivera on the branch <code>issue/412-retry-failed-webhooks</code></p>` },
        ],
        beside: [
          ["Assignees", '<b class="hub__face">S</b><b>samrivera</b>'],
          ["Labels", '<span class="hub__label">webhooks</span>'],
          ["Projects", "No projects"],
          ["Milestone", "January"],
        ],
      }),
      { address: "github.com/acme/storefront/issues/412" },
    ),
    "shot shot--page",
  );

/** The chats of a team's own project, on its own computer, as a fourth member sees them: each has the initial of whom its
 * agent works for, but the reader's own. */
const TEAM_CHATS: readonly a.Row[] = [
  { state: "running", name: "Gift cards at the checkout", age: "now", worksFor: "P", open: true },
  { state: "running", name: "Refund emails in Swedish", age: "now", worksFor: "A" },
  { state: "asking", name: "Stock levels in the shop", age: "6m" },
  { state: "done", name: "Smaller product pictures", age: "38m", worksFor: "S" },
  { state: "done", name: "Sort orders by country", age: "2h", worksFor: "P" },
  { state: "done", name: "Clean up old test data", age: "3h" },
  { state: "done", name: "Invoices as PDF", age: "1d", worksFor: "A" },
  { state: "done", name: "Speed up the test run", age: "1d", worksFor: "S" },
];
/** A chat of a whole team: three of its members write in it, each on a model of their own, and all of it runs on the team's
 * computer. A team's own chats open in a browser. */
const teamChat = () =>
  picture(
    "A chat of the team Acme on the team's own computer, acme-dev. Sam Rivera asked for gift cards at the checkout, and Alex Kim wrote the next message, that they should pay for shipping too. The agent asked a question about that, Priya Shah answered it, and the agent works on. The team's other chats stand beside it.",
    a.framed(
      a.app({
        side: a.sidebar({ rows: TEAM_CHATS }),
        top: a.head({ title: "Gift cards at the checkout", branch: "main", diff: [212, 18], team: "Acme" }),
        log: [
          a.message("Add gift cards, and try one with our Stripe test key.", "Sam Rivera"),
          a.worked("21m 08s"),
          a.said("Gift cards work, and a test payment went through."),
          a.turn({ at: "14:02", took: "21m 12s", computer: "acme-dev" }),
          a.message("They should pay for shipping too.", "Alex Kim"),
          a.said("One question before I change that."),
          a.turn({ model: ASTRA, at: "14:31", took: "18s", computer: "acme-dev" }),
          a.answered({ by: "Priya Shah", question: "Can a gift card also pay for shipping abroad?", choice: "Yes, to every country" }),
          a.working(3, "48s", [{ verb: "Running", text: "Checkout tests" }]),
        ],
        dock: [a.box({ used: "54k", share: 5, computer: "acme-dev", browser: false })],
      }),
      { address: "octomerge.dev/b/storefront/main/chat/8c1e7f2" },
    ),
    "shot",
    { tall: 818, slim: 581 },
  );

/* ---- How it works */

/** The computers somebody has connected. */
const setup = () =>
  picture(
    "The computers in Settings, all of them ready: a MacBook, a server, a computer with two GPUs and a Mac mini, each with how many agents run on it and how busy it is.",
    a.framed(
      `<div class="app">${screens.settingsList("Workers")}${screens.workers([
        { name: "macbook", host: "sams-macbook-pro.local", system: "darwin arm64", agents: 1, commands: 1, load: [18, 52, 61] },
        { name: "hetzner-vps", host: "hetzner-vps", system: "linux x64", agents: 3, commands: 5, load: [42, 50, 35] },
        { name: "gpu-box", host: "gpu-box", system: "linux x64", agents: 1, commands: 2, load: [71, 38, 44] },
        { name: "mac-mini", host: "mac-mini.local", system: "darwin arm64", agents: 1, commands: 2, load: [14, 38, 56] },
      ])}</div>`,
    ),
    "shot shot--settings",
  );

/** A change on one computer, and the same change on another, before anybody commits it. */
const files = () => {
  const changed = ['<span class="t-bad"> M</span> src/middleware/rate-limit.ts', '<span class="t-bad"> M</span> src/server.ts', '<span class="t-bad">??</span> src/middleware/rate-limit.test.ts'];
  const server = a.prompt("sam@hetzner-vps", "storefront"), laptop = a.zsh("sam@macbook", "storefront");
  return picture(
    "Two terminals. On the server hetzner-vps git lists two changed files and a new one that nobody has committed. On the macbook git lists the same three, and shows the change in one of them.",
    `${a.terminal("hetzner-vps: bash", [`${server} <span class="t-v">git status --short</span>`, ...changed, `${server} <span class="t-c"></span>`])}${a.terminal("macbook: zsh", [
      `${laptop} <span class="t-v">git status --short</span>`,
      ...changed,
      `${laptop} <span class="t-v">git diff src/server.ts</span>`,
      '<span class="t-p">@@ -14,2 +14,3 @@</span>',
      ' app.use("*", logger());',
      '<span class="t-ok">+app.use("/v1/*", rateLimit({ perMinute: 100 }));</span>',
      ' app.route("/v1", api);',
      `${laptop} <span class="t-c"></span>`,
    ])}`,
    "shells",
  );
};

/** What two sub-agents did on branches of their own, merged back. */
const branches = () =>
  picture(
    "The history of the branch main in the app. A load test and a review, each done by a sub-agent on a branch of its own, are merged back into it. In the list the two sub-agents stand under their chat, done.",
    a.framed(
      a.app({
        side: a.sidebar({
          rows: CHATS.map((chat): a.Row => (chat.name === LIMITER ? { state: "done", name: LIMITER, age: "4m", under: [{ state: "done", name: "Review the limiter" }, { state: "done", name: "Load-test 429 handling" }] } : chat)),
        }),
        top: a.branchHead({ branch: "main", project: "storefront · github.com", chats: 5 }),
        screen: screens.history([
          { hash: "4c1d9e2", parents: ["b7704af", "e02f6c8"], subject: "Merge branch 'review/rate-limit'", by: "Sam Rivera", at: "01:31", branch: "main", here: true },
          { hash: "e02f6c8", parents: ["9a35d10"], subject: "Cap the burst size, round Retry-After up", by: "Sam Rivera", at: "01:12", branch: "review/rate-limit" },
          { hash: "b7704af", parents: ["51f0b3c", "d8e6a27"], subject: "Merge branch 'test/rate-limit-load'", by: "Sam Rivera", at: "00:47" },
          { hash: "d8e6a27", parents: ["9a35d10"], subject: "Add a load test for 429 responses", by: "Sam Rivera", at: "00:31", branch: "test/rate-limit-load" },
          { hash: "51f0b3c", parents: ["9a35d10"], subject: "Exempt /healthz from the limiter", by: "Sam Rivera", at: "6 Jan, 23:47" },
          { hash: "9a35d10", parents: ["2f6b81d"], subject: "Return 429 with Retry-After", by: "Sam Rivera", at: "6 Jan, 23:41" },
          { hash: "2f6b81d", parents: ["c40e7b5"], subject: "Add a rate limiter for the public API", by: "Sam Rivera", at: "6 Jan, 23:20" },
          { hash: "c40e7b5", parents: ["77d2c19"], subject: "Fix the flaky checkout test", by: "Sam Rivera", at: "6 Jan, 20:52" },
        ], "Up to date with main"),
      }),
      { address: "octomerge.dev/b/storefront/main/git" },
    ),
    "shot",
    { tall: 611, slim: 466 },
  );

const ASTRA: a.Model = { maker: "openai", name: "GPT 6.3 Astra", effort: "High", level: 3 };
/** Two models that don't agree at first. */
const models = () =>
  picture(
    "A chat in which Sam asks whether sign-ins should move to SQLite. The agent has Claude Opus and GPT Astra discuss it as sub-agents. Claude is for it, GPT objects that two servers can't share one file, and they agree on SQLite now and Postgres later.",
    a.framed(
      a.app({
        side: a.sidebar({
          rows: [
            { state: "done", name: "Sign-ins in SQLite?", age: "now", open: true, under: [{ state: "done", name: "For SQLite" }, { state: "done", name: "Against SQLite" }] },
            ...CHATS,
          ],
          mac: true,
        }),
        top: a.head({ title: "Sign-ins in SQLite?", branch: "main" }),
        log: [
          a.message("Should sign-ins move to SQLite? Let Claude and GPT discuss it until they agree."),
          a.steps("6m 12s", [
            { icon: "git-branch", verb: "Started sub-agent", code: "ask/claude", model: a.OPUS },
            { icon: "git-branch", verb: "Started sub-agent", code: "ask/gpt", model: ASTRA },
          ]),
          a.said(
            "<b>Claude</b> is for it: sign-ins are small, and SQLite keeps up with one server. <b>GPT</b> objects: two servers can't share one file, and the second one comes in spring.",
            "They agree on SQLite now, behind a <code>SessionStore</code> interface, and on Postgres for the second server.",
          ),
          a.turn({ at: "15:20", took: "6m 31s" }),
        ],
        dock: [a.box({ used: "38k", share: 4, button: "idle" })],
      }),
    ),
    "shot",
    { slim: 660 },
  );

const SOL: a.Model = { maker: "openai", name: "GPT 6.2 Sol", effort: "High", level: 3 };
/** What a chat and its sub-agents used. The costs are what the app's price table makes of the tokens. */
const usage = () =>
  picture(
    "What the chat Rate limit the public API used, as the app shows it: an estimated 1 dollar 85 for 2.1 million tokens. The main agent took 1 dollar 30, the review 20 cents and the load test 35 cents.",
    screens.usage({
      title: LIMITER,
      place: ["storefront", "main"],
      total: { cost: "$1.85", tokens: "2.1M", steps: 96, share: 70, own: "$1.30", subs: "$0.55" },
      figures: [
        ["Processed tokens", "2.1M"],
        ["Cached input", "1.9M", "94% hit"],
        ["Uncached input", "132k"],
        ["Output tokens", "36k"],
        ["Cache savings", '<span class="app-ok">$6.58</span>'],
      ],
      agents: [
        { name: LIMITER, model: a.OPUS, steps: 58, cache: 95, tokens: "1.4M", cost: "$1.30" },
        { name: "Review the limiter", model: SOL, steps: 21, cache: 90, tokens: "389k", cost: "$0.20" },
        { name: "Load-test 429 handling", model: a.OPUS, steps: 17, cache: 91, tokens: "280k", cost: "$0.35" },
      ],
    }),
  );

/* ---- Your agents */

/** A computer in Settings that runs the agents somebody brings, each signed in there. */
const yourAgents = () =>
  picture(
    "Your agents in Settings. On the macbook, which runs Octomerge Connect, Claude Code is signed in with Claude, Codex with ChatGPT and Antigravity with Google, each with its models.",
    a.framed(
      `<div class="app">${screens.settingsList("Your agents")}${screens.hosts({
        name: "macbook",
        system: "macOS arm64",
        checked: "1 minute ago",
        agents: [
          { model: { maker: "claude" }, name: "Claude Code", version: "2.1.354", account: "Claude", models: "Opus 5.6, Sonnet 5.6" },
          { model: { maker: "openai" }, name: "Codex", version: "0.177.3", account: "ChatGPT", models: "GPT 6.2 Sol, GPT 6.3 Astra" },
          { model: { maker: "gemini" }, name: "Antigravity", version: "1.5.16", account: "Google", models: "Gemini 4 Carbon, Gemini 4 Neon" },
        ],
      })}</div>`,
    ),
    "shot shot--settings",
  );

const CODEX: a.Model = { maker: "openai", name: "Codex · GPT 6.2 Sol", effort: "Medium", level: 2 };
/** A chat with Codex that goes on from the one Claude Code ran. */
const limit = () =>
  picture(
    "A new chat with Codex. The message says: go on with, and mentions the chat Retry failed webhooks, which Claude Code ran. Codex reads that chat, finds that the 24-hour limit has no test yet, and writes it.",
    a.framed(
      a.app({
        side: a.sidebar({ rows: [{ state: "running", name: "Finish the webhook retries", age: "now", open: true }, ...CHATS], mac: true }),
        top: a.head({ title: "Finish the webhook retries", branch: "…/412-retry-failed-webhooks", diff: [137, 4] }),
        log: [
          a.message("Go on with", undefined, a.mention("Retry failed webhooks", "S")),
          a.steps("21s", [
            {
              icon: "terminal",
              verb: "Ran",
              code: "otti conversation overview 9d41c7e",
              output: '## User\nSend failed webhooks again until they arrive.\n\n## Agent response\nEach webhook is sent again, up to 8 times. <mark>The <span class="nobr">24-hour</span> limit has no test yet.</mark>',
            },
          ]),
          a.said('The retries work. I write the test for the <span class="nobr">24-hour</span> limit.'),
          a.working(1, "38s", [{ icon: "code-xml", verb: "Edited", code: "src/webhooks/retry.test.ts", diff: [41, 0], about: ["1s"] }]),
        ],
        dock: [a.box({ used: "19k", share: 2, model: CODEX })],
      }),
    ),
    "shot",
    { slim: 660 },
  );

/** The pictures by name, drawn once when web starts. */
export const drawPictures = () => ({
  stage: stage(),
  "read-chat": readChat(),
  "prompt-chat": promptChat(),
  "read-in-project": readInProject(),
  "give-access": giveAccess(),
  "mention-chat": mentionChat(),
  issue: issue(),
  "team-chat": teamChat(),
  setup: setup(),
  files: files(),
  branches: branches(),
  models: models(),
  usage: usage(),
  computers: computers(),
  "agents-menu": agentsMenu(),
  "your-agents": yourAgents(),
  limit: limit(),
});
