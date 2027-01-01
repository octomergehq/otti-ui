---
title: Run a worker on a beam.cloud VM
description: A worker on a beam.cloud persistent Ubuntu microVM that stops or pauses when idle and starts in about a second, with an optional keep-alive skill.
checked: 2026-12-28
place: beam.cloud persistent VM
cost: From $20 a month, which includes $20 of use
available: On demand, starts in about a second
why: "For work that comes in bursts or needs a GPU, if you don't mind starting the VM before you chat."
---

[beam.cloud](https://www.beam.cloud) persistent VMs are Ubuntu 24.04 microVMs with `systemd`, git, Docker, Node.js and optional GPUs, billed by the second while they run and $0 for compute while stopped or paused. A stopped VM keeps its durable root disk and cold-boots in about a second; a paused VM keeps both RAM and disk.

A [worker](https://docs.octomerge.dev/get-started/add-worker) is a computer that runs your agents' commands and keeps a copy of your projects. This guide sets up a Beam VM as one from the command line. It stops cleanly whenever Beam stops it and connects again as soon as it starts or resumes. An optional keep-alive skill then keeps the VM awake while agents work on it and stops or pauses it cleanly once it is idle.

## Always-on vs on-demand wake trade-offs

An on-demand Beam VM saves compute cost while idle (especially for larger CPU or GPU machines), with one trade-off compared to an always-on [Hetzner Cloud VPS](/blog/guides/hetzner-vps-worker):

- While the VM is stopped or paused, chats assigned to it pause with **Paused until worker '…' reconnects** until the VM is started again (`beam vm start` / `beam vm resume` or Beam's dashboard). To go on without it, stop the chat and choose another worker for your next message. Octomerge does not auto-wake stopped VMs for you.
- If you want one-tap waking from a phone, shortcut, or webhook, you can wire your own small start/stop trigger or lightweight serverless endpoint that calls Beam's API with a scoped Beam token. If you prefer instant 24/7 availability with zero wake step, pick an always-on VPS instead.

## What you need

- A terminal on a Mac or Linux. On Windows, use [WSL](https://docs.octomerge.dev/get-started/windows-worker#install-wsl-and-ubuntu).
- A [beam.cloud](https://platform.beam.cloud) account with credits or a plan. The plan for $20 a month includes $20 of use: about 70 hours of a VM with 4 vCPU and 8 GiB RAM, or about 225 hours with `--cpu-tier shared`.
- The [Beam CLI](https://www.beam.cloud) installed and signed in on your computer (`beam whoami` succeeds).

## How it works

You create a persistent Beam VM and run a one-time bootstrap script inside it as `root` using a compact enrollment token from **Settings → Workers → Enrollment tokens**. The script:

1. installs `unzip` and `jq`, and installs the `beam-client` CLI into `/usr/local/bin/beam` (ahead of `/usr/bin/beam` on `PATH`) so the optional keep-alive skill works inside the VM;
2. creates the user `otti` with passwordless `sudo` and the `docker` group;
3. installs Bun and the Octomerge CLIs (`@octomerge/otti-worker` and `@octomerge/otti`);
4. enrolls the VM as your worker with the one-time token (`otti-worker auth --enroll`) and writes the VM's name to `/home/otti/.beam-vm/name`;
5. starts the worker as the systemd service `otti-worker` (with `RestartPreventExitStatus=78`).

Both `beam vm stop <name> --no-snapshot` and Beam's automatic idle timeout shut down `systemd` cleanly: `otti-worker` receives `SIGTERM`, drains and releases its workspace lock before the VM powers off, and no named snapshot artifact is left behind. When you start or resume the VM again, the worker reconnects by itself:

- **Stopped (`beam vm start <name>`):** cold-boots the saved root disk in about a second and starts the enabled `otti-worker` service automatically; the worker connects within a few seconds.
- **Paused (`beam vm pause <name>` / `beam vm resume <name>`):** restores the running processes and RAM and resets outbound TCP sockets so `otti-worker` immediately detects the dropped connection and reconnects while keeping caches and containers warm.

While the worker is offline, chats on it pause with **Paused until worker '…' reconnects** and continue by themselves once it connects ([When the chat's worker is unavailable](https://docs.octomerge.dev/platform/workspace-chats#when-the-chat’s-worker-is-unavailable)).

## Create the VM

1. Install and sign in to the Beam CLI once on your computer (skip if `beam whoami` already works):

   ```bash
   curl -fsSL https://www.beam.cloud/install | sh
   ```

   The installer also adds Beam's skill and MCP server to the coding agents it finds on your computer.

2. In Octomerge, open **Settings → Workers → Enrollment tokens**, enter a label for the worker (such as `beam-1`), choose **Worker**, and create a one-time token. Copy the enrollment token shown in the command (it works once, within an hour).
3. Create the persistent VM:

   ```bash
   beam vm new beam-1 --no-desktop --docker-enabled --ttl 3600 --idle-action stop
   ```

   Defaults are 4 vCPU, 8 GiB RAM and a 50 GiB root disk. Add `--cpu-tier shared` for lower-cost shared CPUs, `--cpu` / `--memory` / `--disk-size` to change resources, `--gpu RTX4090` to attach a GPU, or `--idle-action pause` to checkpoint RAM instead of cold-booting after idle sleep.
4. Save this bootstrap script as `beam-worker-setup.sh`:

   ```bash beam-worker-setup.sh
   #!/usr/bin/env bash
   set -euo pipefail

   : "${VM_NAME:?VM_NAME is required}"
   : "${OTTI_ENROLL_TOKEN:?OTTI_ENROLL_TOKEN is required}"
   OTTI_BASE_URL="${OTTI_BASE_URL:-https://octomerge.dev}"

   export DEBIAN_FRONTEND=noninteractive
   apt-get update -qq
   apt-get install -y -qq --no-install-recommends curl ca-certificates git unzip jq sudo

   # Install beam-client ahead of Beam's bind-mounted /usr/bin/beam stub (which lacks grpc).
   if [ -x /usr/local/bin/uv-b9 ]; then
     mkdir -p /opt/beam-cli
     /usr/local/bin/uv-b9 venv --clear /opt/beam-cli/venv
     /usr/local/bin/uv-b9 pip install --python /opt/beam-cli/venv/bin/python beam-client
     ln -sf /opt/beam-cli/venv/bin/beam /usr/local/bin/beam
   fi

   if ! id -u otti >/dev/null 2>&1; then
     useradd -m -s /bin/bash otti
   fi
   usermod -aG sudo otti
   if getent group docker >/dev/null 2>&1; then
     usermod -aG docker otti
   fi
   printf 'otti ALL=(ALL) NOPASSWD:ALL\n' > /etc/sudoers.d/otti
   chmod 0440 /etc/sudoers.d/otti

   install -d -o otti -g otti -m 0755 /home/otti/.beam-vm
   printf '%s\n' "$VM_NAME" > /home/otti/.beam-vm/name
   chown otti:otti /home/otti/.beam-vm/name

   su - otti -c '
     set -euo pipefail
     if [ ! -x "$HOME/.bun/bin/bun" ]; then
       curl -fsSL https://bun.sh/install | bash
     fi
     export PATH="$HOME/.bun/bin:/usr/local/bin:$PATH"
     bun install --global --backend=copyfile --exact \
       @octomerge/otti-worker @octomerge/otti \
       --registry https://npm.octomerge.dev
   '

   su - otti -c "
     set -euo pipefail
     export PATH=\"\$HOME/.bun/bin:/usr/local/bin:\$PATH\"
     otti-worker auth --enroll $(printf '%q' "$OTTI_ENROLL_TOKEN") --base-url $(printf '%q' "$OTTI_BASE_URL")
   "

   cat > /etc/systemd/system/otti-worker.service <<EOF
   [Unit]
   Description=Octomerge worker ($VM_NAME)
   After=network-online.target docker.service
   Wants=network-online.target

   [Service]
   Type=simple
   User=otti
   WorkingDirectory=/home/otti
   Environment=HOME=/home/otti
   Environment=PATH=/home/otti/.bun/bin:/usr/local/bin:/usr/bin:/bin
   ExecStart=/home/otti/.bun/bin/otti-worker start --label $VM_NAME --description "beam.cloud VM $VM_NAME" --base-url $OTTI_BASE_URL
   Restart=always
   RestartSec=3
   RestartPreventExitStatus=78
   KillMode=mixed
   TimeoutStopSec=60

   [Install]
   WantedBy=multi-user.target
   EOF

   systemctl daemon-reload
   systemctl enable --now otti-worker.service
   ```

5. Run the script inside the VM (passing the token on stdin so it never appears in process arguments):

   ```bash
   (
     printf 'Enrollment token: '; read -rs OTTI_ENROLL_TOKEN; echo
     {
       printf 'VM_NAME=%q\n' "beam-1"
       printf 'OTTI_ENROLL_TOKEN=%q\n' "$OTTI_ENROLL_TOKEN"
       cat beam-worker-setup.sh
     } | beam vm exec beam-1 -- bash -s
   )
   ```

6. Verify the worker appears under **Settings → Workers** (or with `otti account workers list`) within about a minute. Follow its state or log with:

   ```bash
   beam vm get beam-1
   beam vm logs beam-1 --unit otti-worker -f
   ```

## Start, pause and stop it

- **Stop** it with `beam vm stop beam-1 --no-snapshot` (or from Beam's dashboard, or let Beam's idle timeout trigger). `systemd` stops `otti-worker` cleanly before power-off; chats on it pause and no snapshot artifact is left behind.
- **Start** it with `beam vm start beam-1` (or from Beam's dashboard). The VM boots in about a second and `otti-worker` reconnects by itself.
- **Pause and resume** it with `beam vm pause beam-1` and `beam vm resume beam-1` to keep RAM and warm processes across breaks instead of cold-booting.

Before stopping manually, run `otti workspace sync --worker beam-1` (or **Sync workspace** in **Settings → Workers**) if you want its latest commits published immediately for other workers. The keep-alive skill below does this before every idle stop.

## Keep it running while you use it

Beam's idle timer tracks CLI and API calls (`last_active_at + idle_timeout`), not background systemd services, so Beam can stop a VM while agents are still working on it. You can either turn idle sleep off (`beam vm update beam-1 --ttl 0`) or run a chat without a project on the worker with the `beam-keepalive` skill below.

Ten minutes before each idle deadline, the chat checks the worker:

- **In use**: another chat on the worker has `runState` `running` or `queued`, a command runs for an agent (including background dev servers), or a terminal ran or printed within the last 30 minutes. The chat bumps Beam's activity timer with `beam vm metrics` (falling back to `beam vm exec -- true`) and logs one line, such as *Extended to 15:42 UTC: 2 agents working, dev server on :3000*.
- **A terminal idle for more than 30 minutes** doesn't count: the chat closes it and says so.
- **Not in use**, and no command ended in the last 15 minutes: the chat publishes the worker's workspace and stops (or pauses) the VM cleanly. The chat pauses with the worker and continues automatically the next time you start the VM.

If a check fails (for example because your model provider is down), Beam's idle timeout still stops the VM cleanly.

### Set it up

1. **A Beam API token.** In Beam's dashboard, create a workspace API token.
2. **An account secret.** In Octomerge, open **Settings → Secrets & variables** and add the token as `BEAM_TOKEN` ([Secrets](https://docs.octomerge.dev/platform/shell-environment#secrets)). Every agent of your account can use it in its commands; agents never see secret values in chat.
3. **The skill.** Open **Skills** under **More** in the sidebar, choose **New skill**, name it `beam-keepalive`, and replace its `SKILL.md` with the text below ([Create a skill](https://docs.octomerge.dev/platform/agent-instructions-and-skills#create-a-skill)).
4. **The chat.** Start a chat with **No project**, select your Beam worker in the composer's worker menu, and send:

   > Use the beam-keepalive skill to keep this worker (beam-1) alive while it's in use, and stop it when it's idle.

   Keep one such chat per Beam worker. It runs on that worker so it can inspect local terminals and pause/resume along with the VM.

````markdown SKILL.md
---
name: beam-keepalive
description: Keeps an Octomerge worker running on a beam.cloud persistent VM awake while it is in use, and stops or pauses the VM cleanly when idle. Use in a chat without a project running on a beam.cloud worker when asked to watch, keep alive or look after it.
---

# Keep a beam.cloud worker alive while it is used

beam.cloud stops (or pauses) a persistent VM once it has been idle for
`idle_timeout` seconds (`last_active_at + idle_timeout`). Background agents and
systemd services do not count as activity for Beam's idle timer. You run in a
chat without a project on the Beam worker itself. Before each deadline you decide
whether the worker is still in use: then you bump its activity timer, otherwise
you sync its workspace and stop (or pause) the VM cleanly. Never delete the VM.

Every stop is clean: both `beam vm stop <name> --no-snapshot` and Beam's idle
timeout send `SIGTERM` to systemd and wait for `otti-worker` to drain and
release its workspace lock, without leaving snapshot artifacts. If a check is
missed, Beam's idle timeout simply stops the VM cleanly.

## What you need

- `BEAM_TOKEN`: a Beam workspace API token in your shell's environment (Account
  Secrets); never print it. If it is missing, say so and stop.
- The VM's name, written to `/home/otti/.beam-vm/name` (i.e. `~/.beam-vm/name`).
  If that file is missing, say so and stop.
- The working Beam CLI at `/usr/local/bin/beam` (`beam --version`; note Beam's
  `/usr/bin/beam` lacks `grpc`, so keep `/usr/local/bin` ahead of `/usr/bin` on
  `PATH`).
- Octomerge's CLI, `otti`, in your shell.
- Your worker's label:
  `otti --json describe session "$OTTI_SESSION_ID" | jq -r .workerLabel`.

The VM state and lifecycle commands (each command is complete; run alone in its
tool call):

```bash
# Read state, idle policy and last activity time (does not wake or reset the idle timer).
beam vm get "$(cat ~/.beam-vm/name)" --json | jq '{name, id, status, last_active_at, idle_timeout: .spec.idle_timeout, idle_action: .spec.idle_action}'
# Keep awake: samples guest metrics and bumps last_active_at to now (pushing back the idle timeout).
beam vm metrics "$(cat ~/.beam-vm/name)"
# Fallback keep-awake if metrics fails:
beam vm exec "$(cat ~/.beam-vm/name)" -- true
# Stop cleanly without leaving a named snapshot artifact (systemd stops otti-worker cleanly).
beam vm stop "$(cat ~/.beam-vm/name)" --no-snapshot
# Pause instead of stop (saves RAM + disk; resume restores processes and resets outbound TCP sockets).
beam vm pause "$(cat ~/.beam-vm/name)"
```

## What runs on the worker

Leave out your own session (`$OTTI_SESSION_ID`) and the commands you run for
these checks.

- `otti --json ps list --worker <label>`: agent commands and open terminals
  (run IDs `terminal:…`) running now. `pid` is the process on this machine.
- `otti --json ps history --worker <label> --limit 30`: commands that ended
  recently (`completedAt`).
- `otti --json sessions recent --worker <label> --limit 30`: recent active
  project chats and chats without a project assigned to `<label>` (excluding archived chats),
  ordered by recent activity. Each entry includes `workerLabel`, live `runState`
  and `lastActivityAt`; a session whose `runState` is `running` or `queued`
  works there.
- You run on this machine, so you can inspect a terminal's shell (`pid`)
  directly: `pgrep -P <pid> -a` shows what it runs (nothing: waiting at its
  prompt), and
  `echo $(( $(date +%s) - $(stat -c %Y "$(readlink /proc/<pid>/fd/0)") ))`
  how many seconds ago it last printed.

## The loop

1. **Read VM state** (`beam vm get <vm> --json`).
2. **Wait** with the `wait` tool:
   - If `idle_timeout > 0`: compute `deadline = last_active_at + idle_timeout`
     and wait until 10 minutes before `deadline`
     (`timeout_ms = max(60000, deadline - now - 600000)`; if less than a minute
     away, check at once).
   - If `idle_timeout == 0`: wait 30 minutes (`timeout_ms = 1800000`).
   - A wait that ends early (a message, a wake) goes back to 1: the state or
     deadline may have moved.
3. **Check what runs on the worker** (above), and decide with judgment:
   - **In use**: another session on `<label>` has `runState` `running` or
     `queued`, a command runs for an agent (also a background process such as a
     dev server), or a terminal runs a command or printed in the last 30
     minutes.
   - **Stale**: a terminal that runs nothing and printed nothing for more than
     30 minutes. Close it with `otti ps stop <run-id>` and say so in one line;
     it does not count as use.
   - **Not in use**: nothing above, and no command ended in the last 15 minutes.
4. **In use: keep awake.** If `idle_timeout > 0`, run `beam vm metrics <vm>`
   (falling back to `beam vm exec <vm> -- true`), read the updated
   `last_active_at`, write one line with the new deadline (UTC) and why, such as
   "Extended to 15:42 UTC: 2 agents working, dev server on :3000", and go back
   to 1. If `idle_timeout == 0`, write one line and go back to 1.
5. **Not in use: sync and stop (or pause).**
   1. `otti workspace sync --worker <label>` publishes the worker's changes so
      other workers have them while this VM is stopped.
   2. Write one line, such as "Idle since 14:20 UTC: stopping beam-1. Start it
      again with `beam vm start beam-1` or in Beam's dashboard."
   3. If `idle_action` is `pause`, run `beam vm pause <vm>`; otherwise run
      `beam vm stop <vm> --no-snapshot`. Then `wait` with a 30-minute timeout.
      This chat pauses once the worker disconnects. When you continue, the user
      has started the VM again: go back to 1.

Keep to one line per check. Do not stop, pause or extend any other VM, and do
not change the worker's setup.
````

## Delete it

1. **Start the VM** if it is stopped or paused, and wait until **Settings → Workers** shows the worker as connected. Removed while it isn't, the worker can't publish anything first.
2. **Remove the worker** with **Shut down or remove…** in its settings there (**Remove it**), or `otti account workers remove beam-1`. It publishes what it hasn't published yet, stops, deletes its files, leaves your lists and loses its sign-in (listed under **Settings → CLI & API → Authorized devices** as **Only beam-1**). When it can't publish everything, it changes nothing and says what is missing.
3. **Delete the VM** once the worker is removed, with `beam vm rm beam-1` (or from Beam's dashboard), which deletes its root disk. Remove any saved snapshots separately with `beam vm snapshot rm`.
4. **Clean up:** stop or delete the worker's keep-alive chat, and revoke the Beam API key in Beam's dashboard once no worker VM needs it.

## If something goes wrong

- **The worker doesn't connect after running the setup script.** Re-run the bootstrap script to finish what an interrupted setup left. An enrollment token works once, within an hour: if it expired, create a new token in **Settings → Workers → Enrollment tokens**.
- **The worker doesn't connect after starting or resuming the VM.** `beam vm logs beam-1 --unit otti-worker` shows why, and `beam vm exec beam-1 -- systemctl status otti-worker` whether the service runs.
- **Running `beam` inside the VM fails with `No module named 'grpc'`.** Beam's image bind-mounts `/usr/bin/beam` without `grpc`; the bootstrap script installs a working `beam-client` in `/usr/local/bin/beam`. Make sure `/usr/local/bin` comes before `/usr/bin` on `PATH` (or invoke `/usr/local/bin/beam`).
- **The VM stopped while agents worked.** Its idle timeout expired. Start it again with `beam vm start beam-1` (or from Beam's dashboard): chats continue by themselves. Set up the `beam-keepalive` skill, or disable idle sleep with `beam vm update beam-1 --ttl 0`.
