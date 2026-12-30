---
title: "Hearing from your agents while they work"
description: Claude can write you a short note between tool calls, and Octomerge shows it in the chat. My agents rarely wrote one, and longer ones arrived rewritten by another model, without their pictures. A section in AGENTS.md and a reminder when an agent goes quiet change both, and the prompt at the end sets them up.
date: 2026-12-27
author: Richard Samuelson
tags: [agents]
---

I follow my agents' chats, often on my phone. On a long task I would see one line at the start, then tool call
after tool call, and a report at the end. The newest Claude models are meant to write short notes between tool
calls, saying what they just found and what they do next. So I asked one of my agents whether those notes were
getting lost on their way into Octomerge.

They weren't. The agent that found out wrote me one line at the start, then made 108 tool calls without another
word.

## The notes get through

Anthropic calls them progress updates. A model writes at most one before each tool call, as a thinking block, and
by default the API sends those blocks back empty. With the display setting `updates`, which is in beta, the
reasoning stays hidden and each update comes back as a sentence or two: a summary, which another model writes.

Open LLM Router asks for them on every Claude request Octomerge sends it. The models that write updates are the
newest ones, such as Claude Opus 5.6, Sonnet 5.6 and Fable 5.2. If your connection lists only older models, add
these in its settings. Each update shows in the chat like the agent's other text, between its tool calls rather than
folded away with them, while it works and afterwards. Showing them changes nothing in what Claude gets back on its
next step.

Opus 5.6 and Sonnet 5.6 write short updates as ordinary text, which shows on any connection. Only their longer
updates come as thinking blocks, and an Anthropic API key connection asks Anthropic to fill those in too. With these
models you see their notes on either connection, the longer ones as a summary. What's left is getting Claude to write
them, and to keep them short. Anthropic notes that Opus 5.6 can start calling tools before it tells you its plan, and
that Sonnet 5.6 can make many tool calls before it says anything.

## Two percent

The router logs every Claude response it passes on. Over 18 hours on 18 and 19 December 2026, before Opus 5.6 and
Sonnet 5.6 came out, my agents worked in about 70 chats, counting sub-agents:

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

## Long notes arrive rewritten

One of my agents asked me to choose between three designs. The pictures were in its message above, it said. I saw no
picture, only two sentences.

Anthropic does this on purpose. When Claude writes more than a sentence or two beside a tool call, the API doesn't
return that text, only the summary. In my tests the limit was 200 characters. From there on, pictures, links, lists,
tables and code were always gone, and now and then a fact was wrong. The agent isn't told: it gets its full text back
on its next step and goes on as if I had read it.

It wasn't rare. In a week of my chats, 4,097 of 15,518 texts beside a tool call were rewritten, 26%.

Short notes arrive as Claude wrote them, and so do questions and the message that ends a turn. So an agent has to
keep its notes short and put everything else where it arrives whole.

## Ask for them

Anthropic tested a few sentences for this. With one that asks for a line before the first tool call and a recap at
the end, Fable 5.2 wrote a message before its first tool call in every run. Another, "Every few tool calls, give the
user a one-line update on where things stand.", cut most of the long silences.

This section for AGENTS.md is built from them, and it keeps each note short enough to arrive as written:

```markdown
## Progress updates

I follow your work in the chat, and your updates are how I keep up.

- Before your first tool call, say in a line what you're about to do.
- Every few tool calls, give me an update beside your next tool call: one short sentence of at most 15 words, with one fact and what you do next. For example: "The import fails on empty dates, so I'm fixing the parser."
- Never write a second sentence or more words than that beside a tool call. What else you found belongs in your last message. If you're a Claude model, I would get a summary that another model writes instead of your text: without pictures, links, lists, tables and code, and sometimes with wrong facts. Nothing tells you when that happens. This also holds in a chat that is already running, however long your earlier notes in it are.
- When I should get more while you work, such as an answer to my question, a table or pictures, write it to a Markdown file in $OTTI_ROOT/artifacts/$OTTI_SESSION_ID. Link the file in an update of at most 10 words, and carry on.
- What I have to decide goes into a question (ask_user_questions), together with the pictures or numbers it needs. It reaches me as you wrote it.
- A message without a tool call ends your turn, and the work stops there. Don't end it only to tell me something.
- Close with a short recap that stands on its own (what you found, what you did and what's next), so the last message alone gives me the full picture. It reaches me as you wrote it too.
```

