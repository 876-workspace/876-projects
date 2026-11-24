# Phase 1: Workers survive, queue and report correctly

## Goal
A full run cannot take the machine down, and an orchestrator can trust what it is told about workers.

## Issues
PROJ-111, 112, 113, 114, 119, 128, 131, 136, 138. Read each with `projects_read`; their Proof lines are the acceptance criteria.

## Read first
`cli/src/daemon/queue.ts`, `machine.ts`, `state.ts`, `engine.ts`, `commands.ts`; `cli/src/cli.ts` (delegate, children, wait); `cli/src/heavy.ts`; `apps/api/src/modules/delivery/delivery.access-service.ts`, `delivery.notice-service.ts`, `delivery.completion.ts`.

## Work
1. Admission: per-machine worker cap and free-memory floor, checked at launch; excess launches queue and say why.
2. `--after` holds a launch until the named workers end (136); one running worker per account unless the profile allows more, with a clear message (119).
3. The daemon runs as a restarting systemd service with a clean environment; each worker has its own scope so a daemon crash leaves workers running; a lost process is marked lost within one heartbeat (112, 128).
4. A worker credential reads the Issues named in its Brief and the Run's Issue without an access request (113). Scope is those Issues only.
5. `children`, `delegation.get` and `delegate.wait` show the pending question and the command that answers it (114), and always the execution ID (138).
6. A finished Run completes when workers left open tasks, recording them as unfinished (131).

## Verification
Unit tests per item with a fake process table and memory reader. Negative test: a worker credential cannot read an Issue outside its Brief. Live check on foxy-boxy by the orchestrator: cap reached queues; daemon killed, worker survives; worker killed, shows lost.

## Report
`reports/01-workers-survive-report.md`
