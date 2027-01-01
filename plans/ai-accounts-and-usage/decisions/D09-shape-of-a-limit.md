# Shape of a limit

## Context

Plans differ. Claude has five-hour and weekly limits, some Codex plans have no five-hour limit, a free Antigravity account has only a weekly one, Token Pass counts dollars, and Copilot counts requests.

## Decision

A limit has five facts:

| Field | Values |
| --- | --- |
| `key` | A stable name inside the account, equal to the `key` in the plan's `buckets` where the plan is known |
| `covers` | The whole account, a model family, or a named feature |
| `period` | `rolling`, `fixed`, `billing` or `none`, with minutes, start and reset when known |
| `amount` | `percent`, `money` or `count`, as decimal text |
| `state` | `available` or `exhausted`, as the provider says |

- `used` can be null: not known. `limit` can be the word `unlimited`, or null: not known.
- A balance is not a limit. It goes in `balances`.
- Percentages are of the used part, from 0 up. They can pass 100.

## Rationale

The unit decides which fields exist, so a dollar amount without a currency, or a percentage with a limit, cannot be written.

## Alternatives considered

- **Everything as a percentage.** It hides that 20% of a pass is one dollar.
- **One set of fields per provider.** Each screen would need to know each provider.

## Consequences

`five_hour` and `weekly` stay as keys, so history and settings continue.
