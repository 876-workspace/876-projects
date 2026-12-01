---
target: Fleet / Fleet board and admission
status: draft, unpublished
---

# The fleet board and admission

Every heavy job on every machine goes through one shared board, so two orchestrators cannot take the last slot or fill a machine's memory.

## Execution requests

Starting a worker posts an execution request. A request is in one of these states: waiting, claimed, running, finished, cancelled or expired. Requests expire after 2 hours. A machine claims a request atomically: only one claim of the last slot succeeds. The daemon acknowledges only once the process exists. If the claiming orchestrator dies, or the machine reboots, the lease lapses, is checked against the machine's reported processes, and the request is reassigned.

Admission waits for a free slot or enough memory. It ranks accounts by fresh readings (under 15 minutes old). It never refuses a launch because of recorded quota.

A request that waits shows a reason code, such as `MEMORY_PRESSURE`. Waiting happens in the daemon (`--max-wait`), not in an agent. Longer waits age upward so nothing starves.

## Exit classes

A finished request is classified: completed, failed, cancelled, quota, auth, OOM, external kill, machine lost or unknown. An OOM kill is never read as quota.

## Heavy operations

`eight76 heavy --class check|test|build|migrate|deploy -- <command>` takes a lease before running. If the same commit, tree hash, command and environment already ran, the result is reused. Ten concurrent identical checks run once. Measured memory per repository sizes the next request.

## Seeing the board

- `eight76 fleet board`: open requests.
- `eight76 fleet status`: machines and accounts. Both read the server (everything you may see). `--local` reads this machine only. If the server is unreachable they print one line and fall back to local.
- The Fleet pages in the app: **Machines** (state, load per core, running and waiting workers, reserved memory), **Usage** (each account once, percent left per window, reset countdown, freshness, which machine is collecting, and a change-only sparkline) and **Queue** (every open request, running first, then longest waiting, with the reason). Pages refresh every 60 seconds.

Machine states are online, degraded, at capacity, draining, stale and offline. A window with no percent shows "No percent". A sparkline needs at least two recorded points. Collector health on the page shows only whether a machine holds the collection lease. Daemon-side states such as failing are not sent to the server yet.

## The live view

The live view has a Me / Organization switch (default Me) and groups sessions by user, then project, then machine. Group headers count running (active or idle) and stalled separately. "Group by machine" restores the flat view. Until the server fills in the session's user, everything appears under the viewer.

Defects fixed in the live view: sessions whose owner is gone end as `lost` after 15 minutes without activity, and `eight76` can cancel them through the server; starting with an explicit Project reaches the API even with an existing hook binding; naming an Issue at start moves the session there; shell subprocesses are no longer counted as workers; sessions of a finished Run end with it; and session lists and `session.end` replies are bounded in size.
