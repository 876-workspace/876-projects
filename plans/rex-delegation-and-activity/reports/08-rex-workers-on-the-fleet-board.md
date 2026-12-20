# Rex workers on the fleet board

## Summary

Rex Executions now use the same advisory server admission record as process workers:
the launcher creates the record and takes a slot at launch, the forwarder acknowledges
the process identity, and the forwarder finishes the record on its terminal update.
Admission remains fail-open, so a refused claim, claim error, or missing admission
client never blocks a Rex launch.

The daemon's worker count, launch headroom, board lease renewal, `eight76 fleet status`,
and execution-board API/UI rows include live Rex workers. Board rows expose the runtime
binding's harness, model, provider/runtime, block reference, and Rex memory. Existing
process worker output remains unchanged.

## Changed files

- `sdk/src/execution-requests.ts` and `sdk/src/execution-requests.test.ts`: add the optional
  board-row runtime, block-reference, and execution-ID fields.
- `cli/src/daemon/admission-board.ts`: add advisory runtime admission records, lease
  acknowledgement/finish, and shared lease tracking.
- `cli/src/runtimes/rex-forwarder.ts` and `cli/src/runtimes/rex-forwarder.test.ts`: track
  Rex launches, claim/acknowledge/finish admission, expose running workers, and preserve
  launch metadata on runtime updates. Tests cover launch rows, terminal cleanup, refused or
  throwing admission, and observed-before-recorded launch recovery.
- `cli/src/daemon/delegations.ts` and `cli/src/daemon/delegations.test.ts`: pass execution
  admission metadata, route harness/model, memory, and resolved account reference to Rex.
- `cli/src/daemon/rex-recipe-launcher.ts`: carry optional harness/model into fallback
  runtime binding updates.
- `cli/src/daemon/engine.ts` and `cli/src/daemon/engine-board.test.ts`: include external
  Rex workers in headroom, launch admission, board live context, and lease renewal.
- `cli/src/daemon/index.ts`: wire the shared `ServerAdmission` to the Rex forwarder and
  provide Rex worker counts and live board entries to the engine.
- `cli/src/daemon/fleet-command.ts`, `cli/src/daemon/fleet-board.test.ts`, and
  `cli/src/daemon/fleet-command.test.ts`: format Rex board rows while retaining process
  output, and cover full board output and local status headroom.
- `apps/api/src/modules/execution-requests/execution-request.service.ts` and
  `apps/api/src/modules/execution-requests/execution-request.service.test.ts`: enrich
  board requests from runtime bindings with runtime, block reference, harness, model,
  execution ID, and Rex-only memory.
- `src/features/fleet/machine-workers.tsx` and
  `src/features/fleet/fleet-board-pages.test.tsx`: display the enriched Rex worker detail
  in the existing machine-worker row.

## Checks run and exact results

- `pnpm --filter ./cli exec vitest run src/daemon/engine-board.test.ts src/daemon/fleet-command.test.ts src/daemon/fleet-board.test.ts src/runtimes/rex-forwarder.test.ts src/daemon/rex-recipe-launcher.test.ts src/daemon/delegations.test.ts`
  - Passed: `Test Files 6 passed (6)`, `Tests 138 passed (138)`.
- `pnpm --filter ./cli typecheck`
  - Passed: `tsc --noEmit` exited 0 with no diagnostics.
- `pnpm check:architecture`
  - Passed: `API source, Prisma ownership, package delegation and deployment entrypoint boundaries passed.`
- `pnpm --filter ./sdk exec vitest run src/execution-requests.test.ts`
  - Passed: `Test Files 1 passed (1)`, `Tests 5 passed (5)`.
- `pnpm --filter ./apps/api exec vitest run src/modules/execution-requests/execution-request.service.test.ts`
  - Passed: `Test Files 1 passed (1)`, `Tests 18 passed (18)`.
- `pnpm exec vitest run src/features/fleet/fleet-board-pages.test.tsx`
  - Passed: `Test Files 1 passed (1)`, `Tests 11 passed (11)`.
- `git diff --check`
  - Passed with no output.

Additional API typecheck check: `pnpm --filter ./apps/api typecheck` exceeded the default
Node heap, and a retry with `NODE_OPTIONS=--max-old-space-size=6144` reported pre-existing
unrelated errors across the repository (Cloudflare worker declarations, Prisma-generated
types, agent capture, delivery templates, and coordination services). No reported error was
in the touched execution-request API files.

## Deviations

None. The implementation keeps admission advisory, uses the existing admission/binding
records rather than adding a Rex-only board source, and does not change existing process
worker presentation.

## Audit references

- Finding that Rex bypasses the engine before `engine.launch`:
  `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md:7`,
  `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md:10`.
- Execution wiring and Rex runtime capabilities:
  `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md:59` and
  `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md:62`.
- Coordination gap identified by this Brief (fleet board/server admission missing for Rex,
  with advisory readings rather than gating):
  `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md:71` and
  `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md:72`.
- Gap 5 in the blocking list: fleet board and admission records for Rex Executions without
  removed gating: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md:123`.
