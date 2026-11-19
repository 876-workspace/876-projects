---
title: Agent daemon installation and machine enrollment runbook
summary: Install prebuilt CLI and MCP bundles, authenticate, configure machine roots, enroll with OS fingerprint verification, and run eight76 daemon as an OS user service.
layer: operations
kind: runbook
sources:
  - cli/src/daemon/service.ts
  - cli/src/daemon/machine.ts
  - cli/src/daemon/machine-monitor.ts
  - cli/src/daemon/commands.ts
  - cli/src/integration/doctor.ts
  - scripts/agent-tools/install.sh
replaces:
  - /root/projects/876-projects/docs/projects/fleet/daemon-install.md
  - /root/projects/876-projects/docs/projects/fleet/README.md
---

# Agent daemon installation and machine enrollment runbook

**Owner:** 876 Projects CLI / Fleet Runtime.

Adding a second machine (build box, workstation, or agent host) exposes its capacity, processes, and shared quota windows in `/fleet`, enables remote heavy verification (`eight76 heavy --on <machine>`), and lets the host execute managed or T3 delegations.

## Trigger and install steps

Ensure **Node.js**, **`pnpm`**, **`git`**, and any coding harnesses (Claude Code, Codex, Antigravity, OpenCode, Cline, Gemini CLI, or T3 Code) are installed. Hooks, MCP, and `eight76` execute **prebuilt bundles** (`cli/dist/cli.js`, `mcp/dist/index.js`) so runtime hooks never compile TypeScript on the fly.

{% steps variant="numbered" %}
{% step title="Build and install CLI and MCP wrappers" scope="operator" expanded=true %}
```bash
pnpm install
pnpm agent-tools:build
scripts/agent-tools/install.sh
```

`pnpm agent-tools:build` swaps bundles atomically into `dist/` with a Git-content `sourceHash` in `dist/build-info.json`. `scripts/agent-tools/install.sh` installs `eight76` and `876-projects-mcp` into `~/.local/bin` (override via `BIN_DIR`, override checkout path at runtime via `PROJECTS_REPO_DIR`). Ensure `~/.local/bin` is on `PATH`. Non-hook `eight76` commands warn on stderr whenever built `dist/` lags behind `cli/src`, `mcp/src`, or `sdk/src`.
{% /step %}

{% step title="Authenticate the machine" scope="operator" expanded=true %}
Credentials are saved to `~/.config/876/credentials.json` (`0o600`):

```bash
# Browser PKCE or headless --device OAuth (once server OAuth endpoints are live)
eight76 connect --url <origin> [--device]

# Platform-key login (writes version 1 credential)
eight76 login --org <organizationId> [--project <projectKey>] [--key <platformKey>] [--projects-url <url>] [--user <userId>]
```
{% /step %}

{% step title="Configure harnesses, profiles, accounts, and machine.json" scope="operator" expanded=true %}
1. Wire harness MCP entries and hooks: `eight76 setup` (`[--yes|-y] [--harness <id>...] [--local [--repo <path>]] [--dry-run]`, creating one-time `<config>.876-backup` files; inspect/repair with `eight76 mcp status|sync|doctor`).
2. Add host-local launch profiles (`~/.876/profiles.json`): `eight76 profiles add <name> --harness <harness> --model <model> ...`.
3. Register local provider accounts (`~/.876/accounts.json`): `eight76 accounts detect --apply` (or `add`/`map`).
4. Optionally create `~/.876/machine.json`:

```json
{
  "label": "build-box-1",
  "role": "agents",
  "roots": ["/home/deploy/projects"]
}
```

| Field | Default | Purpose |
| --- | --- | --- |
| `label` | `os.hostname()` | Unique fleet label per organization (`projects/machine-ambiguous` if duplicated) |
| `role` | `"agents"` | `"agents"` (worker/build host) or `"interactive"` (workstation) |
| `roots` | `["~/projects"]` | Directories scanned (`warmCheckouts`, depth 3, max 2,000 dirs / 200 checkouts) to map repositories for remote heavy jobs |
{% /step %}

{% step title="Install and start the OS daemon service" scope="operator" expanded=true %}
```bash
eight76 daemon install
eight76 daemon status
```

