# Renamed plans take the vendor's new key and keep old names as aliases

Status: accepted · Owner, 2026-12-07

## Context

Plan keys follow the vendor's name (`claude-max-20x`). Anthropic renamed Max 5x to Max and Max 20x to Ultra on 2026-10-30. The seed retires shared plans that leave it, and the project allows no compatibility paths before launch.

## Decision

A renamed plan gets a key from its new name (`claude-max`, `claude-ultra`) and its old display names go in `aliases` (`Max 5x`, `Claude Max 5x`). Old keys are deleted, not kept. Aliases stay because fleet plan detection (PROJ-701) and old reports use the old names.

## Consequences

The next seed run retires the old shared plan records and creates the new ones. Tests that list plan keys change with the seed.
