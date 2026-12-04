# Delivered Issue keys in finalize

Issue: PROJ-323. Nothing committed. Status: partial, because the test run and the API typecheck were not completed.

## Requirements

1. Excluded keys by heading section, line and paragraph label: done (`classifyIssueKeys` in `delivery.run-closeout.ts`). "next" and "to do" match as whole words, so "Next.js" and "to document" do not exclude a key.
2. Title keys always delivered, and a key in both places delivered: done.
3. Excluded keys returned and listed in the `issues` step detail: done. This attempt removed from that list any key finalize still closes (the Run's Issue named under a Follow-up heading was reported as left open).
4. Tests: written (`delivery.run-closeout.test.ts`, `delivery.run-finalize.test.ts`). The first case now follows the shape of the real #1102 body, and a title-only case was added.

## Changed in this attempt

- `apps/api/src/modules/delivery/delivery.run-closeout.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.run-closeout.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts`

The classifier itself was already in the working tree from an earlier attempt.

## Checks

| Command | Result | Observed |
| --- | --- | --- |
| `prettier --write` on the three changed files | exit 0 | observed |
| `eslint` on the close-out sources and the two changed test files | exit 0 | observed |
| `classifyIssueKeys` copied from the source into a temporary script, 8 assertions under `node --experimental-strip-types` | 8 passed, exit 0 | observed; a smoke check, not the test suite |
| `eight76 heavy --class test --memory 3g -- pnpm --dir apps/api exec vitest run` for `delivery.run-finalize`, `delivery.run-closeout` and `delivery.status-cascade` | stopped after more than 10 minutes in the queue | not run |
| `pnpm --dir sdk build` and the API typecheck, on this branch and on `origin/main` | not started | not run |

The heavy queue reported memory pressure high on hz-main (1.5 of 7.6 GB free). The Running checks section limits a typecheck to a 2048 MB heap, but the second task asks for 8192 MB, and the Phase 1 report records the API typecheck running out of memory at 4096 MB. No baseline worktree was created. Whether this branch adds a type error is unknown.

## Left for the orchestrator

- Run the three delivery test groups.
- Build the SDK and run the API typecheck with an 8192 MB heap when the machine has room, and compare with `origin/main`.
- The real body of 876-workspace/876 #1102 (the Brief names raheemja/876, where that number did not resolve) lists its remaining work as phases 7c, 9 and 10, with no Issue keys on that line. Key exclusion cannot keep a plan phase Issue open when the body names only the phase: finalize still closes every phase Issue linked to the Run's Plan unless its key is named as not delivered.
- The same body names INV-259 in its opening sentence as the wider work these phases belong to. Under the Brief's rules it counts as delivered and would be closed.
- A label on its own line followed by a blank line and then a list (`Follow-up:`, blank, `- KEY-1`) does not exclude the list, since the label opens a different paragraph. Headings do.
