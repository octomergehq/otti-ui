---
title: Run a worker on a Google Cloud VM
description: Set up a Google Cloud Compute Engine VM as a worker with gcloud, for people with monthly cloud credits.
checked: 2026-12-28
place: Google Cloud VM
cost: Paid from your Google Cloud credits
available: Always on, or stopped when idle
why: For people and teams with monthly Google Cloud credits.
---

A [worker](https://docs.octomerge.dev/get-started/add-worker) is a computer that runs your agents' commands and keeps a copy of your projects. If you have monthly Google Cloud credits (such as startup credits, free-trial credits, or an organization billing account), Compute Engine gives you an always-on Ubuntu 24.04 VM with full Docker support. Without credits, a [Hetzner Cloud VPS](/blog/guides/hetzner-vps-worker) is usually cheaper for an always-on worker.

## What you need

- A terminal on a Mac or Linux. On Windows, use [WSL](https://docs.octomerge.dev/get-started/windows-worker#install-wsl-and-ubuntu).
- A Google Cloud project with billing enabled and the Compute Engine API turned on (`gcloud services enable compute.googleapis.com`).
- The [`gcloud`](https://cloud.google.com/sdk/docs/install) CLI installed and signed in (`gcloud auth login` and `gcloud config set project <PROJECT_ID>`).
- Optional: [`otti`](https://docs.octomerge.dev/cli/otti) installed and signed in on your computer, to check, sync and remove the worker from your terminal. **Settings → Workers** does all three too.

## 1. Create the Ubuntu 24.04 VM

Create a VM with `e2-standard-2` (2 vCPU, 8 GB RAM — or `e2-standard-4` for 4 vCPU / 16 GB RAM, or `t2a-standard-2` with `--image-family=ubuntu-2404-lts-arm64` for Arm64):

```bash
VM_NAME="gcp-1"
ZONE="us-central1-a"

gcloud compute instances create "$VM_NAME" \
  --zone="$ZONE" \
  --machine-type=e2-standard-2 \
  --image-family=ubuntu-2404-lts-amd64 \
  --image-project=ubuntu-os-cloud \
  --boot-disk-size=50GB \
  --boot-disk-type=pd-balanced
```

The worker connects outbound over HTTPS, so you do not need to open any extra VPC firewall ports.

## 2. Bootstrap the VM over SSH

Install Docker, Node.js 24, a dedicated `otti` user with `sudo` and `docker` group access, Bun, and Octomerge's two command-line tools: `otti-worker`, which runs the worker, and `otti`, which works with your account:

```bash
gcloud compute ssh "$VM_NAME" --zone="$ZONE" --command='sudo bash -s' <<'EOF'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  curl ca-certificates git unzip jq sudo gnupg \
  docker.io docker-compose-v2 docker-buildx

# Node.js 24 LTS
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y -qq nodejs

# Dedicated non-root worker user with sudo and docker access
if ! id -u otti >/dev/null 2>&1; then
  useradd -m -s /bin/bash otti
fi
usermod -aG sudo,docker otti
printf 'otti ALL=(ALL) NOPASSWD:ALL\n' > /etc/sudoers.d/otti
chmod 0440 /etc/sudoers.d/otti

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

Start device authorization on the VM without holding SSH open:

```bash
gcloud compute ssh "$VM_NAME" --zone="$ZONE" --command='
  sudo -u otti -H bash -lc '\''export PATH="$HOME/.bun/bin:$PATH"; otti-worker auth start --no-open --no-qr --json'\''
'
```

- If `status` is `"current"`, the VM already has a valid Full-access sign-in — skip to step 4.
- Otherwise, `auth start` stores the secret `deviceCode` strictly on the VM in a `0600` pending-auth file (`/home/otti/.config/otti/pending-auth.json`) and prints `verificationUriComplete` and `userCode` without exposing `deviceCode`.

Open `verificationUriComplete` in your browser and click **Approve Full access**: the agents on this VM work with your whole account, its secrets included. Then finish authorization:

```bash
gcloud compute ssh "$VM_NAME" --zone="$ZONE" --command='
  sudo -u otti -H bash -lc '\''export PATH="$HOME/.bun/bin:$PATH"; otti-worker auth finish --json'\''
'
```

## 4. Install and enable the systemd service

Install `/etc/systemd/system/otti-worker.service` with `RestartPreventExitStatus=78` (exit code `78` means the sign-in was revoked or lost required access, so systemd stays stopped until you re-authorize):

```bash
gcloud compute ssh "$VM_NAME" --zone="$ZONE" --command="sudo tee /etc/systemd/system/otti-worker.service >/dev/null" <<EOF
[Unit]
Description=Octomerge worker (${VM_NAME})
Wants=network-online.target
After=network-online.target docker.service

[Service]
User=otti
WorkingDirectory=/home/otti
Environment=HOME=/home/otti
Environment=PATH=/home/otti/.bun/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/home/otti/.bun/bin/otti-worker start --label ${VM_NAME} --description "Google Cloud VM (${VM_NAME}, ${ZONE})" --base-url https://octomerge.dev
Restart=always
RestartSec=5
RestartPreventExitStatus=78
TimeoutStopSec=90

[Install]
WantedBy=multi-user.target
EOF

gcloud compute ssh "$VM_NAME" --zone="$ZONE" --command='
  echo '\''$nrconf{override_rc}{qr(^otti-worker\.service$)} = 0;'\'' | sudo tee /etc/needrestart/conf.d/otti-worker.conf >/dev/null
  sudo systemctl daemon-reload
  sudo systemctl enable --now otti-worker
'
```

## 5. Verify the worker is live

On your computer, if `otti` is signed in there, or in any Octomerge chat:

```bash
otti account status --json
otti account workers list
```

Your worker should appear as `connected`, as it does in **Settings → Workers**.

## Stretch your credits (stop and start when idle)

You can stop the VM whenever you are not using it to pause vCPU and RAM charges (only persistent disk storage accrues while stopped):

```bash
otti workspace sync --worker "$VM_NAME"
gcloud compute instances stop "$VM_NAME" --zone="$ZONE"
```

When you start it again, `otti-worker` reconnects automatically on boot:

```bash
gcloud compute instances start "$VM_NAME" --zone="$ZONE"
```

While the VM is stopped, chats assigned to it pause until you start the VM again.

## Delete the VM

Remove the worker from Octomerge while it is still connected:

```bash
otti account workers remove "$VM_NAME" --sign-out-machine
```

Or open **Shut down or remove…** in its settings under **Settings → Workers**, and choose **Remove it** and **Sign the whole machine out** (**Revoke the sign-in** when only the worker uses it).

Either publishes what the worker hasn't published yet, stops it, deletes its files on the VM, takes it off your account and signs the VM out. When it can't publish everything, it changes nothing and says what is missing.

Once it says that the worker is removed and its files are deleted, delete the VM:

```bash
gcloud compute instances delete "$VM_NAME" --zone="$ZONE"
```

## Troubleshooting

- **Check service status and logs:**
  ```bash
  gcloud compute ssh "$VM_NAME" --zone="$ZONE" --command='sudo systemctl status otti-worker --no-pager; sudo journalctl -u otti-worker -n 50 --no-pager'
  ```
- **Service exited with `status=78/CONFIG`:** the sign-in was revoked or lost Full access. Re-run step 3 (`auth start` / `auth finish`), then run `sudo systemctl start otti-worker` on the VM.
