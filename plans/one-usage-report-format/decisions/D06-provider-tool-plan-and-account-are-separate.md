# Provider, tool, plan and account are separate

## Context

DeepSeek models run in Codex and are paid through Vercel. The account appeared as "Codex", because the tool stood for the provider.

## Decision

| Word | Means | Example |
| --- | --- | --- |
| Provider | Who sells the access and sets the limit | `vercel` |
| Tool | The program that uses it | `codex` |
| Plan | What was bought | Token Pass |
| Account | One customer relation with the provider | `ref` |

- Limits belong to an account. Name, logo and grouping follow the provider.
- An account can be used by more than one tool. It is reported once, by the first tool in the list of installs, and a limit is never counted twice.
- The maker of a model is a fact about the model and not about the account.

## Rationale

The limit follows the money.

## Alternatives considered

- **Group by tool.** An account that two tools share would appear twice.

## Consequences

Keys that contain the tool today, such as the ones in history, use the account and the limit instead.
