---
title: Download Octomerge for Mac, Windows and Linux
description: The desktop app shows your chats in a window of its own, and connects your Mac or Linux computer with one click so that your agents can work there.
---

# Download Octomerge. *For Mac, Windows and Linux.*

The desktop app shows your chats in a window of its own, and tells you when one needs you. One click connects your Mac or Linux computer, so that your agents can work there and use your browser.

{download}

### Mac

macOS 13 or later. Open the .dmg and drag Octomerge to Applications.

### Windows

Windows 10 or later. The app shows your chats there. Agents that work on your projects need [WSL](https://docs.octomerge.dev/get-started/add-worker) or a server.

Windows warns about the installer, because it isn't signed yet. Choose **More info**, then **Run anyway**.

### Linux

Debian and Ubuntu take the .deb, Fedora, Arch and others the AppImage. Make the AppImage executable before you open it.

## Your download has started.

You find the file in your browser's downloads. If it isn't there, [download it again](/download).

### Open the file

- **Mac:** Drag Octomerge to Applications, and open it there.
- **Windows:** Windows warns about it, because it isn't signed yet. Choose **More info**, then **Run anyway**.
- **Windows .zip:** Unpack it, and open Octomerge in it. Windows warns about it, because it isn't signed yet. Choose **More info**, then **Run anyway**.
- **.deb:** Install Octomerge, then open it from your applications.
- **AppImage:** Allow it to run as a program, in its properties. Then open it.
- **.tar.gz:** Unpack it, and open `otti-desktop` in it.

### Sign in

The app opens your browser, where you approve the sign-in.

### Follow the setup

- **Mac and Linux:** It connects your coding agents and this computer. That takes about five minutes, plus the downloads.
- **Windows:** The app shows your chats. Agents need WSL or a server, and the setup says how to add one.

## What it needs

- **Git 2.42 or later,** for agents that work on your computer.
- **Google Chrome,** for agents that use your browser.
- **An account.** You sign in with Google, Apple or GitHub, in your own browser.

The app installs the rest, and updates itself. Installed from a .deb, a .tar.gz or the .zip for Windows, it tells you about a new version, and you install that yourself.

Its [code is open](https://github.com/octomergehq/otti-desktop), and every release has its [checksums](/download/otti-desktop/SHA256SUMS). [More in the manual](https://docs.octomerge.dev/get-started/desktop)

## A server needs no app. *One line sets it up.*

Paste the line into Claude Code or Codex on the server, and your agent connects it. Or run the two commands yourself.

{setup prompt}
