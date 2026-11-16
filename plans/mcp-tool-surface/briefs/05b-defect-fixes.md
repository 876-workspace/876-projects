# Phase 5b: fix the gateway Defects and live findings

Read `00-shared-rules.md` first. Worker: claude2 (Sonnet, medium effort) on foxy-boxy, in its own checkout of `feature/mcp-tool-surface`. Pull first (`git pull --ff-only`). Commit nothing; leave the diff for the orchestrator. Don't run `pnpm agent-tools:build` or `install.sh` on foxy-boxy (the live MCP there runs from that checkout).

## Owns
`mcp/src/gateway/**`, `mcp/src/operations/**`, `mcp/src/tool-authorization.ts`, their tests.

## Fix
1. `projects_describe` answers a revoked principal (`gateway/describe.ts` `handleDescribe` uses `config.principal` cached at startup). Re-verify the credential the same way an operation call does; refuse with the existing credential-rejected text. Flip `security.test.ts` `Defect: refuses projects_describe` from `it.fails` to `it`.
2. `projects_context` turns `auth/credential-rejected` into a non-error "Unavailable" section (`gateway/context.ts` `handleContext`). Return an error result instead. Flip its `it.fails`.
3. Validation runs before authorization in `operations/registry.ts` `dispatchOperation`, so an unauthorized caller gets a hidden operation's input schema. Authorize first (`toolPolicyDenial`, passing config into the registry), then validate. Add a test.
4. The Not-authorized text ends `..` (`tool-authorization.ts` `explainDenial`). Make it end with one period. Add a test.
5. Live findings (observed 2026-11-16 against the installed build):
   - `projects_read` with `fields: ["id","title","status"]` on `run_step list` returned `{}`. Projection must apply to each record inside list envelopes (`steps`, `runs`, …), not to the envelope. Add a test.
   - `projects_write run_step create` returned `"id": "phase-6-verify"` (the key) instead of the created `impstp_…` id. Return the record id. Add a test.
   - `projects_read run list` and `run get` returned raw JSON, not the summary-first lines from `guidance/agent-text.md` §5 with the operation line first. Check `view: summary` applies to these operations; fix if it doesn't.
   - `projects_context` with `include: ["run","handoff","project"]` and no Brief returned `{}`. It should say plainly which sections had nothing, and why.

## Checks (record as observed)
- `pnpm --dir mcp exec vitest run src/gateway src/operations`
- `pnpm --dir mcp test`, `pnpm --dir mcp typecheck`

## Report
Write `plans/mcp-tool-surface/reports/05b-defect-fixes-report.md` and submit the Execution Report through `projects_workflow execution.report`.
