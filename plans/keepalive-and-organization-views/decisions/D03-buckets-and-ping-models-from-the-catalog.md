# Buckets and ping models come from the bucket catalog

## Context
`cli/src/daemon/buckets.json` lists buckets per harness with a `probeModel`. It still lists the separate Argon bucket and a withdrawn Gemini model.

## Decision
`probeModel` becomes the ping model and effort for each bucket:

| Harness | Bucket | Ping model | Effort |
|---------|--------|-----------|--------|
| claude | claude | claude-haiku-5-5 | low |
| codex | codex | gpt-6-luna | low |
| agy | gemini (Argon folded in) | gemini-4-hydrogen-low | low (in the model name) |
| agy | claude | claude-sonnet-5-5-low, only if `agy models` still offers it | low |

The `argon` row is removed, and its models move into the `gemini` row. A bucket whose ping model isn't offered is skipped and logged once a day, never retried every 5 minutes. A user override in `~/.876/buckets.json` still wins.

## Rationale
A merged bucket or a withdrawn model is a data change, not code.

## Consequences
On 2026-12-03 `agy models` listed no Claude models. The agy Claude row stays, but it is skipped until the model is offered again.
