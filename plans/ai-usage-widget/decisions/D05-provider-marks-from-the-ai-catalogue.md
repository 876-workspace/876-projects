# Provider marks come from the AI catalogue

Status: accepted (proposed; owner 2026-12-14)

## Decision

Provider and harness marks use `AiBrandIcon` and `HarnessMark` (`src/ai/branding/react/ai-brand-icon.tsx`) with icon keys from `sdk/src/shared/ai-branding/identity.ts`. Account names use `displayName ?? label`; plan names use `account.plan?.name ?? account.planLabel`. No new logo assets are added in this plan.

## Consequences

A provider without a catalogue icon shows its name initial, as other pages already do.
