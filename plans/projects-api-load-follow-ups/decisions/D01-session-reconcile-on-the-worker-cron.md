# Session reconcile on the Worker cron

Every session read and list calls `scheduleReconcile()`, which runs `reconcileTenantIfDue()` in `waitUntil`; that CPU is billed to the read, and its 30 s throttle lives in isolate memory, so it runs on many isolates. The reconcile runs from a one-minute Worker cron for each tenant with an open execution, under the existing advisory lock, and reads stop scheduling it, because stale sessions then end within about a minute, well inside the 10-minute lost threshold.

## Alternatives

- Keep it on reads with a KV-backed throttle: still billed to reads, and adds a KV read to each.
- A Durable Object alarm: new paid infrastructure for a job a cron already does.
