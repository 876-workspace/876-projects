# Installing the daemon on another machine

Adding a second machine (a headless build box, workstation, or additional agent host) lets you inspect its capacity, processes, and account status in `/fleet`, offload heavy `pnpm` checks (`eight76 heavy --on <machine>`), and run local or T3 delegations from that machine while pooling quota windows with the rest of your workspace.

Related guides: [Machines and the fleet view](./machines-and-fleet-view.md) · [T3 setup with several accounts](./t3-multi-account-setup.md) · [Accounts and quota windows](./accounts-and-quota-windows.md) · [The heavy-work queue and operation locks](./heavy-queue-and-locks.md) · [Fleet documentation index](./README.md)

## 1. Prerequisites and CLI/MCP wrappers

On the new machine, ensure **Node.js**, **`pnpm`**, and **`git`** are installed, along with any coding harnesses (such as Claude Code, Codex, Antigravity, OpenCode, Cline, Gemini CLI) or T3 Code environments you plan to run there.

Harness hooks, the MCP launcher, and the `eight76` CLI execute **prebuilt bundles** (`cli/dist/cli.js` and `mcp/dist/index.js`) so runtime hooks never compile TypeScript on the fly (`scripts/agent-tools/README.md`):

```bash
pnpm install
pnpm agent-tools:build
scripts/agent-tools/install.sh
```

- `pnpm agent-tools:build` compiles the CLI and MCP bundles atomically into `.next` staging directories and swaps them into `dist/`, writing `dist/build-info.json` with a Git-content `sourceHash`.
- `scripts/agent-tools/install.sh` installs the `eight76` and `876-projects-mcp` wrappers into `~/.local/bin` (override with `BIN_DIR=/some/dir`), baking in the repository checkout path (override at runtime with `PROJECTS_REPO_DIR`). Make sure `~/.local/bin` is on your `PATH`.
- Non-hook `eight76` commands emit a one-line stderr warning if the built `cli/dist` or `mcp/dist` falls behind `cli/src`, `mcp/src`, or `sdk/src`; rerun `pnpm agent-tools:build` after pulling changes.

## 2. Authenticate the machine

Credentials are written to `~/.config/876/credentials.json` with mode `0o600`. Choose whichever login method matches your environment:

### Interactive or headless OAuth (`eight76 connect`)

```bash
# Browser PKCE flow (default origin https://projects.87six.dev, or pass your server URL)
eight76 connect --url <origin>

# Headless / SSH session without a local browser
eight76 connect --url <origin> --device
```

`eight76 connect` stores an OAuth session (`accessToken`, `refreshToken`, `expiresAt`, scope `projects.mcp projects.sessions offline_access`) in `~/.config/876/credentials.json`, then runs harness setup and health checks.

### Platform key (`eight76 login`)

```bash
eight76 login --org <organizationId> [--project <projectKey>] [--key <platformKey>] [--projects-url <url>] [--user <userId>]
```

This writes a `version: 1` platform-key credential entry targeting `--projects-url` (or `PROJECTS_API_URL`, defaulting to `https://876-projects-api.vercel.app`).

## 3. Configure harnesses, profiles, and accounts

1. **Wire harness MCP entries and hooks**:
   ```bash
   eight76 setup
   ```
   `eight76 setup` (`[--yes|-y] [--harness <id>...] [--local [--repo <path>]] [--dry-run]`) detects installed harnesses and writes the `876-projects` MCP registration and lifecycle hooks, saving a one-time `<config>.876-backup` before modifying existing files. Use `eight76 mcp status`, `eight76 mcp sync`, or `eight76 mcp doctor` to inspect or repair MCP config at any time; `SessionStart` hooks also auto-repair broken MCP paths.
2. **Add launch profiles (`~/.876/profiles.json`)**:
   Each host defines its own launch profiles (`eight76 profiles add <name> --harness <harness> --model <model> ...`), because executable paths, accounts, and memory headroom can differ per machine.
3. **Register local provider accounts (`~/.876/accounts.json`)**:
   Run `eight76 accounts detect --apply` (or `eight76 accounts add` / `eight76 accounts map`) so the daemon can map local config directories to shared logical accounts across machines. See [Accounts and quota windows](./accounts-and-quota-windows.md) and [T3 setup with several accounts](./t3-multi-account-setup.md).

## 4. Configure `~/.876/machine.json` (optional)

Before starting the daemon, you can create `~/.876/machine.json` (`cli/src/daemon/machine.ts`) to set the machine's fleet label, role, and git workspace roots:

```json
{
  "label": "build-box-1",
  "role": "agents",
  "roots": ["/home/deploy/projects"]
}
```

| Field | Default | Purpose |
| --- | --- | --- |
| `label` | `os.hostname()` | Human-readable machine name displayed in `/fleet`, `/agents`, and MCP output. Keep labels unique per organization so `eight76 heavy --on <label>` and `--machine <label>` resolve unambiguously (`projects/machine-ambiguous` otherwise). |
| `role` | `"agents"` | `"agents"` for a dedicated worker/build host, or `"interactive"` for a workstation. |
| `roots` | `["~/projects"]` | Directories scanned (`warmCheckouts`, max depth 3, max 2000 directories / 200 checkouts) to map local repositories by `origin` remote URL. Set this to every directory containing checkouts you want remote heavy jobs (`eight76 heavy --on`) to target. |

## 5. Never copy `~/.876/` between machines

Each machine generates its own cryptographic identity and enrollment token (`cli/src/daemon/machine.ts`, `cli/src/daemon/machine-monitor.ts`):

