# Fixes redone on the launches branch

Status: accepted

## Context

`fix/agent-and-fleet-repairs` holds ten finished fixes. It conflicts with `main` in more than 40 files, and a handoff says not to merge it.

## Decision

Redo the two missing fixes on `feature/low-friction-agent-launches`, reusing the helpers and tests from pull requests #509 and #513.

## Rationale

The launches branch already has six of the ten fixes in a newer form. Merging the old branch would bring back the older versions.

## Alternatives considered

- Merge the whole branch: large conflicts over code that was since replaced.
- Drop both fixes: PROJ-1084 and PROJ-1086 read Done, but their behaviour exists nowhere.

## Consequences

The old branch can be deleted after both phases reach `main`.
