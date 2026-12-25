# What 876 corrects by itself

## Context

Agents guess names. Some guesses have only one meaning, and others could be harmful.

## Decision

| Case | 876 |
| --- | --- |
| A read whose intent has one meaning, such as `search` on a resource whose list takes `q` | Runs it, and says so in the first line |
| A filter name with one near match in a read | Runs it with the right name, and says so |
| A name in `fields` that does not exist | Answers with the others, and names the unknown one |
| Any write with a wrong name or value | Refuses, and shows the corrected call |
| More than one possible meaning | Refuses, and shows the choices |

## Rationale

A wrong read costs a few characters. A wrong write changes a record.

## Alternatives considered

- **Correct writes too.** A dropped or renamed field can lose data without anyone seeing it.
- **Correct nothing.** The agent pays for a second call that adds nothing.

## Consequences

The corrections are one table in code and not scattered conditions.
