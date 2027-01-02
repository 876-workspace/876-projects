# OPEN: Early release of the first phase

Status: open

## Context

The standing rule is one release for a whole plan. Until Phase 1 is live, each orchestrator without an Issue that launches a worker on an Issue without a Run stops reporting, and has to send its list by hand.

## Decision

Recommended: release Phase 1 alone as soon as it is reviewed, and the other phases together at the end. Phase 1 changes only the API and its database, so the tools on the machines stay as they are.

The owner decides. No phase waits for this; it only sets the number of releases.

## Alternatives considered

One release at the end keeps the rule, and the cards stay unreliable until then.
