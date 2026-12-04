# Harness failure messages in the AI catalog: Execution Report

Issue: PROJ-286. Result: completed. Nothing committed.

## What changed

- `sdk/src/ai-catalog/seed/harnesses/failure-messages.ts` (new, exported from the seed index): types
  `HarnessFailureKind` and `HarnessFailureMessage`, `GENERIC_FAILURE_MESSAGES`, `HARNESS_FAILURE_MESSAGES`
  (codex: `usage_limit_reached`, login prompt; agy: `resource exhausted`; command-code: `cmd login`), and
  `failureMessageMatcher(harness?)`. It returns the compiled patterns plus `matching(kinds)`, one
  case-insensitive RegExp for the given kinds. Without a harness (or with none known) it includes every
  harness's patterns; with a harness it includes that harness's plus the generic ones. Every entry has examples
  taken from the CLI tests and the recorded Codex, Antigravity, Command Code, OpenRouter and OpenCode messages.
- `cli/src/end-reason.ts`: the combined quota regex and the auth regex are now built from the catalog
  (`quota` and `rate-limit` together form the usage-limit matcher). `isQuotaOrAuthMessage` takes an optional
  harness. `classifyWorkerEnd` and `extractTerminalFailure` do not know the harness, so they use all patterns;
  behaviour for current inputs is unchanged. The local `httpCode` helper stays for the permission regex.
- `sdk/src/ai-catalog/seed/failure-messages.test.ts` (new): for the generic list and each harness list plus
  generic, every entry has an example, each example matches its own pattern, and no example matches a pattern
  of another kind. Also covers `failureMessageMatcher` per harness, with no harness, and with an unknown one.

## Verification

- `pnpm exec vitest run src/ai-catalog` in `sdk`: 2 files, 24 tests passed.
- `pnpm exec vitest run src/end-reason.test.ts src/daemon/classify.test.ts src/daemon/wait-health.test.ts src/daemon/request-exit-class.test.ts` in `cli`: 4 files, 88 tests passed (unchanged tests).
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit` in `cli`: exit 0.
- Same in `sdk`: exit 2, three errors, all in `src/agent-lineage.test.ts` (2) and `src/daemon-commands.test.ts` (1),
  not in files this work touched.

## Left

- No caller outside `end-reason.ts` passes a harness yet; `quota-parsers.ts` calls `isQuotaOrAuthMessage`
  and could pass its harness.
- The SDK tsc errors above predate this change.
