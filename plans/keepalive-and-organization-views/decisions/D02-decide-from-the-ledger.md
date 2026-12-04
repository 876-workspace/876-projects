# Decide from the usage ledger, ping once per bucket

## Context
A ping costs quota. An idle agy or Codex window reports 0% used with a reset that slides to "read time + 5 h", so a future reset alone doesn't prove a window is running.

## Decision
The daemon decides from the usage ledger, without a model call, using the rules in `window-active`: a window is running when used > 0 and its reset is in the future, or a ping was sent in the last 5 hours and the ledger agrees. When the reading is older than 30 minutes, read that account first and decide again. Limits: 15 minutes between pings for one bucket, 3 per 4 hours, and once per 5 hours with no fresh reading. The ping sends `ping` with a system prompt that asks for `pong`, with no tools, MCP, hooks or project files, and records the outcome (ok, quota-exhausted, auth, error) in the ledger.

## Rationale
These rules already run on hz-main without waste. Porting them keeps the behaviour and drops the Python.

## Alternatives considered
- A timer every 5 hours: drifts from real windows and pings while a window is running.

## Consequences
The decision function is pure and tested with ledger fixtures.
