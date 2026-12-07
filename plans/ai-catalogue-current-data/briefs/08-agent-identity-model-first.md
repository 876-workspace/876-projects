# Lead agent identity with the model logo, not a harness tile

Issue: PROJ-700 · Plan: Current AI catalogue data, Phase 8 · Worker: Gemini Neon high

Owner, 2026-12-07 (approved): on agent cards the big harness tile with the green online dot should go. The model name keeps its own logo (Claude starburst) beside it. The line under it shows the harness as its icon only, with no harness name.

## Where you work

Main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. Never `git checkout/switch/stash/reset/clean/commit`. Only `src/features/agents/presence/**` and their tests.

## Current code

`src/features/agents/presence/agent-row.tsx`:
- `AgentAvatar` (~line 165-195): harness `BrandTile` in a bordered tile, live dot top-right.
- `AgentIdentity` (~line 205-270): renders `<AgentAvatar>`, then the model line (`ModelName`, logo already beside the name), then `agent-meta` with `HarnessMark` plus `<span data-testid="agent-harness">{harness}</span>`, then the role chip.

## Target

1. `AgentIdentity` no longer renders `AgentAvatar`. Remove `AgentAvatar` and `BrandTile` if nothing else uses them (grep `src`); otherwise keep them for those callers only.
2. Model line unchanged: model logo + model name. When there is no model, the harness icon + harness name stays as the title (unchanged fallback).
3. Meta line: live dot (small `size-2` `bg-good` with the existing `live-delivery-ping` when live, `bg-fg-muted` otherwise, `aria-hidden`), then the harness icon only (`HarnessMark` with `aria-label`/`title` = harness name), then the role chip. Delete the `agent-harness` text span.
4. The accessible label on the group (`agentChipLabel`) still names model, harness, role and live state.
5. Apply the same to the compact row at ~line 330-345 if it shows the harness name as text next to the icon.

## Tests

Update `agent-row.test.tsx`: no `agent-tile` element in `AgentIdentity`; harness name not rendered as text but present as the icon's accessible name; live dot present when live.

## Done when

`pnpm vitest run src/features/agents` passes. Report lists changed files.
