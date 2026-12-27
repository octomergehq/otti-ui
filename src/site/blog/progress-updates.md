---
title: "Hearing from your agents while they work"
description: Claude can write you a short note between tool calls, and Octomerge shows it in the session. Over 18 hours of my agents' work it wrote one in 2% of its steps; a section in AGENTS.md and a reminder when an agent goes quiet change that, and the prompt at the end sets up both.
date: 2026-12-27
author: Richard Samuelson
tags: [guide, agents]
---

I follow my agents' sessions, often on my phone. On a long task I would see one line at the start, then tool call
after tool call, and a report at the end. The newest Claude models are meant to write short notes between tool
calls, saying what they just found and what they do next. So I asked one of my agents whether those notes were
getting lost on their way into Octomerge.

They weren't. The agent that found out wrote me one line at the start, then made 108 tool calls without another
word.

## The notes get through

Anthropic calls them progress updates. A model writes at most one before each tool call, as a thinking block, and
by default the API sends those blocks back empty. With the display setting `updates`, which is in beta, the
reasoning stays hidden and each update comes back as a sentence or two.

Open LLM Router asks for them on every Claude request Octomerge sends it. The models that write updates are the
newest ones, such as Claude Opus 5.6, Sonnet 5.6 and Fable 5.2. If your connection lists only older models, add
these in its settings. Each update shows in the session as the agent's own text, between its tool calls rather than
folded away with them, while it works and afterwards. Showing them changes nothing in what Claude gets back on its
next step.

Opus 5.6 and Sonnet 5.6 write most short updates as ordinary text, which shows on any connection. Only their longer
updates come as thinking blocks, and an Anthropic API key connection doesn't ask Anthropic to fill those in. With
these models you see most of their notes whatever the connection, and what's left is getting Claude to write them:
Anthropic notes that Opus 5.6 can start calling tools before it tells you its plan, and that Sonnet 5.6 can make
many tool calls before it says anything.

## Two percent

The router logs every Claude response it passes on. Over 18 hours on 18 and 19 December 2026, before Opus 5.6 and
Sonnet 5.6 came out, my agents worked in about 70 sessions:

- Claude called a tool in 5,882 steps.
- 110 of those steps came with a progress update: 2%.
- 242 came with a sentence of ordinary text: 4%.
- 5,530 gave me nothing to read: 94%.

The longest silence lasted 259 steps. Fable 5.2 wrote no update at all in 418.

## Nothing asked for them

Anthropic's guides for these models explain most of it. They write fewer updates at higher effort and in long
chains of tool calls, and Fable 5.2 sometimes makes its first tool call without saying what it's about to do. My
agents run at the highest effort, on long tasks. The models do follow an instruction to write updates, and mine had
only a vague one in my account instructions: "Keep me informed of progress". It changed nothing between tool calls.

## Ask for them

Anthropic tested a few sentences for this. With one that asks for a line before the first tool call and a recap at
the end, Fable 5.2 wrote a message before its first tool call in every run. Another, "Every few tool calls, give the
user a one-line update on where things stand.", cut most of the long silences.

This section for AGENTS.md is built from them, with one point added for Octomerge:

```markdown
## Progress updates

I follow your work in the session, and your updates are how I keep up.

- Before your first tool call, say in a line what you're about to do.
- Every few tool calls, give me a one-line update on where things stand: what you found or finished, and what you're doing next.
- Write each update in the same message as your next tool call. A message without a tool call ends your turn, and the work stops there.
- Close with a short recap that stands on its own (what you found, what you did and what's next), so the last message alone gives me the full picture.
```

The added point is the third. In Octomerge a message without a tool call ends the agent's turn, and Anthropic notes
that Opus 5.5 sometimes ends a turn with a status note. An update written beside the next tool call keeps the work
going.

## A reminder when an agent goes quiet

Anthropic's other measure belongs in the harness. Count the tool steps that give the user nothing to read, and after
several in a row, add one sentence after the latest tool results: "The user hasn't heard from you in a while: say in
a few words what you're doing, then continue." In Anthropic's tests that roughly halved the longest silent stretch,
at no noticeable cost.

Octomerge doesn't send that sentence itself, but a skill can. Its script runs in one of your sessions and looks at
your running sessions every 30 seconds. When an agent on Claude has worked for three minutes without writing
anything you can read, the script sends that session a message titled "Progress reminder", with a version of the
sentence. It sends one only while a tool call runs, so the agent reads it after that call's result, in the middle
of its turn, and a session that has finished is never woken. A session that stays quiet gets two reminders at
most. Sub-agents are left alone, since they report to the agent that started them.

In a test, an agent ran ten 20-second commands one after another, with the script set to one minute instead of
three. It sent three reminders, while steps 4, 7 and 10 were running. Each time, the agent wrote a line with its next
tool call and went on without answering the reminder: "Steps 1–6 are done and step 7 is running, so I'm waiting for
it to finish before steps 8–10." Once its turn had ended, nothing more was sent.

