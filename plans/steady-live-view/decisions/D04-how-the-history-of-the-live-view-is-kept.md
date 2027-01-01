# How the history of the live view is kept

## Context

Sessions keep their start, end, model, effort and end reason. Title, stage, note and current activity hold only the last value. Saving a picture of the live view every minute would store mostly the same data.

## Decision

Each change is one small event: what changed, the new value, and when. The state at a moment is built from the sessions and the events before it. Events of the kinds title, stage, model, effort, Run, parent and to-do list are kept as long as the session. Activity is not kept: it changes every few seconds and says little later.

Replays of Runs from before this change show what is known and mark the rest as unknown. Nothing is filled in by guess.

## Rationale

Changes are rare, so this is small, and it answers "who had it, when, with which model".

## Alternatives considered

- Snapshots each minute: large, and still wrong between two of them.
- Rebuilding from runtime events only: they do not hold titles and stages.

## Consequences

Every writer of these fields goes through one function that also writes the event.
