# Model keys are the upstream model ID without the developer prefix

## Context

`AiModel.key` is unique and is what executions store in `canonical_model_key`. Existing keys are bare (`claude-opus-5-5`, `gpt-6-sol`). models.dev canonical IDs are `lab/model` (`anthropic/claude-opus-5-5`). On 2026-12-06 no two of the 684 canonical models shared a bare name. Harnesses report bare names, so a bare key matches a harness report directly without an alias.

## Decision

- A model imported from models.dev gets `key` = the canonical ID with the `lab/` prefix removed.
- If that key already belongs to a model from a different developer, the new model gets `key` = `<lab>-<model>` and the sync records a conflict entry naming both.
- The full canonical ID is stored as an `AiCatalogExternalRef` (`entityType: 'model'`, `sourceKey: 'models-dev'`, `externalId: 'anthropic/claude-opus-5-5'`). Each provider offering's own ID (`anthropic/claude-opus-4.7` on OpenRouter, `claude-opus-5-5` on Anthropic) is the `rawModelIdentifier` of its `AiProviderModel` row.
- `AiModel.id` stays the stable internal identity. Renames upstream add an alias; they never change the key.
- Existing rows whose key matches an upstream bare name are adopted: the sync updates them in place and adds the external reference.

## Rationale

Bare keys keep every existing execution, report and alias valid and make the commonest harness report an exact match.

## Alternatives considered

- Lab-prefixed keys: every harness report would need an alias row, and every existing execution would need a rewrite.
- Opaque generated keys: unreadable in URLs, filters and CLI output.

## Consequences

The collision rule must be tested. Seeded models not found upstream keep their rows; nothing is deleted (D07).
