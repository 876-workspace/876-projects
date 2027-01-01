# Tools without a subscription are not accounts

## Context

OpenCode with its free models has no account and no published limit. It appears twice in the sheet, once with a limit from weeks ago.

## Decision

- A tool without an account is listed once under "Tools", with the machines that have it and the text "No published limit".
- When a run ends because a free model is used up, that is an event of the machine. It is shown for 24 hours and never as a percentage.
- OpenCode Go is a subscription with its own account and its own name. Free use on the same machine does not count against it.

## Rationale

A percentage without a known limit is a guess.

## Alternatives considered

- **Leave the tool out.** People look for it, because they use it.

## Consequences

The ring never shows a tool.