Telling the agents about the 200 characters wasn't enough. In my own chats that brought the rewritten notes from 27% to
15%, and a rule to stay below that number didn't lower it further, because Claude can't count characters. It can keep
to one short sentence.

I tested the section with Claude Opus 5.6 at its highest effort, on tasks of about 20 to 45 steps. Of 152 notes,
none was rewritten. Without it, 172 of 300 were. When I asked something in the middle of the work, the agent
answered in a sentence, put the details in a file and carried on.

New chats follow the section from the start. Chats that are already running tend to keep the length of their earlier
notes until their context is compacted.

In Octomerge a message without a tool call ends the agent's turn, and Anthropic notes that Opus 5.5 sometimes ends a
turn with a status note. An update written beside the next tool call keeps the work going.

## A reminder when an agent goes quiet

Anthropic's other measure belongs in the harness. Count the tool steps that give the user nothing to read, and after
several in a row, add one sentence after the latest tool results: "The user hasn't heard from you in a while: say in
a few words what you're doing, then continue." In Anthropic's tests that roughly halved the longest silent stretch,
at no noticeable cost.

Octomerge doesn't send that sentence itself, but a skill can. Its script runs in one of your chats and looks at
your running chats every 30 seconds. When an agent on Claude has worked for three minutes without writing
anything you can read, the script sends that chat a message titled "Progress reminder", with a version of the
sentence. It sends one only while a tool call runs, so the agent reads it after that call's result, in the middle
of its turn, and a chat that has finished is never woken. A chat that stays quiet gets two reminders at
most. Sub-agents are left alone, since they report to the agent that started them.

In a test, an agent ran ten 20-second commands one after another, with the script set to one minute instead of
three. It sent three reminders, while steps 4, 7 and 10 were running. Each time, the agent wrote a line with its next
tool call and went on without answering the reminder: "Steps 1–6 are done and step 7 is running, so I'm waiting for
it to finish before steps 8–10." Once its turn had ended, nothing more was sent.

## What it costs

- **Output.** Claude writes more. For the opening line and the recap, Anthropic measured about a fifth more output
  per task on Fable 5.2, and about 10 percent on Opus 5.6 for a similar instruction.
- **Messages.** Each reminder stays in its chat as a message from the chat that runs the script.
- **A computer that stays on.** The script runs on the computer of the chat that runs it. When that computer
  restarts, the chat's agent is told and starts the script again.
- **One cache rewrite.** Every running chat reads changed account instructions on its next step, which rewrites
  its prompt cache once. Set this up while your agents are between tasks.
- **Claude only.** Progress updates are Claude's, and the script reminds only chats on Claude unless you start it
  with other options.

## Set it up

Paste this into a new chat in Octomerge. It adds the section to your account instructions, installs the skill
and starts the script in that chat. Keep that chat: it runs the reminders, and you stop them by asking it to.

