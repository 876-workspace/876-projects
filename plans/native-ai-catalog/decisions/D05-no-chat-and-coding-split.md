# Models are filtered by capability, never split into chat and coding types

## Context

The owner does not want models divided into "chat" and "coding". People will run all sorts of models through all sorts of harnesses. models.dev describes models by capability: `tool_call`, `reasoning`, `structured_output`, `attachment`, `modalities.input`, `modalities.output`, `open_weights`.

## Decision

- The catalog stores every model models.dev lists, of every kind (`AiModel.capabilities` holds the upstream capability flags and modalities).
- Nothing in Projects classifies a model by purpose. The picker and catalog list offer capability filters: "Can use tools", "Reasoning", "Image input", "Open weights", "Text output".
- Default ordering, everywhere a model is chosen: models used by the organization in the last 30 days first, then models the organization's installed harnesses can run, then everything else by release date, newest first. No model is hidden by default; deprecated models sort last and are labelled.
- Launch validation never checks capabilities. A model with `tool_call: false` that a harness accepts still launches.

## Rationale

Capabilities are facts the source provides; purposes are opinions that go stale. Ordering by the organization's own use puts the relevant models first without excluding anything.

## Alternatives considered

- A `type` column (chat, coding, image, embedding): rejected by the owner and not provided by the stable models.dev API.
- Hide models without tool calling: would hide models people legitimately run.

## Consequences

The search API (Phase 9) supports capability filters and the usage-weighted order. The picker (Phase 10) shows the filters as chips.
