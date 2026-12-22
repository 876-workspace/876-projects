# Merged pull requests close Briefs only with evidence

## Context
Phases built without a tracked worker leave their Briefs open after the merge, and the Run can't complete.

## Decision
On a confirmed merge, finalize completes an open Brief when its phase Issue is Done or is delivered by that pull request. It also completes Briefs the caller names with `--complete-briefs`. Every other open Brief stays open and is listed with the command that closes it.

## Rationale
Closing every Brief of a Run would mark unfinished phases as delivered when a pull request covers only part of the plan.

## Alternatives considered
Closing all Briefs on merge; requiring a report for each Brief.

## Consequences
A plan without phase Issues needs the explicit option.
