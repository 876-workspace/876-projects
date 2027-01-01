# Findings of Phase 16

Defects and gaps seen while reading. None of them is repaired here. "Read" means that the code was read and nothing was run. The repository is public, so entries about rights name the place and what should hold, and no more.

## Urgent

### The session that an attempt moves

- **Where:** `placeBriefAttempt` in `apps/api/src/modules/delivery/delivery.execution-service.ts`, for the session that the request names as its own, also when `start` with a Brief reaches it.
- **What should happen:** the same question as for the parent, `sessionQuestion` in `agent-session.access.ts`.
- **How it was seen:** read. Sure for the route. Not confirmed for `start`: a call with a second account settles it.

### An Execution made directly in a Run

- **Where:** the route that creates an Execution in a Run, `apps/api/src/modules/delivery/delivery.routes.ts`.
- **What should happen:** it asks for the parent that it names, as the two routes of this phase do now.
- **How it was seen:** read. Sure. Phase 1 wrote it down too.

## Others

### A handoff stores its messages as they were sent

- **Where:** `reportHandoffItem` in `apps/api/src/modules/work-handoffs/work-handoffs.agent-service.ts`, and `recordActivity` in `work-handoffs.agent-repository.ts`, which writes the same `sessionNote`.
- **What should happen:** both texts go through the shared list.
- **How it was seen:** read. Sure.

### A stored reason is shorter than the notice

- **Where:** `DETAIL_MAX` in `sdk/src/agent-end-reason.ts`.
- **What is wrong:** the notice gives the whole reason now, and the record of the session keeps 140 characters of it, except for a limit and a sign-in. Who opens the session later sees the cut text.
- **What should happen:** somebody decides whether the record keeps the same length.
- **How it was seen:** read. Sure.

### A session ends before its Brief attempt is placed

- **Where:** `start` with a Brief in `apps/api/src/modules/agent-sessions/agent-session.service.ts`, the write with the text `Moved to a Brief attempt`.
- **What is wrong:** it commits before `startOnBrief` runs. When placing the attempt is then refused or answers busy, the session stays ended and no attempt takes its place.
- **What should happen:** both happen together, or the session ends only after the attempt exists.
- **How it was seen:** read. Sure about the order. Not run.

### The typecheck of the API needs more memory than Node gives

- **Where:** `typecheck` in `apps/api/package.json`.
- **What is wrong:** `tsc --noEmit` runs out of memory at the default heap. It passes with `--max-old-space-size=6144`, which CI sets and the script does not. `sdk` sets its own.
- **What should happen:** the script sets it.
- **How it was seen:** run, once.

### Text that was stored before

- **Where:** the notes, titles and to-dos of sessions, the details of processes and the notices in the database.
- **What should happen:** the clean-up that the findings of Phase 6 ask for covers these columns too.
- **How it was seen:** read. Sure that nothing cleans old rows. Not confirmed that one holds a credential.
