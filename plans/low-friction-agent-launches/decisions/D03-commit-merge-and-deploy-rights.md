# Commit, merge and deploy rights

## Context

Orchestrators were told never to commit or push, so an approved delivery stopped.

## Decision

| Type | Commit and push | Merge | Deploy |
| --- | --- | --- | --- |
| Orchestrator | Its delivery's branches | When the delivery approval covers merges, or the person who launched it says so | When the approval covers deploys, or that person says so |
| Every other type | No | No | No |

The repository's own rules still apply. The launch instructions state the rights and quote the approval.

## Rationale

Pushing a branch can be undone. Merging and deploying affect others, so they need a person's word.

## Alternatives considered

- **Let orchestrators merge without approval.** Removes the person from the one step that matters.

## Consequences

These are instructions to an agent, not a technical block. Branch protection stays the enforcement.
