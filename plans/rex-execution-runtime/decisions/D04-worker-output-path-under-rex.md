# Worker output path under Rex

## Context

`startupTail`, `parseHarnessEnd` (quota and auth detection) and the Runtime Observer taps read `runLogPath(id)`. A Rex block owns the terminal, so output no longer lands in the run log by default.

## Decision

Recommended default, confirmed in Phase 1: the managed wrapper tees the harness output to `runLogPath(id)` while the block keeps its terminal, preserving the harness exit code (`set -o pipefail` semantics or the exit file). Headless harness modes keep their current flags. If Phase 1 shows tee changes a harness's behaviour (for example, it stops detecting a TTY it needs), use `rex block stream` into the run log instead and record that here.

## Consequences

Taps and log-tail classification work unchanged.
