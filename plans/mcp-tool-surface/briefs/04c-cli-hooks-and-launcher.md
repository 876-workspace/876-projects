---
size: medium
---

# Phase 4c: CLI hooks, launcher and delegation text

Decisions: D02, D03. Text: `guidance/agent-text.md` §7, §8. Needs Phase 3b and Phase 3c committed. Runs in parallel with 4a, 4b and 5.

## Goal

Hooks, the launcher's connect check, delegation prompts, recovery reports, preflight and `eight76` text work with the six tools and name no legacy tool.

## Owns

`cli/src/**` files that contain a legacy tool name, except `cli/src/operator/**` (3c's). Known: `cli/src/integration/{hook-run,hook-normalize,hook-config,hook-lineage.test,integration.test}.ts`, `cli/src/daemon/{recovery-report,preflight,delegations,delegate-cli.test,delegations.test}.ts`, `cli/src/delegation.test.ts`, `cli/src/cli.ts` (text only; leave 3c's dispatch lines alone). Also `scripts/claude/**`, `sdk/src/runtime/__fixtures__/**` (fixture tool names used by CLI tests), and `plans/mcp-tool-surface/reports/04c-cli-hooks-and-launcher-report.md`.

## Forbidden

`mcp/**`, `apps/**`, `docs/**`, other `sdk/src/**`.

## Confirm first

- How hooks detect 876 MCP calls in each harness's event stream (`hook-normalize.ts`), e.g. matching `mcp__876-projects__session_start` or `session_start`. List each pattern.
- The launcher's "connected" rule (the first MCP call proves the worker joined) and where it lives.
- What `hook-config.ts` writes into harness configs (the Claude PreToolUse matcher, agy and Codex settings).

## Steps

1. **Behaviour.**
   - Name patterns for `session_start`/`session_update`/`session_end` become `projects_session` (with the `action` read from the tool input where the hook needs to know which one).
   - `brief_context` becomes `projects_context` with a `brief` input.
   - `execution_report_submit` becomes `projects_workflow` with `name: "execution.report"`.
   - Any other legacy name match → the matching gateway tool plus input discriminator from `inventory.csv`.
   - The connected check accepts any tool whose bare name starts with `projects_` (agent-text §8).
2. **`hook-config.ts`.** The Claude PreToolUse matcher written into settings becomes exactly agent-text §8's line. The equivalents for other harnesses get the same substitution.
3. **Text.** Apply §7 to hook output lines, delegation prompts, recovery reports and preflight messages. Lines it doesn't fit → `TODO(guidance)`.
4. **Fixtures.** Harness event fixtures that contain legacy tool calls are rewritten to the new tool name and input shape, so the tests exercise real new-shape events.

## Verification

`pnpm --dir cli exec vitest run src/integration src/daemon src/delegation.test.ts`, then `pnpm --dir cli typecheck`, then the legacy-name `rg` over `cli/src scripts/claude sdk/src/runtime/__fixtures__`, explained as in 4a.

## Done when

Green, and the report lists each behaviour change (old pattern → new pattern, file:line).
