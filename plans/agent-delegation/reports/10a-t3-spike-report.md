# Phase 10a report — T3 Code verification spike

Status: complete
Worker: Antigravity / Gemini 3.8 Flash / high
Started: 2026-11-09T03:16:23Z Ended: 2026-11-09T03:26:30Z

## Summary

Completed the Chunk 10a verification spike investigating T3 Code compatibility from T3's source repository at commit `d0f1f7200dce1229f75314b3d9eb1d7ac3abb607` (with local CLI binary `t3 v0.1.6`). All five architectural questions were answered with concrete file paths and line numbers, and the "Verified facts" section of `plans/agent-delegation/decisions/D15-t3-code-compatibility.md` was updated. Outside-agent MCP integration is feasible: T3 exposes standard HTTP MCP tools (`t3_thread_launch`, `t3_thread_wait`, `t3_thread_read`, `t3_thread_interrupt`, `t3_pending_request`) and supports non-interactive pairing via PKCE and pairing-code grant without a browser session. Part 2 is feasible and requires adding `@modelcontextprotocol/client` (2.0.0) to `cli/package.json`, implementing `eight76 t3 connect` for pairing token acquisition stored in `~/.876/t3-credentials.json` (0600), implementing the daemon runtime adapter in `cli/src/daemon/runtimes/t3.ts`, and verifying it against an in-process fake T3 MCP server.

## Changes

| Path                                                            | Change                                                                                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `plans/agent-delegation/decisions/D15-t3-code-compatibility.md` | Added "Verified facts" section answering questions 1–5 from T3 Code source commit `d0f1f7200dce1229f75314b3d9eb1d7ac3abb607`. |
| `plans/agent-delegation/reports/10a-t3-spike-report.md`         | Created verification spike report documenting findings, feasibility, and Part 2 requirements.                                 |

## Contracts added or changed

None (investigation and decision documentation only; no product code or schema modifications in Chunk 10a).

## Decisions taken during implementation

- Cloned T3 Code's repository outside the project workspace into `/tmp/t3code-src` at commit `d0f1f7200dce1229f75314b3d9eb1d7ac3abb607`.
- Kept all interactions with the local `/root/.local/bin/t3` CLI strictly read-only (`--version`, `--help`, `auth --help`, `environment --help`, `auth session issue --help`); never initiated threads, pairings, or state changes.
- Evaluated provider configuration handling:
  - Claude sessions in T3 do not receive `settingSources`, so user hooks and user/project MCP servers are not loaded into query sessions.
  - Codex sessions merge T3 MCP entries on top of `~/.codex/config.toml`, preserving existing MCP servers.
  - Cursor sessions merge `settingSources` with T3's MCP servers.
  - OpenCode sessions preserve existing servers via dynamic `client.mcp.add`.
  - ACP sessions receive T3's servers directly via `session/new` / `load` / `resume` / `fork`.
- Confirmed that neither `t3_thread_launch` nor `delegate_task` allows injecting custom environment variables or MCP servers per thread or per project; child sessions must attach to 876 via `876 brief: <id>` in the initial prompt message.
- Determined that token refresh is not supported by T3's MCP OAuth server (only `grant_type: "authorization_code"`; tokens have a 30-day fixed lifetime), so Part 2 must handle token expiration gracefully by requiring re-pairing via `eight76 t3 connect`.

## Verification

