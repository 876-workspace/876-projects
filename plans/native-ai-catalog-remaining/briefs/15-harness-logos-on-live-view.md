# Show the harness as a logo on live view cards

Issue: PROJ-373 · Plan: Native AI catalog, Phase 15 · Worker: Gemini `gemini-4-neon` high on agy2 or agy3, or Sonnet high on claude2

## Objective

On the Agents page, an agent card prints the harness as text ("Claude Code · Orchestrator"). That text takes the room the model and effort need. Replace the harness name with the harness's own logo, keep the name as the accessible label and tooltip, and make sure each harness shows its own mark. The owner's words, 2026-12-06: the Claude Code mark is the Claude Code avatar, not the Claude starburst; Codex, Antigravity, opencode, Pi, Hermes and the other harnesses each show their own logo.

This phase runs last, after Phase 14, so it merges into the single deploy.

## Where you work

Web app only: `src/features/agents/**`, `src/features/fleet/**`, `src/features/delivery/components/timeline/**` and `src/ai/branding/**`. Brand SVGs live under the SDK branding assets (`sdk/src/shared/ai-branding`). Don't change API code.

## Facts you need (read the files first; line numbers move)

- `src/features/agents/presence/row-face.ts`: `identityLine()` joins model, harness name and effort with " · "; `agentChipLabel()` in `agent-row.tsx` does the same for the accessible label.
- `src/features/agents/presence/identity.ts`: `harnessLabels` maps harness keys to names; `harnessIconKey` is already resolved for every execution.
- `src/features/agents/presence/agent-row.tsx`: `AgentAvatar` already shows the harness mark in a tinted tile, and `BrandTile` draws `AiBrandIcon` at 14, 16 or 20 px.
- `src/ai/branding/react/ai-brand-icon.tsx` resolves an icon key through the branding manifest. The harness assets are `harnesses/<key>.svg` (29 today). Check that `harnesses/claude-code` is the Claude Code avatar mark and not the starburst; if it is the starburst, replace the SVG with the avatar and record where it came from in the provenance file next to the assets.
- Phase 11 already added the models.dev icon source. Harness logos don't come from models.dev, which lists providers and labs, not harnesses.
- The card in the owner's screenshot shows "Claude Sonnet 5.5" as the title line, with "Claude Code · Orchest…" under it, then an effort chip.

## Steps

1. List every place that prints a harness name next to a model: `identityLine` callers, `agentChipLabel`, the fleet line (`session-fleet-line.tsx`), the timeline (`agent-timeline.tsx`, `timeline-usage-card.tsx`) and the runs grid. Write the list in the report.
2. Add a small `HarnessMark` component in `src/features/agents/presence/` that renders the harness icon at 14 px with `aria-label` and a tooltip of the harness name. An unknown harness shows the generic terminal mark and its raw name in the tooltip.
3. Change `identityLine` to return model and effort only, and render `HarnessMark` before them in the card. The role stays as text only through `meaningfulRole`; "Orchestrator" shows as a short role chip or a tooltip, not in the identity line.
4. Keep `agentChipLabel` complete (it includes the harness name) so screen readers still hear it.
5. Apply the same change to the other places from step 1.
6. Confirm the Claude Code, Codex, Antigravity, opencode, Pi and Hermes marks resolve to distinct logos. Add a missing SVG with its source in the provenance file.

## Constraints

- No new dependency. Use the existing `AiBrandIcon`.
- Tests only for the files you change: `agent-row`, `row-face`, `identity`, the fleet line and the timeline. Run them with `npx vitest run <paths> --maxWorkers=1` from the repository root. No full typecheck or full suite; the orchestrator runs them once at the end.
- Pre-launch: no compatibility alias for the old identity line.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

The model's logo choice, brand colours and the catalog pages (Phase 10).

## Verification

- Scoped tests above pass, including a new test that the identity line has no harness text and the harness mark has its name as accessible label.
- A screenshot is not required; describe what the card shows in the report.

## Deliverables

The changes, the list from step 1, and a report with each check as command, result and whether observed.