```text
Set up progress updates for my agents in Octomerge, from the three texts below.

1. Add the section in <section> to my account instructions ($OTTI_ROOT/AGENTS.md). Keep everything already in the file, and create the file if I don't have one. If it already says how you should keep me updated while you work, merge this into that part instead of adding a second section.
2. Create the account skill progress-reminders from <skill> and <script>, exactly as written, at $OTTI_ROOT/skills/progress-reminders/SKILL.md and $OTTI_ROOT/skills/progress-reminders/scripts/watch.mjs.
3. Follow the skill to start the watcher in this chat.

Then show me the section as my AGENTS.md now has it, and tell me where the watcher runs.

<section>
## Progress updates

I follow your work in the chat, and your updates are how I keep up.

- Before your first tool call, say in a line what you're about to do.
- Every few tool calls, give me an update beside your next tool call: one short sentence of at most 15 words, with one fact and what you do next. For example: "The import fails on empty dates, so I'm fixing the parser."
- Never write a second sentence or more words than that beside a tool call. What else you found belongs in your last message. If you're a Claude model, I would get a summary that another model writes instead of your text: without pictures, links, lists, tables and code, and sometimes with wrong facts. Nothing tells you when that happens. This also holds in a chat that is already running, however long your earlier notes in it are.
- When I should get more while you work, such as an answer to my question, a table or pictures, write it to a Markdown file in $OTTI_ROOT/artifacts/$OTTI_SESSION_ID. Link the file in an update of at most 10 words, and carry on.
- What I have to decide goes into a question (ask_user_questions), together with the pictures or numbers it needs. It reaches me as you wrote it.
- A message without a tool call ends your turn, and the work stops there. Don't end it only to tell me something.
- Close with a short recap that stands on its own (what you found, what you did and what's next), so the last message alone gives me the full picture. It reaches me as you wrote it too.
</section>

<skill>
---
name: progress-reminders
description: Runs a watcher that reminds a working agent to say what it's doing when it has gone quiet for a few minutes. Use when asked to start, stop, restart or change the progress reminders, or when the watcher's command has ended.
---

# Progress reminders

`scripts/watch.mjs` looks at your running chats every 30 seconds. When an agent on Claude has worked for 3
minutes, over at least two model steps, without writing anything you can read, it sends that chat this message,
titled "Progress reminder":

> The user hasn't heard from you in a while. In the same message as your next tool call, say in a few words what
> you're doing, then carry on. This is an automatic reminder: don't reply to its sender.

It sends one only while a tool call is running, so the agent reads it after that call's result, inside its turn,
and a chat whose turn has ended is never woken. A chat that stays quiet gets at most two in a row. It leaves
alone sub-agents (they report to the agent that started them), chats that are waiting or run on Claude Code, and
the chat it runs in.

## Start it

Run one watcher only. If `otti ps list` shows a command running `watch.mjs`, tell the user where it runs instead of
starting another.

Start it from this chat as a command that keeps running, with the shell tool's `nowait: true` and
`wakeOnExit: true`:

    node "$OTTI_ROOT/skills/progress-reminders/scripts/watch.mjs"

If `node` isn't found, use `bun`. If neither is, use the full path of the Bun or Node.js on the computer, such as
`~/.bun/bin/bun`. The first line it prints says what it watches. Tell the user that it runs in this chat, on the
computer this chat runs on, and keeps running after your turn ends.

## When it ends

You're woken when the command ends. If the computer it runs on stopped or restarted, start it again. If it exited
with an error, read the end of its output, then fix the cause or tell the user. Don't start it again after the user
stopped it.

## Stop or change it

Stop it with shell_cancel on its run. To change an option, stop it and start it again with the option:

- `--quiet <minutes>`: how long an agent may stay quiet (3).
- `--max <n>`: reminders in a row to a chat that stays quiet (2).
- `--every <seconds>`: how often it looks (30).
- `--models <regex>`: the model IDs it reminds (`claude(?!-code)`: Claude, not Claude Code; `.` for every model).
- `--session <id>`: watch only this chat or sub-agent; repeat it for more.
- `--dry-run` logs what it would send and sends nothing; `--verbose` logs every check.
</skill>

<script>
// Progress reminders for Octomerge: when an agent in one of your chats has worked for a while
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

// Per working chat: when it was first seen working, its latest model step, when its agent last wrote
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
  // A chat that stops working starts a new quiet stretch when it works again.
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
  // and never wakes a chat whose turn has ended.
  if (status.execution?.phase !== "tool" || quiet < QUIET_MS || w.steps.size < 2 || w.reminders >= MAX) return;
  w.reminders++;
  w.remindedAt = Date.now();
  const what = `${id} (${status.summary ?? "untitled"}), quiet for ${Math.round(quiet / 60_000)} min`;
  if (opts.dryRun) return log(`would remind ${what}`);
  const receipt = await otti(["session", "prompt", "--kind", "direction", "--sender", "Progress reminder", id, REMINDER]);
  log(`reminded ${what}: ${receipt.trim().split("\n")[0]}`);
}

log(`Watching ${opts.session.length ? opts.session.join(", ") : "your running chats"} every ${opts.every} s: ` +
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
    log(`Couldn't list chats: ${error.message}`);
    if (++failures >= 10) process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
}
</script>
```
