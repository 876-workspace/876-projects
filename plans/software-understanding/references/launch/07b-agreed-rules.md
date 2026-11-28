# Phase 7, step B: the five agreed Invoice rules are tested and true

Read `/root/projects/876-projects/plans/software-understanding/briefs/00-shared-rules.md`, `briefs/07-quotes-and-invoices.md`, `research/07-owner-answers-round-1.md` (binding), `research/07-owner-questions.md` (Round 1, with its examples and code references), and the Round 1 statements and examples in `research/07-quotes-invoices-seed.json`.

Work in the 876 monorepo at `/root/projects/876`, branch `feature/invoice-agreed-rules` (created for you from `main` `0c6764bc2`). Read its `AGENTS.md` and the package README of every package you change.

## Do
For each of the five agreed rules in `07-owner-answers-round-1.md`:
1. Write a table-driven test from the JMD examples, in `apps/billing-api` (or `packages/core` for `document-totals.ts`). Run it and see it fail.
2. Fix the code so the test passes. Fix only what the agreed rule needs; nothing else in the module changes.
3. Where the answer names a setting (2, 4, 5): use an existing settings mechanism if one already covers this kind of choice (check `packages/billing/src/modules.ts` and the invoice preferences). Then the default is the agreed answer, and a test with **two organizations** proves that changing one leaves the other unchanged (Brief 07 item 5). If no mechanism fits without a schema change, build the default behaviour only and list the setting as an INV Issue to file.
4. Rule 4 also needs an accountant's confirmation for GCT. Build the agreed default and note that in the report.

Then property tests (Brief 07 item 4) with `fast-check`. First check that nothing equivalent is installed; then add it as a development dependency of `apps/billing-api` with `pnpm`. Cover document totals, discount and tax allocation, rounding (one mode everywhere) and the cap that keeps a total from going below zero. Any failing case becomes a fixed example in the table tests.

## Reuse earlier work
An earlier worker fixed some of these defects (INV-218 to 222) in a checkout that also holds unrelated contract work. Its whole diff is `/root/backups/876-billing-parked-2026-11-26.patch` (against `e89dc3fd1`, 181 files). Read only the parts that touch credit-note void, approvals, late fees, document totals and rounding, and take what is right. Ignore everything about API contracts, schemas descriptions or OpenAPI (Phase 9). Its review notes are in `/root/projects/876-projects/plans/software-understanding/reports/audit/review-billing-behaviour.md`. Say in the report what you took and what you left.

## Rules
- Never push, commit, deploy or change Git state. Do not touch `/root/projects/876-projects` except your report.
- Make no MCP writes.
- Use only local or test databases on 127.0.0.1, named by the package's own test configuration; never `.env` production values. Never `migrate dev`, `db push` or `reset`. If a fix needs a Prisma schema change (for example the late-fee currency column), write the migration with `prisma migrate diff` offline, apply it only to a local test database, and say so in the report.
- The host has 7 GB of memory and another worker running. Run one heavy command at a time through `eight76 heavy`, with `--maxWorkers=1`. Typecheck `apps/billing-api` with `NODE_OPTIONS=--max-old-space-size=6144`; if the host refuses it for memory, say so; do not bypass it.
- Never delete, skip or loosen a test.

Report: `/root/projects/876-projects/plans/software-understanding/reports/07b-agreed-rules-report.md`. Give, per rule: the test (file:line), its first failing output, the fix (file:line), and the passing output. Then the property tests, the settings, the parked work you took or left, the INV Issues to file, and every check with its real result.

End with the 876 report line from your prompt.
