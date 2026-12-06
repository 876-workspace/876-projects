# Remove the memory holds from launches and checks

Project: PROJ
Issue: PROJ-336
Goal: Worker delegation through the eight76 service

Owner, 2026-12-05 and 2026-12-06: nothing should stall waiting for memory. Remove the holds.

## Summary

The eight76 daemon holds a worker launch, and a check run through `eight76 heavy`, until memory is available. Nothing frees the memory, so work waits for tens of minutes. On 2026-12-06 two typechecks sat 35 minutes at 0% CPU on hz-main with 3.7 GB free against a 4055 MB floor, and another exited with code 75 after 1200 seconds. The board showed the worker as running throughout.

## Phases

| Phase | Issue | Brief |
| --- | --- | --- |
| 1 Remove the memory holds from launch and heavy admission | PROJ-336 | 01 |

## Out of scope

Slot limits, fair share, dependencies, scope conflicts and issue claims stay. Worker OOM score adjustment stays, so the kernel ends a worker before an orchestrator. The idle-agent reaper (`fleet-reap`) is unchanged.

## Checks

Scoped tests under `cli/` and `sdk/` for the files changed. No full typecheck or full suite per phase; the orchestrator runs them once after the change.