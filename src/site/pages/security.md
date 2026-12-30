---
title: Security at Octomerge
description: Who can use a computer you connect, what an agent can do there, what Octomerge stores and where, and what happens if Octomerge stops.
---

# Security

Agents in Octomerge run commands on the computers you connect. Octomerge has no security certification, such as SOC 2 or ISO 27001, and nobody outside has audited it.

## Who can use a connected computer

You and your agents. The computer connects out to Octomerge, so you don't open a port. Anyone who can sign in as you can use it too, so protect your Google, Apple or GitHub account.

Teammates can read the chats you share, your drafts in them included, and can't start one on your computer. If you give one of them [prompt access](https://docs.octomerge.dev/platform/teams#prompt-access) to a chat, its agent works for them as it does for you, with your secrets and your other computers within reach. Give it only to someone you would let use your keyboard.

What they copy meanwhile, such as a secret, they keep when their access ends. The Octomerge key of that chat's agent stops working then. A key they copied from another agent on that computer works until you sign the computer out, but nobody can approve anything with it.

Octomerge is run by one person, Richard Samuelson, with the help of AI agents. Nothing is end-to-end encrypted, so they can read what is stored on the servers, your chats and files included. Your agents' commands pass through the servers too, so whoever controls the servers could run something on your computer.

## What an agent can do there

You connect a computer with a program called the worker. Agents work as the account you start it with, so they can read, change and delete whatever that account can. Octomerge doesn't ask you before each command, and puts no sandbox around the agents. To limit them, start the worker as a user of its own, [in a container](https://docs.octomerge.dev/get-started/worker-container) or in a virtual machine. If you connect a [browser](https://docs.octomerge.dev/get-started/browser) too, agents can use every site you're signed in to in its own Chrome profile.

A worker keeps a copy of all your projects, and commands there get your secrets. A computer connected as a [remote](https://docs.octomerge.dev/get-started/add-remote) keeps no copy, and gets no secrets unless you allow it.

## A team's own workers

A team can have workers of its own, on computers that an admin connects. The chats there belong to the team: everyone in it can read them and write in them, and each message shows who wrote it.

Everyone in the team can do on that computer what the worker's account can. They could also cause each other model costs, or commit in each other's name. So use it only with people you trust, on a computer that holds nothing private.

Agents there get the team's secrets and Git access, never a member's own. Anyone in the team can have an agent print them.

Someone who leaves the team loses access within a minute. What they copied, they keep, and what they left running goes on. The team's page tells its admins what to replace.

## What needs your approval

Before a new API key, another computer or another person gets lasting access, Octomerge asks for your passkey, or for a code it sends to your email. An agent can't approve its own request. It waits for you, and you decide, also on your phone. It also waits when it wants to add a model connection or an MCP server, or point one to another address.

Once you add a passkey, only the passkey counts. Add one if your agents use a browser where your mailbox is open, because they could read the code there. If you lose your passkey, a code by email removes it after 24 hours. You hear of that at once and can stop it.

On your account's first day, and for your first computer, you aren't asked about what you do yourself in the browser, unless you already have a passkey. Adding a passkey or another way to sign in always asks.

## What a published chat shows

Anyone with its link reads it without signing in: the messages, the commands and their output, the pictures the agent saw, the files it links, its sub-agents, and everything added later, until you unpublish it. It leaves out your instructions for agents, the names of your computers, and the code of its branch unless you turn that on. What you wrote and what the agent printed stays readable.

## What is stored, and where

Octomerge's servers keep your projects' files and Git history, changes you haven't committed, your chats with the output of their commands and a copy of each file up to 25 MB they link or attach, your instructions and notes, and the names of your computers. They stay until you delete them. Only the copies of files can go earlier, once yours pass 5 GB. Backups usually hold deleted data for 8 more days, and your name and email address for up to 30.

The servers and the storage are rented from Hetzner, in Finland and Germany. Traffic passes through Cloudflare. Error reports go to Sentry in the United States, without your text or files. What an agent reads also goes to the company behind its model, such as Anthropic or OpenAI.

Octomerge never stores:

- the sign-ins of Claude Code, Codex and Antigravity, which stay on your computer
- your password at Google, Apple or GitHub
- your card number, which goes to the payment company Polar

Files that Git ignores, such as `.env`, stay on your computer, unless an agent prints one in a chat or saves a copy with the chat's files.

## Secrets

Keys and tokens you save are encrypted. The servers can decrypt them, because they hand the values to your agents' commands. A secret in your account goes to every command on your workers, and a project's secret only to that project's.

When a command prints a secret of 12 characters or more, the chat shows `[redacted]` instead. In your own chats, only you see the full output, under **Commands**. That holds after you change or delete the secret too, because Octomerge keeps a fingerprint of it until you delete your account. The value can't be read back from the fingerprint.

An agent can turn this off for a result it reads. Everyone who can read the chat then sees the secret, so save only what the work needs.

## Disconnecting a computer, and deleting your account

**Shut down or remove…** in **Settings → Workers** disconnects a computer. It can also end its sign-in and delete its copy of your files.

**Settings → Delete account** deletes your account and everything in it within minutes, apart from the backups. Your connected computers delete the files Octomerge keeps on them. One that's offline then keeps them. The record of a plan you paid for stays.

## What you can read yourself

Every Octomerge program that runs on your computer is [open source](https://github.com/octomergehq) under the MIT License, and so is the web app. The server isn't. The programs update themselves, and you can turn that off for a worker.

## Reporting a problem

Send a security problem to contact@octomerge.dev and leave it out of public issues. There is no reward programme and no promised reply time.

## If Octomerge stops

If Richard ever stops Octomerge, he gives 90 days' notice and publishes the server's source code, so that your team can keep running it. Nobody else runs Octomerge, so the promise depends on him.
