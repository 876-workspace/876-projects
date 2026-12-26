# The orchestrator is told and does not ask

## Context

Orchestrators need the present machines, accounts and models to plan work. Repeating all of it in each answer fills their context, and leaving it out makes them guess.

## Decision

- An orchestrator gets one full, short fleet view when its session starts.
- After that it gets only changes, by itself: with each answer of a wait or a launch, with 876 calls, with a message from a person, and in long work at most every five minutes.
- When nothing changed, nothing is added.
- A change is worth telling when it can change a decision: a machine comes or goes, an account runs out or is ready again, a plan or its models change, an account falls below 30% or 10%, or a sign-in is lost.
- Workers get none of this.

## Rationale

The orchestrator plans with present facts, and pays a few characters for each change.

## Alternatives considered

- **Send the full view each time.** It costs about 10,000 characters per call.
- **Let the agent ask.** It asks too late, after a failed launch.

## Consequences

The server or daemon has to remember what each session was told last.
