# Reasons for a failed read

## Context

There are three reasons today, and the rest is text from the provider, which reaches people's screens.

## Decision

| Reason | Means | Next step shown |
| --- | --- | --- |
| `sign-in-needed` | The tool is signed out | Sign in to the tool on that machine |
| `key-missing` | The key file or variable is missing | Connect the account again |
| `key-refused` | The provider refused the key | Replace the key |
| `no-plan` | The key works and has no plan | Check the subscription |
| `tool-missing` | The tool is not installed | Install the tool |
| `rate-limited` | The provider asks to wait | None; the next try is shown |
| `timed-out` | No answer in time | None; tried again |
| `provider-down` | A server error | None; tried again |
| `unexpected-answer` | The answer had an unknown shape | Run `eight76 usage --diagnostics` |
| `nothing-reported` | A good answer without limits | None |

- The reason is the only thing that is sent. The raw answer stays in the machine's own log, shortened and without keys.
- `nothing-reported` is a good read with an empty list, not a failure.

## Rationale

A fixed list can be translated, counted and acted on.

## Alternatives considered

- **Send a cleaned message.** Cleaning is never certain, and nobody can act on the text.

## Consequences

A new kind of failure needs a new reason or falls under `unexpected-answer`.
