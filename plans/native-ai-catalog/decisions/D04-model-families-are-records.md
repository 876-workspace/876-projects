# Model families are records with parents

## Context

`AiModel.family` is a free-text string, and `Execution.modelFamily` copies it. Seed values mix levels: `claude-fable` is a tier, `gpt-4` a generation, `deepseek-v4` a version. models.dev families are mostly at series level (`claude-opus`, `claude-sonnet`, `gpt-sol`, `gpt-terra`, `gpt-luna`, `gpt-astra`), but some are brand level (`gemini` for every Gemini 4 model). The owner wants search and reports to go developer, then family, then model.

## Decision

- New table `AiModelFamily`: `id`, `key` (unique), `name`, `developerOrgKey`, `parentKey` (nullable, self-reference by key), `sourceKey`, `createdAt`, `updatedAt`.
- `AiModel.family` is replaced by `AiModel.familyKey` (nullable, relation to `AiModelFamily.key`, `onDelete: SetNull`).
- Each models.dev `family` value becomes a family row owned by the model's lab.
- A parent is derived when a family key contains `-` and the part before the first `-` is the key of another family of the same developer, or is shared by two or more families of that developer. The parent row is created if missing (`claude-opus` and `claude-sonnet` get parent `claude`; `gpt-sol` and `gpt-terra` get parent `gpt`; `gemini` stays top-level).
- Names come from the parent's title case plus the remainder (`claude-opus` becomes "Claude Opus"). A `manual` source row overrides both name and parent and is never changed by a sync.
- `Execution.modelFamily` keeps the family key of the model (no foreign key, like every execution catalogue column). Reports roll up through `parentKey`.

## Rationale

Upstream data decides most of the tree, so there is nothing to maintain per model. The derivation is a few lines and testable. Manual rows fix the rare wrong guess without a code change.

## Alternatives considered

- A fixed two-level `family` + `series` pair of columns: models.dev is not consistent enough to fill both.
- A hand-maintained mapping table in code: the maintenance this delivery removes.

## Consequences

Phase 1 adds the table and migrates the column. Phase 2 fills it. Phase 12 rolls reports up the tree. Phase 13 lets an operator set a parent or name.
