# Harness logos on live view cards

## Summary
Brief 15b found the Brief 15 code already in the working tree and in HEAD (`fff5652bb`), so no source changes were made. `HarnessMark` exists and is used by the agent row, crew, timeline, usage card, step list, runs grid and fleet machine agents. `identityLine` returns model and effort only; `agentChipLabel` keeps the harness name. The Claude Code SVG is the pixel avatar, not the starburst. Claude Code, Codex, Antigravity, opencode, Pi and Hermes have distinct SVGs (distinct md5 sums).

## Changed files
None in this pass. Existing: `src/features/agents/presence/harness-mark.tsx`, `row-face.ts`, `agent-row.tsx`, `agent-row.test.tsx`, `src/features/agents/fleet/agent-crew.tsx`, `src/features/fleet/machine-agents.tsx`, timeline files, `runs-grid.tsx`.

## Verification
- `npx vitest run src/features/agents/presence src/features/delivery/components/timeline src/features/fleet src/features/agents/fleet --maxWorkers=1`: 268 passed, 1 failed (observed). The failure is `src/features/fleet/fleet-page.test.tsx:348`, `getByText('Max 20x')`, an account bucket label unrelated to logos.
- Typecheck: not run, as instructed.

## Left over
- The `fleet-page.test.tsx` "Max 20x" failure needs checking by whoever owns the fleet accounts change.
