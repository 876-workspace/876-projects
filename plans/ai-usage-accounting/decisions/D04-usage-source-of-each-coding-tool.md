# Usage source of each coding tool

## Context

A tool can report the same request in a session file, in telemetry, on its output and in its own total.

## Decision

| Tool | Main source | Second source | Only for checking |
| --- | --- | --- | --- |
| Claude Code | Session file and sub-agent files | `api_request` telemetry, also for background requests | `modelUsage` on the result line |
| Codex | `token_usage_record` | `token_count` events in older files | Running total |
| Grok | `turns` in `usage.json` | None | `session` in `usage.json` |
| OpenCode | Messages in `opencode.db` | None | None |
| Antigravity | Usage on the JSON output of a launched run | None | None |
| Others | None: unavailable | Self-report | None |

- A self-report counts only when nothing else exists for the execution.
- A source for checking is never added. It decides whether usage is complete.
- The live view keeps its own counts for display while a run is active. They are not stored as usage.

## Rationale

Local files held complete counts for Claude in this check, exist without setup, and can be read again. Telemetry is the only source for background requests.

## Alternatives considered

- **Telemetry first.** It misses everything before it was switched on, and lost batches cannot be read again.

## Consequences

Codex telemetry is not used. It lives in the user's own configuration and adds nothing to the records.