- **`~/.876/machine-id`** (mode `0o600`): generated UUID identifying this host.
- **`~/.876/machine-credential.json`** (mode `0o600`): stores `{ machineId, credential, accountRefSalt }`. The daemon generates a `machine_<base64url>` credential and saves it locally **before** calling `POST /v1/organizations/:organizationId/delivery/machines/enroll` so interrupted enrollments reuse the same pending credential rather than minting orphan tokens.
- **OS fingerprint binding**: Every enrollment and heartbeat includes `facts.osFingerprint` — a SHA-256 hash of `(platform, arch, machineIdentifier)` using `/etc/machine-id` on Linux or `(cpuModel, firstNonInternalMac)` on other platforms.
  - Enrolling an existing `machineId` from a host with a different `osFingerprint` fails with `fingerprint-conflict`.
  - Re-enrolling an active machine requires presenting the matching `x-876-machine-token` stored as a SHA-256 `tokenHash` in `MachineEnrollment`.
  - Heartbeats (`POST /delivery/machines/:machineId/heartbeat`) and cleanup reports authenticate with `x-876-machine-token` and verify `osFingerprint`.

> **Cloning a VM or disk image:** Remove `~/.876/machine-id` and `~/.876/machine-credential.json` on the clone (and regenerate `/etc/machine-id` on cloned Linux images, e.g. via `systemd-machine-id-setup` after truncating `/etc/machine-id`) before starting the daemon. Otherwise the clone will collide on `machineId` or fail `osFingerprint` validation.

## 6. Install and manage the daemon service

Run `eight76 daemon install` to register and start the OS user service (`cli/src/daemon/service.ts`):

```bash
eight76 daemon install
eight76 daemon status
```

| Platform | Service manager | Unit / plist path | Service configuration |
| --- | --- | --- | --- |
| **Linux** | `systemd --user` | `~/.config/systemd/user/eight76-daemon.service` | Runs `<node> <daemonEntry>` (`cli/dist/daemon.js` via `daemonEntryOf` in `cli/src/daemon/hook.ts`), `Restart=on-failure`, `RestartSec=5`, `OOMScoreAdjust=-500`; runs `systemctl --user daemon-reload` and `enable --now`. |
| **macOS** | `launchd` | `~/Library/LaunchAgents/com.876.eight76-daemon.plist` | Label `com.876.eight76-daemon`, runs `<node> <daemonEntry>` (`cli/dist/daemon.js`), `RunAtLoad=true`, `KeepAlive` on non-zero exit (`SuccessfulExit=false`); runs `launchctl bootstrap gui/<uid>`. |

On headless Linux hosts where the daemon should stay running after you disconnect from SSH, enable user lingering so `systemd --user` stays active outside login sessions:

```bash
loginctl enable-linger "$USER"
```

Other daemon lifecycle commands (`cli/src/daemon/commands.ts`):

- `eight76 daemon start` — starts the daemon if not already listening on the Unix socket.
- `eight76 daemon stop` — requests clean shutdown over the socket.
- `eight76 daemon status [--json]` — checks daemon PID, version, tracked processes, outbox depth, last API error, and RSS memory.
- `eight76 daemon run` — runs the daemon in the foreground (logs to stderr and rotating log file).
- `eight76 daemon uninstall` — disables/unloads (`systemctl --user disable --now` on Linux, `launchctl bootout` on macOS) and removes the service definition.

Runtime files live in `~/.876/daemon/` by default (override with `PROJECTS_DAEMON_DIR`): `daemon.sock`, `daemon.lock`, `journal.jsonl`, `state.json`, `outbox.jsonl`, `daemon.log` (rotates at 5 MB, keeping 2 rotated files), `runs/`, and `t3-bindings.json`.

Once running, the daemon ticks heartbeats every 60 seconds (`HEARTBEAT_MS = 60_000`), syncs local accounts on enrollment (`onEnrolled`), and polls `GET /delivery/daemon/commands?machineId=<id>` every 30 seconds (`COMMAND_POLL_MS = 30_000`) for remote heavy verification jobs (`heavy_job`, skipped while draining).

## 7. Verify installation and handle revocation

Run `eight76 doctor` on the new machine to validate everything end-to-end:

```bash
eight76 doctor
eight76 daemon status
```

`eight76 doctor` verifies:
- Credentials file existence and `0o600` permissions.
- Access token freshness / refreshability (for `connect`) or service-token exchange (for `login`).
- Workspace API reachability and server commit version.
- CLI and MCP build provenance (`current` vs `stale` / `missing`).
- Harness MCP registrations and hook presence.

Open `/fleet` in the web app or ask an agent with MCP access to run `eight76 fleet`: the new machine appears as **Online** once its first heartbeat succeeds (`sampledAt` within 180 seconds).

If a machine credential is compromised or retired, revoke it via `POST /v1/organizations/:organizationId/delivery/machines/:machineId/revoke`. Revocation sets `revokedAt` on `MachineEnrollment` (without clearing `sampledAt`), immediately rejecting heartbeats and remote targeting (`projects/machine-offline`: `"Target machine credential has been revoked."`) while `Machine.online` ages out after the 180-second `sampledAt` TTL. To re-enroll the host after revocation, remove **both** `~/.876/machine-credential.json` and `~/.876/machine-id` before restarting the daemon (removing only `machine-credential.json` fails `enrollMachine` with `"Existing machine credential is missing, invalid or revoked."`).
