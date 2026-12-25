# Service worker updates

## Context

Invoice's worker takes over at once and its page reloads when it does, which can lose unsaved work. Console waits and asks. Projects asks in its page, but its worker never waits.

## Decision

In all three apps a new worker waits. The app shows "Update available", and reloads only when the person agrees. The one exception is the `APP_SHELL=off` worker, which takes over at once and does not reload the page. Coming back online never reloads the page.

## Rationale

The stored shell is complete in itself, so an older one keeps working against newer pages. There is no reason to interrupt anyone.

## Alternatives considered

- Take over silently without a reload: also safe, but the page and its worker could then be from different builds, which is harder to reason about.

## Consequences

The worker file must change only when the shell or its rules change, not on every build. Otherwise people would be asked after every deploy.
