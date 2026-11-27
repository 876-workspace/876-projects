# Phase 9, step 1: unpark the parked Billing work and split it in two

Repository `/root/projects/876`, branch `feature/contract-words` at `e89dc3fd1` (two Phase 9 commits are already on it). Read `plans/software-understanding/briefs/09-contract-words.md` in `/root/projects/876-projects` (the Phase 9 goal). Do not commit, push, switch branches, stash or reset.

The parked work is one patch that mixes two things:
- `/root/backups/876-billing-parked-2026-11-26.patch` (181 files, made against `e89dc3fd1`; it applies cleanly);
- `/root/backups/876-billing-parked-untracked.tgz` (8 new files).

**Contract words** (Phase 9) are OpenAPI and schema descriptions, examples, `docField`, `.meta(...)`, operation summaries, the contract checks (`scripts/check_express_contract.ts`, `check:contract-words`, baselines), the removal of the frozen contract, contract tests, and the SDK and type comments that come with them.

**Invoice fixes** (separate INV work) are behaviour changes in Billing modules, the Invoice app and their tests: anything that changes what the code does, not what it says.

## Steps
1. Apply both into the working tree: `git apply /root/backups/876-billing-parked-2026-11-26.patch`, then `tar xzf /root/backups/876-billing-parked-untracked.tgz -C /root/projects/876`. Two files under `plans/` belong to the 876-projects repository, not here: move them out to `/root/projects/876-projects/plans/software-understanding/references/parked/`, keeping their paths.
2. Classify every changed or new file as `contract`, `invoice` or `mixed`. For each `mixed` file, name which hunks are which.
3. Keep only the contract words in the working tree. Write every Invoice fix into `/root/backups/876-invoice-fixes-split.patch` (made with `git diff` on just those files and hunks), then remove those changes from the working tree. The two parts together must equal the parked work exactly. Check this: apply the Invoice patch on top, compare with the full parked state, and undo it again.
4. Run on the contract-only tree, through `eight76 heavy`, one at a time, with `--maxWorkers=1`:
   - `@876/billing-api` `api:contract:check`, plus `check:contract-words` if it exists;
   - the contract tests under `apps/billing-api/src/http/openapi/`;
   - the `@876/billing` and `@876/billing-api` typechecks (`NODE_OPTIONS=--max-old-space-size=6144`).

   A failure caused by removing an Invoice fix shows that the split is wrong for that file: fix the split, not the test.

Make no MCP writes other than your own session and report. Use local or test databases only. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through every step in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/09-unpark-split-report.md`:
- the table of files with their class (and the hunks for `mixed` files);
- the check that the two parts equal the whole;
- the commands with their real results;
- what Phase 9 still needs for the ten resources.

End with the 876 report line from your prompt.
