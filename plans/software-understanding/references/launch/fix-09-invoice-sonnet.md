# Fix Phase 9 and the Invoice fixes

Work in `/root/projects/876` on foxy-boxy, branch `fix/billing-audit` (Phase 9 at `e89dc3fd1` plus a cherry-pick of `2dace32ff` that stopped on conflicts). Edit files only: never run a Git command that changes state, commit, push, deploy, connect to another host, make 876 MCP calls or launch agents. The planning files are in `/root/audit-876/`.

Read in full first: plan.md, decisions/, briefs/00-shared-rules.md, briefs/09-contract-words.md, `plans/software-understanding/briefs/09b-contract-words-rest.md` in the checkout, and audit-b.md Scopes 3 and 4 and its cross-cutting lists. Audit findings are claims: confirm each in code before fixing and say which were wrong. Decisions are accepted.

## Work
1. Resolve both conflicts in `packages/billing/src/types/{index,invoice.schema}.ts`, keeping both sides; give the late-fee skip fields descriptions and examples.
2. Phase 9: every falsehood in audit-b section 3 (fix the words to match the code; list any code you think is itself wrong, do not change it); invalid examples; examples validated at field level for all ten resources, in a test that fails today; the repeated-field-name rule enforced by the checker and the wording fixed; checker loopholes and coverage carve-outs closed so reported coverage is true; stub response schemas that hide real fields; leftover frozen-contract scripts and dead entries; the duplicate `docField`; the `apps/invoice` tests that read the deleted file; the old names left in `packages/projects-hosted`.
3. Brief 09 forbids changed behaviour. For each `z.object` to `z.strictObject` change and each structural contract difference from `0c6764bc2`, show whether runtime parsing or the response changed. Restore any that changed. Save the comparison command as a script or test.
4. Invoice fixes: fixed late fee must not starve base-currency invoices or repeat skip events; the approval fingerprint covers every material term audit-b lists that exists in the schema, and the approval bar uses the same fingerprint result instead of currency and total; the approval check before email runs in the transaction if the code can; a quote converted to a Sales Order or Sales Receipt cannot be edited; unused public exports removed. No Prisma schema changes: list any fix that needs one.
5. Money stays integer minor units or exact decimals; every test uses a second organization.

## Checks
3.8 GB machine: one scoped test file at a time with `--maxWorkers=1`, `NODE_OPTIONS=--max-old-space-size=2048`; scoped typechecks of `packages/billing` and `packages/core`. Do not run the full Billing typecheck; the orchestrator does on hz-main. Never use `.env` values or a database. Keep `/tmp` clean of your files.
Report: `/root/projects/876/plans/software-understanding/reports/fix-09-invoice-report.md`: every audit finding with confirmed or wrong, the fix, the test, exact commands and exit codes, anything not done.
