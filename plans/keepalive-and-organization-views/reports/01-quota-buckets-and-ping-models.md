# Quota buckets and ping models

## Changes

Updated the seed catalog and strict schema to use ping model and effort, folded Argon models into Gemini, and added offered-model checking. Added an account-scoped 24-hour cache for `agy models` output for the next phase. Normalized historical agy Argon readings and suspended routes in the local ledger and Fleet summaries. Existing bucket overrides retain precedence. Sending pings remains Phase 2.

## Verification

- `pnpm --filter @876/agent-runtime exec vitest run src/daemon/buckets.test.ts src/daemon/ping-models.test.ts src/daemon/usage-readers.test.ts src/daemon/quota-parsers.test.ts src/daemon/usage-preflight.test.ts --maxWorkers=1` — passed, 78 tests in 5 files.
- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts --maxWorkers=1` — passed, 32 tests.
- `pnpm --filter @876/projects-cli test -- buckets` — no packages matched; the actual package is `@876/agent-runtime`.
- `pnpm --filter @876/agent-runtime typecheck` — failed: Node exhausted its 1 GB heap.
- `NODE_OPTIONS=--max-old-space-size=1536 pnpm --filter @876/agent-runtime typecheck` — failed: Node exhausted its 1.5 GB heap. Typecheck needs a machine with more available memory.
- `git diff --check` — passed.
- `docs.check` — denied: delegated credential lacks `documentation.read`.

## Remaining

Run the CLI typecheck with sufficient memory. Phase 2 must integrate the offered-model cache and send pings. No commit was made.
