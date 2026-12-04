# Merge confirmation from the orchestrator's GitHub CLI

## Context

Finalize moves Issues to Done only when GitHub reconcile confirms the merge through the 876 Projects GitHub
App. No repository is connected, so no merge is ever confirmed and every Issue stays open. The orchestrator
already has an authenticated `gh` and the merged commit in its clone.

## Decision

When GitHub reconcile is unavailable for the pull request (no registered repository, no installation, or the
provider call fails), the API accepts merge evidence sent by the CLI: pull request URL, `merged` state,
merge commit SHA and merge time, which the CLI read from `gh pr view` and checked with
`git merge-base --is-ancestor <sha> origin/<base>`. The receipt records the evidence source as
`client-gh`. GitHub reconcile, when available, still wins.

## Rationale

The orchestrator is the party responsible for verification and holds an authenticated GitHub session.
Waiting for an App installation leaves every Issue open indefinitely, which is the defect.

## Consequences

An orchestrator with a broken `gh` cannot close by merge; finalize says so and names the fix. Status moves
stay forward-only and never touch Canceled Issues.
