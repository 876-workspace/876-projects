# Names of the records and their fields

## Context

The owner asked for the style of Stripe and for one word, agent or worker. `.agents/rules/express-api.md` asks for camelCase in new JSON.

## Decision

- The records are `live.orchestrator`, `live.agent` and `live.todo`. `live.orchestrator` is a session at the top. `live.agent` is every session under one, at any depth, with its direct `parent`.
- Fields and parameters use snake_case, as in the owner's request: `has_more`, `starting_after`, `agent_counts`. This is an exception to the camelCase rule for the paths under `/delivery/live`, and the SDK, command line, MCP and web use the same names without conversion.
- Times are Unix seconds and end in `_at`. A field for a related record has the name of the record and holds its id. `issue_keys`, `issue_key` and `current_todo` are the exceptions: a reader needs their text to say what an agent does.
- Expanded records that are not live records have their own short objects: `project`, `goal`, `issue`, `brief`, `user` and `execution_report`.

## Rationale

The glossary defines a worker as an agent with one Brief from an orchestrator. A session under an orchestrator can also be a sub-agent without a Brief, or another orchestrator, so "worker" would be wrong for some. One spelling everywhere means that no layer has to translate.

## Alternatives considered

- `live.worker`: wrong for sub-agents and for orchestrators under an orchestrator.
- camelCase in the SDK only: two spellings of one format.

## Consequences

Phase 2 adds the exception to `.agents/rules/express-api.md`.
