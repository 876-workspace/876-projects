# Phase 06 — Publication and refresh end to end (both repos)

**Goal:** Prove a Console change reaches the targeted model at the next boundary without a deploy.

## Boundaries to verify
New session start; new delegated worker; explicit `guidance_resolve`/refresh (`guidance_get`); `brief_context` refetch on resume/reconciliation. Already-running agents are **not** updated mid-turn; docs must say so.

## Scenario (one automated test where feasible, otherwise a recorded manual run)
1. Create model guide targeting `developer: google`; save draft → stable resolve and `brief_context` for a Gemini execution: **no** guide.
2. Publish canary → canary resolve/preview: guide at r1; stable: none; `brief_context` (stable): none.
3. Publish stable → Gemini `brief_context` contains r1 text (mandatory inline); Claude `brief_context` does not.
4. Edit → r2 draft: still r1 live. Publish r2 → next `brief_context` shows r2; exposure rows list r1 then r2.
5. Roll back to r1 → next resolution r1. Retire → no resolution.
6. Concurrent editors: second save with stale version is rejected.
7. Audit history shows operator, revision and action for each step.
8. Denied operator cannot draft/publish (API-level).
9. API/SDK failure during resolve shows `failed` status, grants no extra access.

## Done when
Report with observed outputs for each step (or "could not run here" and what remains), plus confirmation that the publication pointer version causes cache invalidation without redeploy (identify the cache/version mechanism and its TTL).
