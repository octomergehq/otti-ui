---
title: Run a worker on a boat.dev sandbox
description: A worker on a boat.dev virtual machine that stops when idle and connects again cleanly when you resume it, with an optional keep-alive skill.
checked: 2026-12-28
place: boat.dev sandbox
cost: From $20 a month, which includes $20 of use
available: On demand, stops when idle
why: For occasional work. The sandbox stops cleanly, and a skill can keep it running while your agents work.
---

[boat.dev](https://boat.dev) sandboxes are Ubuntu 24.04 virtual machines with git, Docker and Node.js, billed by the second while they run. A stopped sandbox keeps its disk, and boat stops a sandbox at its auto-stop time: an hour after you start it, unless something extends it. That makes a sandbox a worker whose hours you pay for only while you use it.

A [worker](https://docs.octomerge.dev/get-started/add-worker) is a computer that runs your agents' commands and keeps a copy of your projects. This guide sets up a sandbox as one from the command line. It stops cleanly whenever boat stops it and connects again when you start it. An optional keep-alive skill then keeps it running while agents work on it, and lets boat stop it once it's idle.

## Always-on vs on-demand wake trade-offs

An on-demand sandbox saves compute cost while idle, with one trade-off compared to an always-on [Hetzner Cloud VPS](/blog/guides/hetzner-vps-worker):

- While the sandbox is stopped, chats assigned to it pause with **Paused until worker '…' reconnects** until you resume the sandbox (`boat resume <sandbox>` or boat's dashboard). To go on without it, stop the chat and choose another worker for your next message. Octomerge does not auto-wake stopped sandboxes for you.
- If you want one-tap waking from a phone, shortcut, or webhook, you can wire your own small start/stop trigger or lightweight serverless endpoint that calls boat's API with a scoped API key. If you prefer instant 24/7 availability with no wake step, pick an always-on VPS instead.

## What you need

- A terminal on a Mac or Linux. On Windows, use [WSL](https://docs.octomerge.dev/get-started/windows-worker#install-wsl-and-ubuntu).
- A [boat.dev](https://boat.dev) account with a plan or its free trial of 7 days. The plan for $20 a month includes $20 of running time: about 555 hours of the default size, with 4 vCPU and 8 GB RAM. The trial allows 2 sandboxes running at once, 25 hours of compute and an auto-stop time of at most 2 hours.
- The [`boat` CLI](https://docs.boat.dev/cli-reference) installed and signed in on your computer.

## How it works

You create a boat.dev sandbox and run a one-time bootstrap script inside it as the sandbox's user `user` (who has passwordless `sudo` and the `docker` group) using a compact one-time enrollment token from **Settings → Workers → Enrollment tokens**. The script:

1. installs Bun and the Octomerge CLIs (`@octomerge/otti-worker` and `@octomerge/otti`);
2. enrolls the sandbox as your worker with the token (`otti-worker auth --enroll`);
3. writes the sandbox ID to `/home/user/.boat/sandbox-id` and installs `/usr/local/bin/otti-wait-for-boat-restore` so the service waits until boat finishes restoring `/home/user` on cold resumes;
4. installs and enables the systemd service `otti-worker` (with `RestartPreventExitStatus=78` and `TimeoutStopSec=50`);
5. adds boat's pre-stop hook, `~/.boat/pre-stop`.

boat runs the pre-stop hook before every stop: yours, the dashboard's and the auto-stop, for up to 60 seconds. A stop doesn't signal the sandbox's programs, and a worker that is simply cut off can't tell how the commands it ran ended (its next start moves its workspace lock aside, but their outcomes stay unknown), so the hook stops the worker first: it ends what runs on it and releases its workspace before boat saves the disk.

When you start the sandbox again, the worker connects by itself:

- **Within 10 minutes of the stop**, boat gives you the same machine back, as it was. The hook left a timer that starts the worker as soon as the machine wakes up: it connects within a few seconds. Started again only seconds after it stopped, the machine may not notice it slept, and the worker connects within 3 minutes.
- **Later**, the sandbox starts on a new machine from the saved disk. The worker waits until boat has restored your home folder, then connects, usually within 15 seconds.

While the worker is offline, chats on it pause with **Paused until worker '…' reconnects** and continue by themselves once it connects ([When the chat's worker is unavailable](https://docs.octomerge.dev/platform/workspace-chats#when-the-chat’s-worker-is-unavailable)).

## Create the sandbox

1. In Octomerge, open **Settings → Workers → Enrollment tokens**, enter a label for the worker (such as `boat-1`), choose **Worker**, and create a one-time token. Copy the enrollment token shown in the command (it works once, within an hour).
2. Create the sandbox with `--no-env` (so your boat secrets, GitHub access and agent logins stay off a machine where Octomerge's agents run):

   ```bash
   boat new --no-env --name "Octomerge boat-1"
   ```

   Note the created sandbox ID (for example `bx_…`, also shown by `boat list`).
3. Save this bootstrap script as `boat-worker-setup.sh`:

   ```bash boat-worker-setup.sh
   #!/usr/bin/env bash
   set -euo pipefail

   : "${WORKER_LABEL:?WORKER_LABEL is required}"
   : "${OTTI_ENROLL_TOKEN:?OTTI_ENROLL_TOKEN is required}"
   OTTI_BASE_URL="${OTTI_BASE_URL:-https://octomerge.dev}"
   SANDBOX_ID="${SANDBOX_ID:-${BOAT_ID:-}}"

   export PATH="$HOME/.bun/bin:/usr/local/bin:/usr/bin:/bin"

   if [ ! -x "$HOME/.bun/bin/bun" ]; then
     curl -fsSL https://bun.sh/install | bash
   fi
   grep -qs '.bun/bin' "$HOME/.bashrc" || echo 'export PATH="$HOME/.bun/bin:$PATH"' >> "$HOME/.bashrc"

   bun install --global --backend=copyfile --exact \
     @octomerge/otti-worker @octomerge/otti \
     --registry https://npm.octomerge.dev

   otti-worker auth --enroll "$OTTI_ENROLL_TOKEN" --base-url "$OTTI_BASE_URL"
   unset OTTI_ENROLL_TOKEN

   mkdir -p "$HOME/.boat"
   DESCRIPTION=""
   if [ -n "$SANDBOX_ID" ]; then
     printf '%s\n' "$SANDBOX_ID" > "$HOME/.boat/sandbox-id"
     DESCRIPTION=" --description \"boat.dev sandbox ${SANDBOX_ID}\""
   fi

   # On cold resumes, wait until boat finishes restoring /home/user from the snapshot.
   sudo tee /usr/local/bin/otti-wait-for-boat-restore >/dev/null <<'WAIT'
   #!/bin/sh
   while [ -e /var/lib/ascii-lazy/active ] || [ "$(findmnt -n -o FSTYPE --target /home/user)" = fuse ]; do
     sleep 1
   done
   WAIT
   sudo chmod 755 /usr/local/bin/otti-wait-for-boat-restore

   sudo tee /etc/systemd/system/otti-worker.service >/dev/null <<UNIT
   [Unit]
   Description=Octomerge worker ${WORKER_LABEL} (boat.dev sandbox)
   Wants=network-online.target
   After=network-online.target docker.service

   [Service]
   User=user
   WorkingDirectory=/home/user
   Environment=HOME=/home/user
   Environment=PATH=/home/user/.bun/bin:/usr/local/bin:/usr/bin:/bin
   ExecStartPre=/usr/local/bin/otti-wait-for-boat-restore
   TimeoutStartSec=infinity
   ExecStart=/home/user/.bun/bin/otti-worker start --label ${WORKER_LABEL} --base-url ${OTTI_BASE_URL}${DESCRIPTION}
   Restart=always
   RestartSec=10
   RestartPreventExitStatus=78
   TimeoutStopSec=50

   [Install]
   WantedBy=multi-user.target
   UNIT

   # Clean pre-stop hook: stop otti-worker before boat snapshots the disk, and arm a revive unit for warm resumes.
   cat > "$HOME/.boat/pre-stop" <<'HOOK'
   #!/bin/bash
   log() { echo "$(date -Is) pre-stop: $*" >> "$HOME/.boat/pre-stop.log"; }
   log "stopping otti-worker"
   sudo systemctl stop otti-worker-revive.service 2>/dev/null || true
   sudo systemctl stop otti-worker.service
   log "otti-worker is $(systemctl is-active otti-worker.service)"
   sudo systemd-run --quiet --collect --unit=otti-worker-revive --description="Start otti-worker after a resume" \
     /bin/bash -c 'last=$(date +%s); for i in $(seq 1 180); do sleep 1; now=$(date +%s); if [ $((now - last)) -gt 2 ]; then echo "woke after $((now - last)) s"; break; fi; last=$now; done; systemctl start otti-worker.service'
   log "armed otti-worker-revive"
   HOOK
   chmod +x "$HOME/.boat/pre-stop"

   sudo systemctl daemon-reload
   sudo systemctl enable --now otti-worker.service
   ```

4. Run the script inside the sandbox (passing the enrollment token on stdin so it never appears in process arguments):

   ```bash
   SANDBOX_ID="<bx_…>"
   (
     printf 'Enrollment token: '; read -rs OTTI_ENROLL_TOKEN; echo
     {
       printf 'WORKER_LABEL=%q\n' "boat-1"
       printf 'SANDBOX_ID=%q\n' "$SANDBOX_ID"
       printf 'OTTI_ENROLL_TOKEN=%q\n' "$OTTI_ENROLL_TOKEN"
       cat boat-worker-setup.sh
     } | boat ssh "$SANDBOX_ID" -- bash -s
   )
   ```

5. The worker shows under **Settings → Workers** (and in `otti account workers list`) within about a minute. Follow its log with `boat ssh "$SANDBOX_ID" -- journalctl -u otti-worker -f`.

## Start and stop it

- **Stop** it in boat's dashboard, with `boat stop <sandbox>`, or let the auto-stop come. Whatever runs on the worker ends; chats on it pause.
- **Start** it with **Resume** in the sandbox's menu in boat's dashboard, or `boat resume <sandbox>`. Chats on it continue once the worker connects.

The worker publishes its changes to Octomerge as it goes, so your other workers have them. To publish everything right before you stop it, choose **Sync workspace** in the worker's menu in **Settings → Workers** (or run `otti workspace sync --worker boat-1`); the keep-alive skill below does this before every stop.

boat keeps a stopped sandbox's disk for at least 14 days. To keep it longer, save a snapshot in boat before then. boat doesn't save `/tmp`, `/var/tmp` or caches such as `~/.cache`.

## Keep it running while you use it

boat's auto-stop doesn't know about Octomerge: at its time, boat stops the sandbox even while agents work there. You can either turn the auto-stop off (`boat extend <sandbox> --no-auto-stop`, not on the free trial) or let a chat without a project on the worker watch it for you with the `boat-keepalive` skill below. Ten minutes before each auto-stop time, the chat checks the worker:

- **In use**: an agent works there, a command runs for an agent (also a background process such as a dev server), or a terminal runs a command or printed something in the last 30 minutes. The chat moves the auto-stop time to an hour from then and says why in one line, such as *Extended to 15:42 UTC: 2 agents working, dev server on :3000*.
- **A terminal idle for more than 30 minutes** doesn't count: the chat closes it and says so.
- **Not in use**, and no command ended in the last 15 minutes: the chat publishes the worker's workspace and stops the sandbox. It then pauses with the worker, and continues by itself once you start the sandbox again.

If a check fails, for example because your model provider is down, the sandbox simply stops at its auto-stop time, cleanly.

### Set it up

1. **A boat API key.** In boat's dashboard, open **API keys**, choose **Custom** and select only `sandbox.read`, `sandbox.update` and `sandbox.stop`. Under **Restrict to specific sandboxes or environments**, select your Octomerge sandboxes (left empty, the key covers all your sandboxes), then give it an expiry and create it. The key can only read, extend and stop sandboxes.
2. **An account secret.** In Octomerge, open **Settings → Secrets & variables** and add the key as the environment variable `BOAT_API_KEY` ([Secrets](https://docs.octomerge.dev/platform/shell-environment#secrets)). Every agent of your account can use it in its commands; agents never see secrets in chat.
3. **The skill.** Open **Skills** under **More** in the sidebar, choose **New skill**, name it `boat-keepalive` and replace its `SKILL.md` with the text below ([Create a skill](https://docs.octomerge.dev/platform/agent-instructions-and-skills#create-a-skill)).
4. **The chat.** Choose **New chat**, then **No project** at the top of the project menu, choose the boat worker in the composer's worker menu, and send:

   > Use the boat-keepalive skill to keep this worker (boat-1) alive while it's in use, and let boat stop it when it's idle.

   Keep one such chat per boat worker. It must run on that worker: it looks at the worker's terminals on the machine, and pauses and continues with it. Each check makes several model requests on the chat's model, which is why it starts ten minutes before the auto-stop time.

````markdown SKILL.md
---
name: boat-keepalive
description: Keeps an Octomerge worker that runs on a boat.dev sandbox alive while it is in use, and lets boat stop it when it is idle. Use in a chat without a project that runs on that worker when asked to watch, keep alive or look after a boat.dev worker.
---

# Keep a boat.dev worker alive while it is used

boat.dev stops a sandbox at its auto-stop deadline (`archiveAfter`, one hour
after it was started or last extended). You run in a chat on the boat worker
itself. Before each deadline you decide whether the worker is still used:
then you move the deadline, otherwise you let boat stop the sandbox. You never
start the sandbox (the user does, in boat's dashboard) and never delete it.

Every stop is clean without you: the sandbox's `~/.boat/pre-stop` hook stops
the worker before boat saves the disk. If you miss a deadline, the sandbox
simply stops.

## What you need

- `BOAT_API_KEY`: a boat API key with the actions `sandbox.read`,
  `sandbox.update` and `sandbox.stop`. It is in your shell's environment
  (account secrets); never print it. If it is missing, say so and stop.
- The sandbox's ID, written to `/home/user/.boat/sandbox-id` on this machine.
  If that file is missing, say so and stop.
- Your worker's label: `otti --json describe session "$OTTI_SESSION_ID" | jq -r .workerLabel`.

The deadline, and the two things you do with the sandbox (each command is
complete; run it as it is, alone in its tool call):

```bash
# Read the state and the deadline.
curl -fsS -H "Authorization: Bearer $BOAT_API_KEY" "https://boat.dev/api/v1/sandboxes/$(cat /home/user/.boat/sandbox-id)" | jq '.sandbox | {state, archiveAfter, ttlSeconds}'
# Extend: the deadline becomes now + 1 hour, and every later start gets 1 hour too.
curl -fsS -X PATCH -H "Authorization: Bearer $BOAT_API_KEY" -H 'Content-Type: application/json' -d '{"ttlSeconds":3600}' "https://boat.dev/api/v1/sandboxes/$(cat /home/user/.boat/sandbox-id)" | jq -r .sandbox.archiveAfter
# Stop the sandbox now. Its pre-stop hook stops this worker first, so this chat pauses right after.
curl -fsS -X POST -H "Authorization: Bearer $BOAT_API_KEY" "https://boat.dev/api/v1/sandboxes/$(cat /home/user/.boat/sandbox-id)/stop" | jq -r '.sandbox.state // .type'
```

Never shorten the auto-stop time to stop the sandbox: a sandbox keeps its
auto-stop time for its next start, and would stop again minutes after the
user starts it.

## What runs on the worker

Leave out your own session (`$OTTI_SESSION_ID`) and the commands you run for
these checks.

- `otti --json ps list --worker <label>`: agent commands and open terminals
  (run IDs `terminal:…`) running now. `pid` is the process on this machine.
- `otti --json ps history --worker <label> --limit 30`: commands that ended
  recently (`completedAt`).
- `otti --json sessions recent --worker <label> --limit 30` lists recent active
  project chats and chats without a project assigned to `<label>` (excluding archived chats),
  ordered by recent activity. Each entry includes `workerLabel`, live
  `runState` and `lastActivityAt`; a session whose `runState` is `running` or
  `queued` works there.
- You run on this machine, so you can look at a terminal's shell (its `pid`)
  directly: `pgrep -P <pid> -a` shows the command it runs (nothing: it waits
  at its prompt), and
  `echo $(( $(date +%s) - $(stat -c %Y "$(readlink /proc/<pid>/fd/0)") ))`
  how many seconds ago it last printed.

## The loop

1. **Read the deadline.**
2. **Wait** with the `wait` tool until 10 minutes before `archiveAfter`
   (`timeout_ms` = deadline − now − 10 minutes; when that is less than a
   minute, check at once). A wait that ends early (a message, a wake) goes
   back to 1: the deadline may have moved.
3. **Check what runs on the worker** (above), and decide with judgment:
   - In use: an agent working on this worker, a command running for an agent
     (also a background process an agent left running, such as a dev
     server), or a terminal that runs a command or printed in the last 30
     minutes.
   - Stale: a terminal that runs nothing and printed nothing for more than 30
     minutes. Close it with `otti ps stop <run-id>` and say so in one line;
     it does not count as use.
   - Not in use: nothing above, and no command ended in the last 15 minutes.
4. **In use: extend**, and write one line with the new deadline (UTC) and
   why, such as "Extended to 15:42 UTC: 2 agents working, dev server on
   :3000". Go back to 1.
5. **Not in use: stop.**
   1. `otti workspace sync --worker <label>` publishes the worker's changes,
      so other workers have them while this one is stopped.
   2. Write one line, such as "Idle since 14:20 UTC: stopping boat-1. Start
      it again in boat's dashboard."
   3. Stop the sandbox, then `wait` with a 30-minute timeout. This chat
      pauses until the worker connects again. When you continue, the user has
      started the sandbox again: go back to 1.

Keep to one line per check. Do not stop or extend anything else, and do not
change the worker's setup.
````

## Delete it

1. **Start the sandbox** if it is stopped, and wait until **Settings → Workers** shows the worker as connected. Removed while it isn't, the worker can't publish anything first.
2. **Remove the worker** with **Shut down or remove…** in its settings there (**Remove it**), or `otti account workers remove boat-1`. It publishes what it hasn't published yet, stops, deletes its files, leaves your lists and loses its sign-in (listed under **Settings → CLI & API → Authorized devices** as **Only boat-1**). When it can't publish everything, it changes nothing and says what is missing.
3. **Delete the sandbox** once the worker is removed, with **Delete permanently** in its menu in boat's dashboard, or `boat delete <sandbox>`, which deletes its disk and snapshots.
4. **Clean up:** stop or delete the worker's keep-alive chat, and revoke the boat API key in boat's dashboard once no sandbox needs it.

## If something goes wrong

- **The worker doesn't connect after running the setup script.** Re-run the bootstrap script over `boat ssh` to finish what an interrupted setup left. An enrollment token works once, within an hour: if it expired, create a new token in **Settings → Workers → Enrollment tokens**.
- **The worker doesn't connect after you start the sandbox.** `boat ssh <sandbox> -- journalctl -u otti-worker -n 50` shows why; `systemctl status otti-worker` whether it runs.
- **The sandbox stopped while agents worked.** Its auto-stop time came. Start it again: the chats continue. Add the keep-alive skill, or give the sandbox a longer auto-stop time in boat's dashboard (**Stops in** on its row).
