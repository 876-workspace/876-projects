# @876/live-runtime

Resident Live admission runtime: the local broker plus the universal fail-closed guard (PROJ-753 Phase 1).

## Binaries

```bash
876-broker serve [--data-dir DIR] [--socket PATH]   # resident daemon (Unix socket / named pipe)
876-broker status [--socket PATH]                   # bindings/proofs/canary/revocation counts
876-broker admission --execution <id>               # one-line state[:reason]; informational, never fails
876-broker acknowledge --execution <id> --reason <text>  # clear a bypass revocation (human only)

876-guard pretooluse <harness> [--hold-ms N]  # hook entry; stdin JSON
876-guard session-start <harness>             # canary hello + worker self-attach; never blocks
876-guard mirror-todos <harness>              # native todo mirror; never blocks
# <harness>: claude-code | codex | muse-code | gemini-cli | cursor | copilot-cli
```

The guard denies with exit code 2 plus a short stderr reason on all three harnesses (uniform, no JSON-shape failure mode) and allows with exit 0 and empty output — never a grant, so the harness permission flow still decides. Session-start always exits 0; enforcement lands on the first tool call.

## Flow

PreToolUse → adapter parse → canary hello → classify → broker check:

- control-plane / read-only tools run regardless of admission (the broker still ledgers the real verdict);
- mutating / spawn tools run only while admitted, else the guard holds up to 20 s while the broker re-derives, then denies with a factual reason;
- every internal failure (malformed input, unknown harness, broker error, timeout) denies a mutating call.

The broker caches short-lived signed proofs (30 s TTL), serves the last proof inside the 120 s offline grace, ledgers every decision to `guard-decisions.jsonl`, and revokes executions with reconciled bypasses until a human acknowledges them. Bindings live in `bindings.json`; native-session identity in `native-sessions/<harness>/<id>.json` (identity only, no secrets or payloads).

## Environment

- `PROJECTS_BROKER_SOCKET` — broker socket override (tests, multi-tenant hosts).
- `PROJECTS_API_URL`, `PROJECTS_ORGANIZATION_ID`, `PROJECTS_BROKER_TOKEN` (or `PROJECTS_DELEGATION_TOKEN`) — server projection client.
- `PROJECTS_EXECUTION_ID`, `PROJECTS_DELEGATION_TOKEN` — worker execution proof (launcher-injected; harvested by session-start for self-attach).

## Install, certify, provenance

- `876 projects init [--guard-harness <key>...] [--guard-scope <user|project|managed>]` installs guard hooks (idempotent JSON merge; managed scope refuses with per-harness guidance unless given an explicit path) plus warn-only git hooks. `876 projects doctor` reports install state.
- `876 certify <harness>` runs the 22-case fake-harness failure-injection matrix across guard failure, infrastructure, silent absence, tool coverage, lifecycle, repair, reconciliation, and soak (spawn case only where the spawn-tool name is first-party proven). `--save` writes the signed capability record; `876 registry` lists it. (guard failure, infrastructure, silent absence, tool coverage, lifecycle, repair, reconciliation, soak). It certifies the runtime at L1; L2 needs real-harness execution proof (Phase 2).
- Worker commits are stamped with `876-Execution` (+ informational `876-Admission`) trailers by the installed `prepare-commit-msg` hook. `876 provenance check --base <sha> --head <sha>` verifies stamped commits against server truth (execution exists, same project, observer attached, activity within ±1 h); repos enroll via `.876/provenance.json`. Unstamped commits pass as human work in v1.

## v1 limits (honest)

- Managed hook layers are admin-owned; the installer never guesses their paths.
- Interactive roots without launcher env cannot self-attach or stamp commits yet.
- OpenCode and Cline have no guard adapter: in-process-only hooks with unproven session identity (L1 via launcher supervision plus provenance).
- The CI gate cannot see broker-local bypass revocations; broker-local revocation plus human acknowledgment is the v1 control.
- Attestation for failed provenance is branch-protection bypass (GitHub-logged) until the Projects attestation API lands.
