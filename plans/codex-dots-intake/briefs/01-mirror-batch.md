# Review and fix the codex mirror pull requests

Issue: INV-547.

## Pull requests

876-workspace/876-projects #320 to #419 (codex cloud drafts, remote `private`). 65 are merged into `intake/codex-dots-projects` in `/root/wt/projects-intake-2`, based on raheemja main (`origin/main`).

Conflicted, not merged yet: 345 347 350 351 352 353 355 356 357 358 359 360 362 364 365 368 369 372 375 377 378 379 380 381 382 383 390 399 405 408 410 411 412 414 415.

## Work

Do not push, switch branches or open PRs. Commit locally on this branch with conventional sentence-case messages.

1. Merge each conflicted PR (`git fetch private <headRefName>`; `git merge FETCH_HEAD`), resolving conflicts by keeping both sides' intent. Many conflicts are in shared registries (routes, MCP tool lists, schema, migrations index): combine entries, renumber migrations if two collide. Commit each merge.
2. Check `df -h /` (keep free disk above 15%), then `pnpm install` if manifests changed.
3. Review each PR (`gh pr diff <n> -R 876-workspace/876-projects`) for type errors, wrong behaviour, missing authorization at the API boundary, unsafe migrations, broken callers and fixtures, and compat/version fields (forbidden pre-launch). Fix what you find.
4. Verify: run only the test files the diffs touch, one vitest call per package, then typecheck each touched package. Run heavy commands one at a time through `eight76 heavy --class check --memory 3G -- <command>`. Fix failures. Never read run logs or transcripts.

## Report

Write `plans/codex-dots-intake/reports/01-mirror-batch.md`: one line per PR (ok / fixed: what / rejected: why), migrations the release must apply, and every verification command with its exit code. Commit it. Reply with a short summary.
