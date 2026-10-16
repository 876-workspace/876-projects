# @876/live-runtime

Resident Live admission runtime: the local broker plus the universal fail-closed guard (PROJ-753 Phase 1).

## Binaries

```bash
876-broker serve [--data-dir DIR] [--socket PATH]   # resident daemon (Unix socket / named pipe)
876-broker status [--socket PATH]                   # bindings/proofs/canary/revocation counts
876-broker acknowledge --execution <id> --reason <text>  # clear a bypass revocation (human only)

876-guard pretooluse <claude-code|codex|muse-code> [--hold-ms N]  # hook entry; stdin JSON
876-guard session-start <claude-code|codex|muse-code>             # canary hello; never blocks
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
