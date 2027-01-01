# Redesigned cards on the newest main

## Objective

The integration branch has the newest `main` in it, with the cards of pull requests 718 and 719 and the status rules of pull request 706 working together.

## Scope

`src/features/agents`, `src/features/home`, and what the conflicts touch.

## Current code

- The integration branch starts from pull request 719, which contains 718. `main` may already hold pull request 706, "show failed and stopped agents as they are", or get it with the release of `feature/dependable-agent-work`.
- Conflicts are expected in `presence/live-scope-card.tsx`, `presence/execution-list.tsx` and `presence/execution-list.test.tsx`.

## Target design

1. Merge `main` into your branch. If pull request 706 is not in `main` yet, say so at the top of your pull request, finish the rest, and merge again when it is.
2. Keep both sides. From 706: how a failed, canceled or stopped agent is named, and the counts of a stopped parent. From 719: the sentence of a worker, the dots of the counts, the handover list, the top line, and the movement.
3. Read `guidance/review-of-the-cards.md`, if it is there. Confirm each finding in the code, and repair the real ones. Say in the report which you rejected, and why.
4. Draw every state once with made-up data, at 390 and 1280 pixels: running, queued, waiting, stopped, failed launch, handover. Nothing may wrap alone, overlap or be cut without "…".

## Tests to write

Only for a finding you repair.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
