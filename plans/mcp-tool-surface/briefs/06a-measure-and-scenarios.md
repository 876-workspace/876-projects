# Phase 6a: whole-repo checks, measurements and scenarios (no install)

Read `00-shared-rules.md` first. Worker: agy Gemini 4 Hydrogen (XHigh) on hz-main (Codex is out of quota until 2026-11-20), main tree of `/root/projects/876-projects`, branch `feature/mcp-tool-surface`. Commit nothing. Do NOT run `pnpm agent-tools:build`, `pnpm --dir mcp build`, `scripts/agent-tools/install.sh` or any deploy: the live MCP runs from this checkout and other workers are using it.

The live MCP already serves the six gateway tools (built 2026-11-16 18:42; commit 6f34c269's fixes are not in it yet). Measure that build, and measure source with `measure-mcp-surface.mjs --source` for the current numbers.

## Do (steps from `06-build-install-verify.md`)
1. Step 1, every command through `eight76 heavy`. Record command → result → observed. A failure in a package this branch didn't touch: record it and go on.
2. Step 5: the Phase 0b measurements (Codex and agy first-turn tokens; Claude Code `/context` if you can run it non-interactively, else `not-run` with the reason). Before numbers are in `reports/00*`.
3. Step 6: the three scenarios in agy and Grok (`grok -m grok-4.7`) and, if Codex quota is back, Codex (agy: `agy3`, model Claude Sonnet medium if its quota allows, else Gemini 4 Hydrogen XHigh). Claude Code scenario: `not-run` unless it costs only Sonnet low. Sandbox Issues: create, then delete.
4. Answer in the report: does the default `projects_context` result stay ≤ 8,000 chars (per-section caps sum to ~10,400)? If not, cap the total in `mcp/src/gateway/context.ts` with a test; that file is yours for this one change. Add a `workflow` resource summary in `mcp/src/gateway/summaries.ts`: "Multi-step operations you run with projects_workflow".
5. Gate (step 7): plan §2 targets, met or with evidence.

## Owns
`plans/mcp-tool-surface/reports/06-verification.md`, `mcp/src/gateway/context.ts`, `mcp/src/gateway/summaries.ts` and their tests.

## Report
`reports/06-verification.md` with before/after tables and reduction percentages, plus the Execution Report.