| Platform | Service manager | Unit / plist path | Configuration |
| --- | --- | --- | --- |
| Linux | `systemd --user` | `~/.config/systemd/user/eight76-daemon.service` | Runs `<node> <daemonEntry>` (`cli/dist/daemon.js`), `Restart=on-failure`, `RestartSec=5`, `OOMScoreAdjust=-500`; executes `systemctl --user daemon-reload` and `enable --now` |
| macOS | `launchd` | `~/Library/LaunchAgents/com.876.eight76-daemon.plist` | Label `com.876.eight76-daemon`, `RunAtLoad=true`, `KeepAlive` on non-zero exit (`SuccessfulExit=false`); executes `launchctl bootstrap gui/<uid>` |

On headless Linux hosts where the daemon must survive SSH logout, enable lingering:

```bash
loginctl enable-linger "$USER"
```

Lifecycle commands: `eight76 daemon start|stop|status [--json]|run|uninstall`. Runtime files live under `~/.876/daemon/` (override `PROJECTS_DAEMON_DIR`): `daemon.sock`, `daemon.lock`, `journal.jsonl`, `state.json`, `outbox.jsonl`, `daemon.log` (rotates at 5 MB, keeping `.1`/`.2`), `runs/`, and `t3-bindings.json`.
{% /step %}
{% /steps %}

## Health and dependencies

Run `eight76 doctor` and `eight76 daemon status` after installation:

- Verifies `~/.config/876/credentials.json` existence and `0o600` permissions, token freshness/exchange, API reachability, CLI/MCP build currency, and harness MCP/hook wiring.
- Once running, the daemon ticks heartbeats every 60 seconds (`HEARTBEAT_MS = 60_000`), syncs local accounts on enrollment (`onEnrolled`), and polls `GET /delivery/daemon/commands?machineId=<id>` every 30 seconds (`COMMAND_POLL_MS = 30_000`). The machine appears **Online** in `/fleet` and `eight76 fleet` once `sampledAt` is within 180 seconds.

## Roll back and recovery

{% callout type="caution" title="Never copy ~/.876/ between machines or cloned VMs" %}
Each host generates its own `~/.876/machine-id` (`0o600`) and `~/.876/machine-credential.json` (`0o600`, `{ machineId, credential, accountRefSalt }`) bound to `facts.osFingerprint` (SHA-256 of platform, arch, and `/etc/machine-id` on Linux or CPU model + first non-internal MAC on macOS). On cloned VMs or disk images, remove `~/.876/machine-id` and `~/.876/machine-credential.json` and regenerate `/etc/machine-id` (`systemd-machine-id-setup`) before starting the daemon.
{% /callout %}

{% steps variant="numbered" %}
{% step title="Revoke a compromised or retired machine credential" scope="operator" expanded=true %}
Call `POST /v1/organizations/:organizationId/delivery/machines/:machineId/revoke`. Revocation sets `revokedAt` on `MachineEnrollment`, immediately rejecting heartbeats and remote targeting (`projects/machine-offline`) while `Machine.online` expires after the 180-second TTL.
{% /step %}

{% step title="Re-enroll a revoked host cleanly" scope="operator" expanded=true %}
Delete **both** `~/.876/machine-credential.json` and `~/.876/machine-id` before restarting the daemon. Deleting only `machine-credential.json` fails `enrollMachine` because the existing `machineId` still expects its previous `x-876-machine-token`.
{% /step %}
{% /steps %}

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Enrollment fails with `fingerprint-conflict` | `~/.876/machine-id` was copied from another host or VM clone | Delete `~/.876/machine-id` and `machine-credential.json`, regenerate `/etc/machine-id` if cloned, and restart daemon |
| `enrollMachine` fails with missing/revoked credential | Only `machine-credential.json` was removed while `machine-id` remained | Remove both `machine-credential.json` and `machine-id`, then restart daemon |
| Remote targeting fails with `projects/machine-ambiguous` | Two machines share the same `label` in `~/.876/machine.json` | Assign a unique `label` per organization and wait for the next heartbeat |
| Daemon stops after SSH disconnect on Linux | `systemd --user` lingering is disabled | Run `loginctl enable-linger "$USER"` |

## Settings and sources

Environment variables: `BIN_DIR`, `PROJECTS_REPO_DIR`, `PROJECTS_API_URL`, `PROJECTS_DAEMON_DIR`, `PROJECTS_WEB_URL`.

{% source path="cli/src/daemon/service.ts" role="owner" /%}
{% source path="cli/src/daemon/machine.ts" role="owner" /%}
{% source path="cli/src/daemon/machine-monitor.ts" role="owner" /%}
{% source path="cli/src/daemon/commands.ts" role="owner" /%}
{% source path="cli/src/integration/doctor.ts" role="owner" /%}
{% source path="scripts/agent-tools/install.sh" role="owner" /%}
