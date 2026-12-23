# Tools without usage limits

## Context

OpenCode runs free models without a sign-in. Each install is stored as its own account of kind `install`, so it is listed once per machine, and once more for each machine that is gone.

## Decision

Keep one stored record per install. The usage summary folds all `install` accounts of a harness that have no readings into one entry marked as having no usage limits. Accounts with no install, no reading in the last 24 hours and no chosen plan are left out of the fleet read, except API accounts.

## Rationale

The install records are true and are used to launch work. Only the usage view needs them folded.

## Alternatives considered

- Stop registering OpenCode without a sign-in: launches need the install record.
- Leave it out of the sheet: the owner expects to see every tool they have.

## Consequences

OpenCode appears once with "No usage limits" and never affects the ring. Hidden records remain available with `includeDisabled`.
