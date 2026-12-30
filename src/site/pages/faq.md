---
title: Questions about Octomerge
description: Whether your code goes through Octomerge's servers, where your sign-ins stay, what a teammate can do on your computer, what is free, and what happens if Octomerge stops.
---

# Questions

## Does my code go through Octomerge's servers?

Yes. They keep a copy of your projects, your chats and the files your chats link. That way your computers have the same files, you can open what an agent made while its computer is off, and your team can read what you share. Files that Git ignores, such as `.env`, stay on your computer.

## Is my code used to train AI models?

Octomerge doesn't train models. What your agents send to Anthropic, OpenAI or another company falls under your own agreement with that company. The AI agents that help Richard run Octomerge may see your data too, for example when they look into a problem. Training is turned off on their accounts.

## Where do my Claude Code and Codex sign-ins stay?

On your computer. Octomerge Connect, the open-source program that brings both agents into your chats, never reads, copies or sends a sign-in.

## Can a teammate run things on my computer?

Only if you give them prompt access to one of your chats, for as long as you choose. Its agent then works for them as it does for you, with your computers, your secrets and your browser within reach. So pick someone you trust. Everyone else can only read what you share.

## Can several of us use the same server?

Yes. Your team can connect it as a computer of its own, and everyone works in the same chats there. [How to set it up](https://docs.octomerge.dev/platform/team-workers)

Or each of you connects a Linux server from a user account of your own on it, so your files, secrets and sign-ins stay apart. [How to set it up](https://docs.octomerge.dev/get-started/shared-server)

## Why not just Claude Code on a server?

That works, and if you work alone it may be all you need. With Octomerge your team can read the chats you share, beside your pull requests, and your files are the same on several computers. Each command goes through Octomerge's servers, so many small steps take longer than on the server itself.

## Is it open source?

Every Octomerge program that runs on your computer is, and so is the web app, [under the MIT License](https://github.com/octomergehq). The server isn't.

## How is this different from Raycast Agents, T3 Code or Orca?

They are free apps, and what you do alone in them stays on your own computer. Octomerge keeps your projects and chats on its servers too, so your team can read a shared chat at any time, beside its pull request, and your files are the same on all your computers. If you want everything to stay on your own computer, one of those apps suits you better.

## Do my agents keep working when my laptop is off?

Yes, if they run on a computer that stays on, such as a server. Sign in to Claude Code or Codex there too. An agent on the laptop itself stops with it, and you continue the chat when the laptop is back.

<!-- if billing -->
## What is free, and what does a team pay?

One person pays nothing, for {free agents} agents at once and {free storage} of storage. A team shares up to {free chats} chats at a time for free. To share more, or a whole branch or project, it pays {team price}. You bring the computers and the models yourself.
<!-- end if -->

## Can I run it on my own servers?

Yes, with Enterprise, by contract. It runs in your own Kubernetes cluster.

## What happens to my work if Octomerge stops?

You get 90 days' notice, and Richard publishes the server's source code so that your team can keep running it. Your code is on your own computers as ordinary Git checkouts, and the command line, `otti`, can print your chats as text.

## Which computers does it run on?

macOS and Linux, and Windows through WSL, the Linux that Windows 10 and 11 include. You follow your chats in any browser, also on your phone, or in the desktop app.

## Who makes it?

Richard Samuelson, using Octomerge itself. [Why he built it](/about)