| Command                                                                                                                                          | Result                                                   | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | --------------------------------------- |
| `git status`                                                                                                                                     | Main tree clean on branch `feature/agent-delegation`     | Observed                                |
| `free -m`                                                                                                                                        | Host memory: 7746 MB total, 2787 MB available            | Observed                                |
| `/root/.local/bin/t3 --version`                                                                                                                  | `t3 v0.1.6`                                              | Observed                                |
| `/root/.local/bin/t3 --help`                                                                                                                     | Displayed root CLI command structure and subcommands     | Observed                                |
| `/root/.local/bin/t3 auth --help`                                                                                                                | Displayed `pairing` and `session` management subcommands | Observed                                |
| `/root/.local/bin/t3 environment --help`                                                                                                         | Displayed `link`, `list`, `unlink` subcommands           | Observed                                |
| `git clone --depth 1 https://github.com/pingdotgg/t3code /tmp/t3code-src`                                                                        | Successfully cloned repository outside project tree      | Observed                                |
| `cd /tmp/t3code-src && git rev-parse HEAD`                                                                                                       | Commit `d0f1f7200dce1229f75314b3d9eb1d7ac3abb607`        | Observed                                |
| `pnpm exec prettier --check plans/agent-delegation/decisions/D15-t3-code-compatibility.md plans/agent-delegation/reports/10a-t3-spike-report.md` | Formatting clean on changed files                        | Observed                                |

## Out-of-scope edits

none

## Not done / remaining work

Phase 10 Part 2 implementation (to be executed in subsequent chunk):

- `cli/package.json`: Add dependency `@modelcontextprotocol/client` at version `2.0.0`.
- `cli/src/cli.ts`: Implement `eight76 t3 connect --url <environment url> --pairing-code <code>` non-interactive pairing flow.
- `cli/src/daemon/profiles.ts`: Add optional `runtime: "t3"` to `LaunchProfile`.
- `cli/src/daemon/runtimes/t3.ts`: Build `T3RuntimeAdapter` implementing launch (`t3_thread_launch`), binding (`authority: external`, `provider: t3`), observation (`t3_thread_wait` + `t3_thread_read(activity)`), and cancellation (`t3_thread_interrupt`).
- `cli/src/daemon/delegations.ts`: Dispatch to `t3` runtime when `profile.runtime === "t3"`.
- `cli/test/daemon/t3.test.ts`: Unit tests with in-process fake T3 MCP server.
- Documentation updates: `docs/architecture/harness-capture-contracts.md` § T3 Code and `docs/architecture/agent-delegation.md` § T3 compatibility.

## Notes for later phases

- **OAuth Endpoints for `eight76 t3 connect`**:
  1. `POST <url>/oauth/mcp/register`: Body `{ client_name: "876 Projects", redirect_uris: ["http://127.0.0.1/t3code-peer-link"] }`.
  2. `POST <url>/oauth/mcp/decision`: Body `{ authorization: { response_type: "code", client_id, redirect_uri, code_challenge, code_challenge_method: "S256", state, resource: "<url>/mcp" }, decision: { _tag: "pairing-code", code: pairingCode, access: "approval-required" } }`. Returns `{ redirectTo }`.
  3. `POST <url>/oauth/mcp/token`: Body `{ grant_type: "authorization_code", code, redirect_uri, client_id, code_verifier, resource: "<url>/mcp" }`. Returns `{ access_token, token_type: "Bearer", expires_in, scope }`.
- **Token Expiration**: The bearer token is valid for 30 days. There is no refresh token endpoint. When expired, return typed preflight error `projects/t3-not-connected` per `guidance/errors.md`.
- **Status Mapping**:
  - `completed` -> `exited` (`completed`)
  - `failed` / `rolled_back` -> `exited` (`error`)
  - `interrupted` / `cancelled` -> `exited` (`interrupted`)
- **Long Poll**: Keep each `t3_thread_wait` call timeout ≤ 10 minutes (`timeoutMs: 600000`), looping and emitting heartbeats while status is in active run states (`preparing`, `queued`, `starting`, `running`, `waiting`).

## Orchestrator review

Verdict: **accepted** (2026-11-09). Spot-checked at T3 commit d0f1f720: `t3_thread_launch` is registered in `apps/server/src/peer/RemoteDelegation.ts:263`; `providerInstances` settings at `packages/contracts/src/settings.ts:1456` (±1 line). Part 2 (10b) feasible as described.
