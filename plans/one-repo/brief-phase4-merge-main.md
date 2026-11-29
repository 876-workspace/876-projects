# PROJ-188: bring main into the one-repo branch

In `/root/projects/876-projects` on `feat/proj-188-one-open-source-repo`, run `git merge --no-commit origin/main` (fetch first). Resolve the only conflict, `apps/api/src/modules/plans/index.ts`, keeping both sides' behaviour: main's newer plans features and the branch's provider/ownership changes. Check every auto-merged file for semantic breakage too, especially `apps/api/package.json`, `sdk/public-exports.json` and agent-sessions.
Verify with `eight76 heavy` (memory is tight; one check at a time): the API type check, the API plans and agent-sessions tests, `node --test apps/api/src/scripts/__tests__/migration-preflight.test.mjs`, the SDK build, and `node apps/api/src/scripts/check-migrations.mjs`.
Do not commit. Leave the merge staged. Write `plans/one-repo/merge-main-report.md`: how you resolved it, the commands with their exit codes, and any failures. Note whether each failure also happens on main.
