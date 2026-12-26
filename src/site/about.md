---
title: Why I built Octomerge
description: Richard Samuelson is the developer behind Octomerge. Why he built it, what he believes about coding agents, and what Octomerge leaves alone.
author: Richard Samuelson
# His portrait goes here when he sends it (upright, 4 : 5, a JPEG of 736 x 920 px under 200 KB):
#   portrait:
#     src: about/richard-samuelson.jpg
#     alt: Richard Samuelson
# Until then the page shows his initials in its place.
links:
  - { label: GitHub, href: "https://github.com/ricsam" }
  - { label: X, href: "https://x.com/richie_rho" }
  - { label: LinkedIn, href: "https://www.linkedin.com/in/richard-samuelson-30013960" }
  - { label: The blog, href: /blog }
  - { label: RSS, href: /blog/rss.xml }
---

I'm Richard Samuelson, the developer behind Octomerge. As a tech lead I work on many projects in parallel and dig
into what my team is working on, and that is where I learned how a team wants to use coding agents. Octomerge is
what I built from that, and every problem on [its front page](/) was mine first.

Most of them began with my laptop. My agents sat on it, waiting for me to come back. What I had done there wasn't
on my other computer. And when I wanted twenty agents on one Docker job, it didn't have the memory.

Others came from the agents themselves. I ran Codex and Claude Code in the same project and had no way to make
them talk to each other. My sessions were spread over three agents, and when one ran out of usage, the next
couldn't see what it had done. Their browser was no better: one in the cloud got blocked by the sites I needed it
for, and when an agent reached a login, I was somewhere else.

The rest came with the team. Digging into what my colleagues were working on, I wanted to see what they had done
with their agents, so that I could help them, teach them to prompt better, and carry on an investigation where one
of them had stopped. A pull request showed me none of that. What I got was sessions pasted into Slack. And every
session cost money that nothing tied to the work it had done.

None of this was the agents' fault. They had got good. Everything around them had stayed where it was: one laptop,
every agent on its own, one person, no record.

> So I didn't build another agent. I built what goes around one.

It takes a cloud workspace to use today's models to the fullest. Octomerge is that workspace.

## What I believe

Each of those problems left me with a conviction, and Octomerge is built on them.

The laptop taught me that **today's models can do more than one machine lets them.** One agent on one laptop,
waiting for me to come back, is a fraction of it. Give agents a large task, a few machines and a second model to
check the work, and they keep going for days. A laptop was never made for hundreds of parallel branches.

It also showed me that **agents should work where the work is.** My code, my tools, my GPUs and my credentials are
on my machines. An agent in somebody else's sandbox starts by rebuilding all of that, and never quite finishes. So
in Octomerge an agent works on a machine you connect, as the account you give it. And **you bring your own**: your
machines, your model accounts, the coding agents you already pay for. Octomerge sells no compute and no tokens, so
it has no reason to keep you on any of them.

Two agents that couldn't talk to each other convinced me that **the model is a choice, made per message.** No model
is best at everything, and the best one changes every few months. So one writes the plan, another reviews it and a
cheaper one does the bulk work, all in one conversation, where each starts from what the others said and did.

From the team I learned that **the session is the record.** A diff says what changed. The session says what was
asked, what was tried and why it ended up this way. It should be kept, filed with its branch and its pull request,
and readable by the people you share it with.

And a blocked browser in the cloud taught me that **your browser is your identity.** The web lets you in because you
are you: your sign-ins, your connection. An agent should work in your own browser, and hand you the tab when a login
needs you, wherever you are.

Together they come down to one line: **Octomerge coordinates. You own execution and model access.** It is the
product's boundary, and it is on the pricing page, where I can't lose it.

## What Octomerge does, and what it leaves alone

That boundary took me two wrong turns to find.

Today Octomerge is responsible for a short list: the workspace and its conversations, the connection to your
machines, the same files on all of them, the coordination of agents and their sub-agents, and the record of what
they did.

The list was longer. First I rented out infrastructure with it: a server, a cluster, storage. I was building a
worse cloud next to a good idea, for people who already had machines. I took it out. Octomerge rents out no sandbox
and no server.

Then I built an issue board into it. It worked, and it wasn't Octomerge's job. You have a tracker, and you like it.
Octomerge takes a link from it and reports back to it. I took the board out too.

What is left is the part nobody else was doing.

## How I work

As the sole developer, I am building Octomerge using Octomerge, so none of this is theory to me. I give agents
large, connected tasks, not small ones, and let them work for days. A task is large enough when it has one outcome
I can name in a sentence, needs design decisions only I can make, takes many changes that depend on each other, and
can be proved on a running deployment. The agents work on my own servers, day and night. One model writes a change;
another tests it by hand, on a deployment of its own. Each sub-agent works on its own branch and merges back with
ordinary git. Every commit in the repository links to the session that wrote it, so each change says where it came
from.

In November 2026 that came to more than 3,000 commits and more than 950 merged pull requests across 22 projects, by
one developer. Octomerge itself shipped in about 28 production releases a week, without stopping running agents. I
don't offer the numbers as a target. They are what this way of working makes possible.

## If these are your problems too

[Start with one machine.](/) The laptop you're on is enough.

And if something is wrong or missing, tell me through the [contact form](/contact). I read all of it. There is
nobody else to.

**Richard Samuelson**\
December 2026