## What it costs

- **Output.** Claude writes more. For the opening line and the recap, Anthropic measured about a fifth more output
  per task on Fable 5.2, and about 10 percent on Opus 5.6 for a similar instruction.
- **Messages.** Each reminder stays in its session as a message from the session that runs the script.
- **A computer that stays on.** The script runs on the computer of the session that runs it. When that computer
  restarts, the session's agent is told and starts the script again.
- **One cache rewrite.** Every running session reads changed account instructions on its next step, which rewrites
  its prompt cache once. Set this up while your agents are between tasks.
- **Claude only.** Progress updates are Claude's, and the script reminds only sessions on Claude unless you start it
  with other options.

## Set it up

Paste this into a new session in Octomerge. It adds the section to your account instructions, installs the skill
and starts the script in that session. Keep that session: it runs the reminders, and you stop them by asking it to.

```text
Set up progress updates for my agents in Octomerge, from the three texts below.

1. Add the section in <section> to my account instructions ($OTTI_ROOT/AGENTS.md). Keep everything already in the file, and create the file if I don't have one. If it already says how you should keep me updated while you work, merge this into that part instead of adding a second section.
2. Create the account skill progress-reminders from <skill> and <script>, exactly as written, at $OTTI_ROOT/skills/progress-reminders/SKILL.md and $OTTI_ROOT/skills/progress-reminders/scripts/watch.mjs.
3. Follow the skill to start the watcher in this session.

Then show me the section as my AGENTS.md now has it, and tell me where the watcher runs.

<section>
## Progress updates

I follow your work in the session, and your updates are how I keep up.

- Before your first tool call, say in a line what you're about to do.
- Every few tool calls, give me a one-line update on where things stand: what you found or finished, and what you're doing next.
- Write each update in the same message as your next tool call. A message without a tool call ends your turn, and the work stops there.
- Close with a short recap that stands on its own (what you found, what you did and what's next), so the last message alone gives me the full picture.
</section>

<skill>
---
name: progress-reminders
description: Runs a watcher that reminds a working agent to say what it's doing when it has gone quiet for a few minutes. Use when asked to start, stop, restart or change the progress reminders, or when the watcher's command has ended.
---

# Progress reminders

`scripts/watch.mjs` looks at your running sessions every 30 seconds. When an agent on Claude has worked for 3
minutes, over at least two model steps, without writing anything you can read, it sends that session this message,
titled "Progress reminder":

> The user hasn't heard from you in a while. In the same message as your next tool call, say in a few words what
> you're doing, then carry on. This is an automatic reminder: don't reply to its sender.

It sends one only while a tool call is running, so the agent reads it after that call's result, inside its turn,
and a session whose turn has ended is never woken. A session that stays quiet gets at most two in a row. It leaves
alone sub-agents (they report to the agent that started them), sessions that are waiting or run on Claude Code, and
the session it runs in.

## Start it

Run one watcher only. If `otti ps list` shows a command running `watch.mjs`, tell the user where it runs instead of
starting another.

Start it from this session as a command that keeps running, with the shell tool's `nowait: true` and
`wakeOnExit: true`:

    node "$OTTI_ROOT/skills/progress-reminders/scripts/watch.mjs"

If `node` isn't found, use `bun`. If neither is, use the full path of the Bun or Node.js on the computer, such as
`~/.bun/bin/bun`. The first line it prints says what it watches. Tell the user that it runs in this session, on the
computer this session runs on, and keeps running after your turn ends.

## When it ends

You're woken when the command ends. If the computer it runs on stopped or restarted, start it again. If it exited
with an error, read the end of its output, then fix the cause or tell the user. Don't start it again after the user
stopped it.

## Stop or change it

Stop it with shell_cancel on its run. To change an option, stop it and start it again with the option:

- `--quiet <minutes>`: how long an agent may stay quiet (3).
- `--max <n>`: reminders in a row to a session that stays quiet (2).
- `--every <seconds>`: how often it looks (30).
- `--models <regex>`: the model IDs it reminds (`claude(?!-code)`: Claude, not Claude Code; `.` for every model).
- `--session <id>`: watch only this session, sub-agents included; repeat it for more.
- `--dry-run` logs what it would send and sends nothing; `--verbose` logs every check.
</skill>

<script>
// Progress reminders for Octomerge: when an agent in one of your sessions has worked for a while
// without a word to you, send it a short reminder to say what it's doing. Runs until stopped.
// Needs Node.js 18+ or Bun, and the `otti` command every agent's shell has.
import { execFile } from "node:child_process";

const opts = { quiet: "3", max: "2", every: "30", models: "claude(?!-code)", session: [], dryRun: false, verbose: false };
for (let i = 2; i < process.argv.length; i++) {
  const flag = process.argv[i], value = process.argv[i + 1];
  if (flag === "--dry-run") opts.dryRun = true;
  else if (flag === "--verbose") opts.verbose = true;
  else if (flag === "--session" && value) opts.session.push(process.argv[++i]);
  else if (["--quiet", "--max", "--every", "--models"].includes(flag) && value) opts[flag.slice(2)] = process.argv[++i];
  else { console.error(`Unknown option: ${flag}`); process.exit(2); }
}
const QUIET_MS = Number(opts.quiet) * 60_000, MAX = Number(opts.max), EVERY_MS = Number(opts.every) * 1000;
const MODELS = new RegExp(opts.models, "i"), SELF = process.env.OTTI_SESSION_ID;
const REMINDER = "The user hasn't heard from you in a while. In the same message as your next tool call, " +
  "say in a few words what you're doing, then carry on. This is an automatic reminder: don't reply to its sender.";

const otti = (args) => new Promise((resolve, reject) =>
  execFile("otti", args, { maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    error ? reject(new Error(`${stderr || error.message}`.trim().split("\n")[0])) : resolve(stdout)));
const json = async (...args) => JSON.parse(await otti(["--json", ...args]));
const log = (line) => console.log(`${new Date().toISOString()} ${line}`);
const time = (value) => (value ? Date.parse(value) || 0 : 0);

// Per working session: when it was first seen working, its latest model step, when its agent last wrote
// something the user can read, the reminders since then, and the model steps since it went quiet.
const watched = new Map();

async function runningSessions() {
  if (opts.session.length) return opts.session;
  const recent = await json("sessions", "recent", "--limit", "50");
  return recent.filter((s) => s.runState === "running" && s.id !== SELF).map((s) => s.id);
}

async function check(id) {
  const status = await json("session", "status", id);
  const note = (line) => { if (opts.verbose) log(`${id}: ${line}`); };
  // A session that stops working starts a new quiet stretch when it works again.
  if ((status.runStatus ?? status.status) !== "running") return watched.delete(id), note("not running");
  if (status.wait) return watched.delete(id), note("waiting");
  // Sub-agents report to the agent that started them.
  const stop = status.choices?.stop;
  if (!opts.session.length && (stop?.parent || (stop?.rootSessionId && stop.rootSessionId !== id))) return note("a sub-agent");
  if (!MODELS.test(status.model?.id ?? "")) return note(`model ${status.model?.id}`);
  let w = watched.get(id);
  if (!w) watched.set(id, (w = { activeSince: Date.now(), step: null, lastText: 0, reminders: 0, remindedAt: 0, since: 0, steps: new Set() }));
  const step = status.progress?.model;
  if (step?.nodeId !== w.step) {
    w.step = step?.nodeId;
    const last = await json("conversation", id, "--last").catch(() => null);
    w.lastText = time(last?.message?.timestamp);
  }
  if (w.lastText > w.remindedAt) w.reminders = 0;
  const since = Math.max(w.activeSince, w.lastText, w.remindedAt);
  if (since !== w.since) { w.since = since; w.steps.clear(); }
  if (step?.nodeId && time(step.at) > since) w.steps.add(step.nodeId);
  const quiet = Date.now() - since;
  note(`quiet ${Math.round(quiet / 1000)} s, ${w.steps.size} steps, ${w.reminders} reminders, ${status.execution?.phase}`);
  // Sent while a tool call runs, a reminder arrives after that call's result, inside the agent's turn,
  // and never wakes a session whose turn has ended.
  if (status.execution?.phase !== "tool" || quiet < QUIET_MS || w.steps.size < 2 || w.reminders >= MAX) return;
  w.reminders++;
  w.remindedAt = Date.now();
  const what = `${id} (${status.summary ?? "untitled"}), quiet for ${Math.round(quiet / 60_000)} min`;
  if (opts.dryRun) return log(`would remind ${what}`);
  const receipt = await otti(["session", "prompt", "--kind", "direction", "--sender", "Progress reminder", id, REMINDER]);
  log(`reminded ${what}: ${receipt.trim().split("\n")[0]}`);
}

log(`Watching ${opts.session.length ? opts.session.join(", ") : "your running sessions"} every ${opts.every} s: ` +
  `a reminder after ${opts.quiet} min without a word, at most ${MAX} in a row, for models matching /${opts.models}/i` +
  `${opts.dryRun ? " (dry run)" : ""}.`);
let failures = 0;
for (;;) {
  try {
    const ids = await runningSessions();
    for (const id of ids) await check(id).catch((error) => log(`${id}: ${error.message}`));
    for (const id of watched.keys()) if (!ids.includes(id)) watched.delete(id);
    failures = 0;
  } catch (error) {
    log(`Couldn't list sessions: ${error.message}`);
    if (++failures >= 10) process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
}
</script>
```
