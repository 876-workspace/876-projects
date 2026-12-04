# Close only delivered Issues

Issue: PROJ-323. Nothing committed. Paths are under `apps/api/src/modules/delivery/`.

## Outcomes

1. Done: only the Run Issue and delivered keys close (`delivery.run-closeout.ts:197`); the phase Issue query is removed.
2. Done: reference words, headings and labels (`delivery.run-closeout.ts:13`, `:79`, `:114`).
3. Done (`delivery.run-closeout.ts:197`).
4. Done: code, quotes, block quotes and URLs are ignored (`delivery.run-closeout.ts:60`).
5. Done (`__tests__/delivery.run-closeout.test.ts:100`, partial merge at `:171`).

Also edited: `delivery.run-closeout.repository.ts`, `delivery.run-finalize.ts` (dropped `planId`), `__tests__/delivery.run-finalize.test.ts`.

## Checks

Each ran under `eight76 heavy --class test --memory 3g --max-wait 8m --`, prefixed to:

| Command | Result |
| --- | --- |
| `pnpm --dir apps/api exec vitest run src/modules/delivery/__tests__/delivery.run-closeout.test.ts` | 43 passed |
| `pnpm --dir apps/api exec eslint src/modules/delivery/delivery.run-closeout.ts src/modules/delivery/delivery.run-closeout.repository.ts` | exit 0 |
| `pnpm --dir apps/api exec vitest run src/modules/delivery/__tests__/delivery.run-finalize.test.ts` | 27 passed |
| `pnpm --dir apps/api exec eslint` on `delivery.run-finalize.ts` and both test files | exit 1: `delivery.run-finalize.ts:146` `delivery-outcome/run-outcome`, a line this task did not change |

Typecheck and the status-cascade tests: not run.

## Left

- `.agents/rules/projects/delivery-lifecycle.md`, `sdk/src/guidance/seed.ts` and `.changeset/close-issues-on-merge.md` still say finalize closes phase Issues. Out of scope, not edited.
- Reference words err toward leaving open: "Adds parent picker (INV-3)" does not close INV-3.
- A plain mention such as "(INV-259)" still counts as delivered.
- Keys in HTML comments still count.
- 876 `projects_context`, `execution.report` and `projects_session` tools were unavailable: no Brief attachment or session record.
