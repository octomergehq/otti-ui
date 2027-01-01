---
title: Run a worker on your laptop, home server, or Linux SSH box
description: Connect a Mac or Linux computer you already own, on the spot or over SSH, and keep it running as a background service.
checked: 2026-12-28
place: Your own computer or server
cost: Free
available: While it is on and awake
why: "Recommended to start with, and the quickest to set up: your Mac or Linux computer, or a server you already have."
---

A [worker](https://docs.octomerge.dev/get-started/add-worker) is a computer that runs your agents' commands and keeps a copy of your projects. Using hardware you already own costs nothing extra and gives agents direct access to your local tools, caches, GPUs, or LAN services.

- **Local Mac or Linux laptop/desktop:** fast to set up: you run the commands right on it and approve its sign-in in your browser. While agents work on it, the computer doesn't go to sleep by itself ([Keep the computer awake](https://docs.octomerge.dev/get-started/add-worker#keep-the-computer-awake)). Closing a laptop's lid still puts it to sleep, and its chats then pause until it wakes, as they do while it is offline — if you want agents running while your laptop is closed, consider an always-on [Hetzner Cloud VPS](/blog/guides/hetzner-vps-worker).
- **Home server or existing Linux SSH box:** stays awake continuously and authorizes cleanly over SSH with non-blocking two-step auth (`otti-worker auth start` / `finish`).

## Prerequisites

Every worker needs:

- **Bun 1.4+** (`bun --version`; `bun upgrade` updates it)
- **[Node.js](https://nodejs.org) 18+ with npm** (`node --version`)
- **`/usr/bin/git` 2.42+** (`/usr/bin/git --version` — Ubuntu 24.04, Debian 13+, or updated Xcode Command Line Tools on macOS; see [Connect a worker](https://docs.octomerge.dev/get-started/add-worker) for upgrading older Ubuntu/Debian Git)
- **Docker** *(optional)* — add your Linux user to the `docker` group (`sudo usermod -aG docker "$USER"`) or install Docker Desktop or OrbStack on macOS ([Docker](https://docs.octomerge.dev/get-started/add-worker#docker) says how agents find it).

For a Windows PC, see [Run a worker on Windows](https://docs.octomerge.dev/get-started/windows-worker).

## Option A: Connect this machine (local macOS or Linux)

The [desktop app](/download) connects a Mac or Linux computer with one click. These are the steps in a terminal.

### 1. Install the CLIs

If Bun is not installed yet, install it first (`curl -fsSL https://bun.sh/install | bash`), then install `otti-worker`, which runs the worker, and `otti`, which works with your account:

```bash
export PATH="$HOME/.bun/bin:$PATH"
bun install --global --backend=copyfile --exact \
  @octomerge/otti-worker @octomerge/otti \
  --registry https://npm.octomerge.dev
```

> [!NOTE]
> If `otti-worker` is not found in new terminals, add `export PATH="$HOME/.bun/bin:$PATH"` to `~/.zshrc` or `~/.bashrc`.

### 2. Sign in

Run `otti-worker auth` (or copy the paired `otti-worker auth --pair …` command from the **Add worker or remote** dialog, in a chat's worker menu or on **Settings → Workers**, or from onboarding's **Worker** step, to approve right there):

```bash
otti-worker auth
```

Approve the sign-in with **Full access** in your browser: the agents on this computer work with your whole account, its secrets included. If you already signed in on this machine with `otti auth login` using Full access, `otti-worker auth` reuses that credential immediately.

### 3. Start and verify

Start the worker once in your terminal to confirm it connects:

```bash
otti-worker start --label "$(hostname -s)" --description "My laptop"
```

Verify in another terminal (or in **Settings → Workers**):

```bash
otti account status --json
otti account workers list
```

### 4. Keep it running in the background

Stop the foreground test with **Ctrl+C**, then set the worker up as a background service, which starts it on login or boot and keeps it running. macOS does that with `launchd`, Linux with `systemd`:

- **macOS (`launchd`):** create `~/Library/LaunchAgents/dev.octomerge.worker.plist` and load it with `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.octomerge.worker.plist` — copy the full plist from [Run the worker as a service (macOS)](https://docs.octomerge.dev/get-started/worker-service#macos-launchd).
- **Linux (`systemd`):** save the unit from [Run the worker as a service (Linux)](https://docs.octomerge.dev/get-started/worker-service#linux-systemd) and enable it as described there, with root or without.

## Option B: Connect an existing Linux SSH server or home server

On Windows, run these steps in [WSL](https://docs.octomerge.dev/get-started/windows-worker#install-wsl-and-ubuntu).

### 1. Check prerequisites and install the CLIs over SSH

Check what the remote host already has:

```bash
SSH_HOST="user@home-server"
ssh "$SSH_HOST" '/usr/bin/git --version; node -v; bun -v; docker version --format "{{.Server.Version}}" 2>/dev/null || echo "no docker"'
```

Install Bun (if missing; its installer needs `unzip`) and the Octomerge CLIs on the remote host:

```bash
ssh "$SSH_HOST" 'bash -s' <<'EOF'
set -euo pipefail
if [ ! -x "$HOME/.bun/bin/bun" ]; then
  curl -fsSL https://bun.sh/install | bash
fi
export PATH="$HOME/.bun/bin:$PATH"
bun install --global --backend=copyfile --exact \
  @octomerge/otti-worker @octomerge/otti \
  --registry https://npm.octomerge.dev
EOF
```

### 2. Authorize with non-blocking two-step SSH auth

Start device authorization on the remote host without holding SSH open:

```bash
ssh "$SSH_HOST" 'export PATH="$HOME/.bun/bin:$PATH"; otti-worker auth start --no-open --no-qr --json'
```

- If `status` is `"current"`, the host already has a valid Full-access sign-in — skip to step 3.
- Otherwise, `auth start` keeps the secret `deviceCode` strictly on the remote host in a `0600` pending-auth file (`~/.config/otti/pending-auth.json`) and prints `verificationUriComplete` and `userCode` without exposing `deviceCode`.

Open `verificationUriComplete` in your browser and click **Approve Full access**: the agents on this host work with your whole account, its secrets included. Then finish authorization over SSH:

```bash
ssh "$SSH_HOST" 'export PATH="$HOME/.bun/bin:$PATH"; otti-worker auth finish --json'
```

> [!NOTE]
> Want agents to run commands on a server without syncing your full workspace there? Pass `--remote` (or `--remote --secrets`) to `auth start`, and `--remote` to `otti-worker start` ([Connect a remote](https://docs.octomerge.dev/get-started/add-remote)).

### 3. Install a persistent systemd unit

**With root, or `sudo` that asks for no password (system service):**

```bash
WORKER_LABEL="home-server"
REMOTE_USER="$(ssh -n "$SSH_HOST" 'whoami')"
REMOTE_HOME="$(ssh -n "$SSH_HOST" 'printf %s "$HOME"')"

ssh "$SSH_HOST" "sudo tee /etc/systemd/system/otti-worker.service >/dev/null" <<EOF
[Unit]
Description=Octomerge worker (${WORKER_LABEL})
Wants=network-online.target
After=network-online.target docker.service

[Service]
User=${REMOTE_USER}
WorkingDirectory=${REMOTE_HOME}
Environment=HOME=${REMOTE_HOME}
Environment=PATH=${REMOTE_HOME}/.bun/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=${REMOTE_HOME}/.bun/bin/otti-worker start --label ${WORKER_LABEL} --base-url https://octomerge.dev
Restart=always
RestartSec=5
RestartPreventExitStatus=78
TimeoutStopSec=90

[Install]
WantedBy=multi-user.target
EOF

ssh "$SSH_HOST" 'sudo systemctl daemon-reload && sudo systemctl enable --now otti-worker'
```

**Without root, or when `sudo` asks for a password (user service):**

```bash
WORKER_LABEL="home-server"
REMOTE_HOME="$(ssh -n "$SSH_HOST" 'printf %s "$HOME"')"

ssh "$SSH_HOST" 'mkdir -p ~/.config/systemd/user && tee ~/.config/systemd/user/otti-worker.service >/dev/null' <<EOF
[Unit]
Description=Octomerge worker (${WORKER_LABEL})

[Service]
WorkingDirectory=${REMOTE_HOME}
Environment=PATH=${REMOTE_HOME}/.bun/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=${REMOTE_HOME}/.bun/bin/otti-worker start --label ${WORKER_LABEL} --base-url https://octomerge.dev
Restart=always
RestartSec=5
RestartPreventExitStatus=78
TimeoutStopSec=90

[Install]
WantedBy=default.target
EOF

ssh "$SSH_HOST" 'systemctl --user daemon-reload && systemctl --user enable --now otti-worker && loginctl enable-linger "$USER"'
```

`enable-linger` starts your user's services at boot and keeps them running while you are not logged in to the host.

Either service finds `node` in the directories its `PATH` line names. If yours is elsewhere (`command -v node` on the host shows it), as with a version manager such as nvm, add its directory to that line.

### 4. Verify

On your computer, if `otti` is signed in there, or in any Octomerge chat:

```bash
otti account status --json
otti account workers list
```

Your worker should appear as `connected`, as it does in **Settings → Workers**.

To inspect logs on the remote host, run `ssh "$SSH_HOST" 'sudo journalctl -u otti-worker -n 50 --no-pager'` (for a user service, `journalctl --user` without `sudo`).

## Shut down or retire a machine

While the worker is still connected, open **Shut down or remove…** in its settings (or its **⋯** menu in **Settings → Workers**). **Remove it**, or `otti account workers remove <label>`, publishes its changes, stops it for good and deletes its files on the machine (keep them with the form's checkbox, or `--keep-files`). Then stop and disable the service (`sudo systemctl disable --now otti-worker` on Linux, `systemctl --user disable --now otti-worker` for a user service, or `launchctl bootout gui/$(id -u)/dev.octomerge.worker` on macOS, with your LaunchAgent's label if you gave it another): a systemd unit set up as above leaves the worker stopped, but launchd starts it again, and it connects again if you kept its sign-in. To only stop it and keep it listed, choose **Shut it down** instead (`otti account workers shutdown <label>`); to sign the machine out as well, choose that in the form's sign-in section.
