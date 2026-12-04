# Issue keys a pull request delivers, not every key it mentions

## Running checks (read first)

- hz-main is shared and its heavy-job queue is busy. Do not request more than 3 GB: use
  `eight76 heavy --class check --memory 3g -- env NODE_OPTIONS=--max-old-space-size=2048 <command>`
  for typechecks and `--class test --memory 3g` for tests.
- Run one check at a time, in the foreground, and wait for its exit code. Do not start background
  monitors or sleep-and-poll loops; they expire while the queue is busy.
- If a check waits more than 10 minutes in the queue, stop it (`Ctrl-C`) and report that it was
  not run. Do not retry in a loop.
- Do not touch processes or worktrees that are not yours.

Issue: PROJ-323
Repository: /root/wt/close-on-merge (branch fix/close-issues-on-merge). Edit only there. Do not commit.
Write your report to `plans/close-issues-on-merge/reports/01c-delivered-keys-only.md`.

## Objective

Finalize closes only the Issues a pull request delivers. Keys the body lists as remaining, deferred,
follow-up, related or out of scope stay open.

## Current code

`extractIssueKeys` in `apps/api/src/modules/delivery/delivery.run-closeout.ts` returns every
`[A-Z][A-Z0-9]+-\d+` match in the PR title and body. Real merged bodies break this:

- raheemja/876 #1102: "Remaining before merge: phase 7c …, phase 9 and phase 10" under a summary that names
  INV-266 to INV-270 as delivered.
- Bodies with a "Follow-up", "Related", "Deferred" or "Out of scope" heading or line listing keys.

## Requirements

1. Split the body into Markdown sections by heading (`#` to `######`) and into lines. A key is excluded when
   its heading, or its own line, or a bold or colon label that opens its paragraph, contains any of:
   remaining, deferred, defer, follow-up, follow up, followup, related, out of scope, not done, not included,
   later, next, todo, to do, blocked, see also, parked, split out (case-insensitive).
2. Keys in the title are always included. A key that appears both in an included and an excluded place is
   included.
3. Return the excluded keys too, and list them in the `issues` step detail as "left open (named as not
   delivered): …".
4. Tests with the real #1102 body shape, a Follow-up heading, a "Related: PROJ-1" line, a key in the title
   only, and a key both delivered and listed as related.

## Second task: API typecheck baseline

The Phase 1 report says the API typecheck has 257 errors outside the touched files. Build the SDK
(`pnpm --dir sdk build`), then run the API typecheck with `NODE_OPTIONS=--max-old-space-size=8192` on this
branch. If errors remain, run the same in a clean `git worktree add /tmp/close-on-merge-base origin/main`
(install with `pnpm install --frozen-lockfile --prefer-offline`), compare the error lists, and remove that
worktree afterwards (`git worktree remove --force`, `git worktree prune`). Report whether this branch adds
any error. Fix any error this branch adds.

## Environment

- Prefix commands with `export PATH=/root/.local/share/fnm/node-versions/v22.23.2/installation/bin:$PATH;`.
- Judge every check by its own exit code; never read `$?` after a pipe.
- Run one typecheck at a time.

## Verification

`pnpm --dir apps/api exec vitest run src/modules/delivery/__tests__/delivery.run-finalize` and the close-out
tests; API typecheck as above.
