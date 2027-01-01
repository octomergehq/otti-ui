---
title: Run a worker on a Hetzner Cloud VPS
description: Set up an always-on Ubuntu 24.04 server at Hetzner Cloud from your terminal, with Docker, a sign-in over SSH and a systemd service.
checked: 2026-12-28
place: Hetzner Cloud VPS
cost: About €9 to €17 a month in Europe, plus VAT
available: Always on
why: Your agents keep working while your laptop sleeps, and they can use Docker.
---

A [worker](https://docs.octomerge.dev/get-started/add-worker) is a computer that runs your agents' commands and keeps a copy of your projects. The quickest start is [your own computer](/blog/guides/existing-machine-worker). A **Hetzner Cloud VPS** runs 24/7, so agents keep working while your laptop sleeps. It has full Docker support, needs no inbound ports besides SSH for the setup, and is there whenever you open Octomerge from your phone or browser.

## What you need

- A terminal on a Mac or Linux. On Windows, use [WSL](https://docs.octomerge.dev/get-started/windows-worker#install-wsl-and-ubuntu).
- A [Hetzner Cloud](https://www.hetzner.com/cloud) account and a project API token (Read & Write). Hetzner's docs say [where to create one](https://docs.hetzner.com/cloud/api/getting-started/generating-api-token/).
- The [`hcloud`](https://github.com/hetznercloud/cli) CLI installed and configured: `hcloud context create octomerge` asks for the token (or export `HCLOUD_TOKEN`).
- An SSH key pair on your computer (`~/.ssh/id_ed25519` / `~/.ssh/id_ed25519.pub`).
- Optional: [`otti`](https://docs.octomerge.dev/cli/otti) installed and signed in on your computer, to check and remove the worker from your terminal. **Settings → Workers** does both too.

## 1. Create the Ubuntu 24.04 VPS

Upload your SSH public key to Hetzner once. If `hcloud ssh-key list` already shows it, skip this and use that key's name in place of `default` below:

```bash
hcloud ssh-key create --name default --public-key-from-file ~/.ssh/id_ed25519.pub
```

See which types you can order now, and in which locations:

```bash
hcloud server-type list -o columns=name,architecture,cores,memory,disk,location_available
```

- `cx33` (4 vCPU, 8 GB RAM) costs about €9 a month, and `cax21`, the same size on Arm64, about €11. They are offered in Europe only and are often sold out: the list then names no location for them.
- `cpx22` (2 vCPU, 4 GB RAM) costs about €17 a month in Helsinki (`hel1`), and `cpx32` (4 vCPU, 8 GB RAM) about €30.
- In the US (`ash`, `hil`), `cpx21` (3 vCPU, 4 GB RAM) costs about €32 a month and `cpx31` (4 vCPU, 8 GB RAM) about €63.

Prices are without VAT, on the day this guide was last checked. `hcloud server-type describe cx33` shows today's.

Create an Ubuntu 24.04 server with the type and location you chose:

```bash
WORKER_LABEL="hetzner-1"

hcloud server create \
  --name "$WORKER_LABEL" \
  --type cpx22 \
  --image ubuntu-24.04 \
  --location hel1 \
  --ssh-key default
```

Grab the server's IPv4 address:

```bash
SERVER_IP="$(hcloud server ip "$WORKER_LABEL")"
echo "$SERVER_IP"
```

## 2. Install prerequisites and the Octomerge CLIs

Run this bootstrap over SSH. It installs Git 2.42+ (Ubuntu 24.04 ships Git 2.43), Docker, Node.js 24, a dedicated `otti` user with `sudo` and `docker` group access, Bun, and Octomerge's two command-line tools: `otti-worker`, which runs the worker, and `otti`, which works with your account:

```bash
ssh -o StrictHostKeyChecking=accept-new "root@${SERVER_IP}" 'bash -s' <<'EOF'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  curl ca-certificates git unzip jq sudo gnupg \
  docker.io docker-compose-v2 docker-buildx

# Node.js 24 LTS (required for otti, worker launcher, and terminals)
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y -qq nodejs

# Disable SSH password login (key-only SSH)
printf 'PasswordAuthentication no\n' > /etc/ssh/sshd_config.d/99-no-password.conf
systemctl reload ssh || systemctl reload sshd || true

# Dedicated non-root worker user with sudo and docker access
if ! id -u otti >/dev/null 2>&1; then
  useradd -m -s /bin/bash otti
fi
usermod -aG sudo,docker otti
printf 'otti ALL=(ALL) NOPASSWD:ALL\n' > /etc/sudoers.d/otti
chmod 0440 /etc/sudoers.d/otti

install -d -o otti -g otti -m 0700 /home/otti/.ssh
install -o otti -g otti -m 0600 /root/.ssh/authorized_keys /home/otti/.ssh/authorized_keys

# Install Bun and the Octomerge CLIs as otti
su - otti -c '
  set -euo pipefail
  if [ ! -x "$HOME/.bun/bin/bun" ]; then
    curl -fsSL https://bun.sh/install | bash
  fi
  export PATH="$HOME/.bun/bin:$PATH"
  bun install --global --backend=copyfile --exact \
    @octomerge/otti-worker @octomerge/otti \
    --registry https://npm.octomerge.dev
'
EOF
```

## 3. Authorize the worker (non-blocking two-step SSH)

Start device authorization on the VPS without holding SSH open:

```bash
ssh "otti@${SERVER_IP}" 'export PATH="$HOME/.bun/bin:$PATH"; otti-worker auth start --no-open --no-qr --json'
```

- If the output says `"status": "current"`, the server already has a valid Full-access sign-in — skip to step 4.
- Otherwise, `auth start` stores the secret `deviceCode` strictly on the VPS in a `0600` pending-auth file (`~/.config/otti/pending-auth.json`) and prints `verificationUriComplete` and `userCode` without exposing `deviceCode`.

Open `verificationUriComplete` in your browser and click **Approve Full access**: the agents on this server work with your whole account, its secrets included. Then finish authorization over SSH:

```bash
ssh "otti@${SERVER_IP}" 'export PATH="$HOME/.bun/bin:$PATH"; otti-worker auth finish --json'
```

> [!NOTE]
> Prefer an unattended one-time token instead? Create one in **Settings → Workers → Enrollment tokens** and run `ssh "otti@${SERVER_IP}" 'export PATH="$HOME/.bun/bin:$PATH"; otti-worker auth --enroll otti_enroll_… --base-url https://octomerge.dev'` ([Enroll a machine with a token](https://docs.octomerge.dev/get-started/add-worker#enroll-a-machine-with-a-token)).

## 4. Install and enable the systemd service

Create `/etc/systemd/system/otti-worker.service` with `RestartPreventExitStatus=78` (exit code `78` means the sign-in was revoked or lost required access, so systemd stays stopped instead of restarting in a loop until you re-authorize), keep Ubuntu's `needrestart` from interrupting active agent runs during package upgrades, and start the service:

```bash
ssh "otti@${SERVER_IP}" "sudo tee /etc/systemd/system/otti-worker.service >/dev/null" <<EOF
[Unit]
Description=Octomerge worker (${WORKER_LABEL})
Wants=network-online.target
After=network-online.target docker.service

[Service]
User=otti
WorkingDirectory=/home/otti
Environment=HOME=/home/otti
Environment=PATH=/home/otti/.bun/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/home/otti/.bun/bin/otti-worker start --label ${WORKER_LABEL} --description "Hetzner Cloud VPS (${WORKER_LABEL})" --base-url https://octomerge.dev
Restart=always
RestartSec=5
RestartPreventExitStatus=78
TimeoutStopSec=90

[Install]
WantedBy=multi-user.target
EOF

ssh -n "otti@${SERVER_IP}" 'echo '\''$nrconf{override_rc}{qr(^otti-worker\.service$)} = 0;'\'' | sudo tee /etc/needrestart/conf.d/otti-worker.conf >/dev/null'

ssh "otti@${SERVER_IP}" 'sudo systemctl daemon-reload && sudo systemctl enable --now otti-worker'
```

## 5. Verify the worker is live

On your computer, if `otti` is signed in there, or in any Octomerge chat:

```bash
otti account status --json
otti account workers list
```

Your worker should appear as `connected`, as it does in **Settings → Workers**. The worker connects outbound over HTTPS, so you do not need to open any inbound firewall ports for Octomerge.

## Delete the VPS

Before deleting the server, remove the worker from Octomerge while it is still connected:

```bash
otti account workers remove "$WORKER_LABEL" --sign-out-machine
```

Or open **Shut down or remove…** in its settings under **Settings → Workers**, and choose **Remove it** and **Sign the whole machine out** (**Revoke the sign-in** when only the worker uses it).

Either publishes the local changes of its checkouts first, so your other workers and Octomerge storage have them. Then it stops the worker, deletes its files on the server, takes it off your lists and signs the server out. When it can't publish everything, it changes nothing and says what is missing.

Once it says that the worker is removed and its files are deleted, delete the server:

```bash
hcloud server delete "$WORKER_LABEL"
```

## Troubleshooting

- **Check service status and logs:**
  ```bash
  ssh "otti@${SERVER_IP}" 'sudo systemctl status otti-worker --no-pager; sudo journalctl -u otti-worker -n 50 --no-pager'
  ```
- **Service exited with `status=78/CONFIG`:** the sign-in was revoked or lacks Full access. Re-run step 3 (`auth start` / `auth finish`), then `ssh "otti@${SERVER_IP}" 'sudo systemctl start otti-worker'`.
- **Docker permission errors:** verify `otti` is in the `docker` group (`ssh "otti@${SERVER_IP}" 'id otti'`) and restart the service with `sudo systemctl restart otti-worker`.
