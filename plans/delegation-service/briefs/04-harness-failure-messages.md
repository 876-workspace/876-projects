# Harness failure messages in the AI catalog

Issue: PROJ-286
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decision: D05 in `plans/delegation-service/decisions/`.
Another worker edits `cli/src/cli.ts`, `cli/src/daemon/delegate-admission.ts`, `cli/src/daemon/engine.ts`,
`cli/src/daemon/commands.ts` and `apps/api/src/modules/execution-requests/` at the same time. Do not edit
those files or `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts`.

Read `AGENTS.md` first.

## Objective

The patterns that tell a worker ran out of quota, hit a rate limit or lost its sign-in are listed per
harness in the shared SDK catalog, with recorded examples, and the CLI reads them from there.

## Current code

- `cli/src/end-reason.ts`, about line 134: one combined regex string for quota and rate-limit messages
  across all harnesses. `isQuotaOrAuthMessage` (line 159), `extractTerminalFailure` (line 357),
  `classifyWorkerEnd` (line 520) and the auth matchers nearby use it.
- `cli/src/daemon/classify.ts` and `cli/src/daemon/wait-health.ts` consume the results (`endClass`
  `quota` and `auth`, wait reason `quota-exhausted`).

## Target shape

1. New file `sdk/src/ai-catalog/seed/harnesses/failure-messages.ts`, exported from the seed index:

   ```ts
   export type HarnessFailureKind = 'quota' | 'rate-limit' | 'auth'
   export type HarnessFailureMessage = {
     kind: HarnessFailureKind
     pattern: string // RegExp source, case-insensitive
     examples: string[] // real messages, trimmed of personal data
   }
   export const GENERIC_FAILURE_MESSAGES: HarnessFailureMessage[]
   export const HARNESS_FAILURE_MESSAGES: Partial<Record<LaunchHarnessId, HarnessFailureMessage[]>>
   ```

   Move every alternative of today's regex into `GENERIC_FAILURE_MESSAGES` or into the harness it belongs
   to (for example `usage_limit_reached` for Codex, `resource exhausted` for agy and Gemini). Take examples
   from existing tests in `cli/src/end-reason.test.ts` and `cli/src/daemon/classify.test.ts`, and from the
   PROJ-244 and PROJ-259 Issue text. Every entry has at least one example.
2. A function in the same file, `failureMessageMatcher(harness?: string)`, returns the compiled patterns
   for that harness plus the generic ones.
3. `cli/src/end-reason.ts` builds its matchers from the catalog. Functions that know the harness pass it;
   others use all patterns. Behaviour for current inputs does not change.
4. A test iterates every entry and asserts each example matches its own pattern and kind, and that no
   example of one kind matches a pattern of another kind in the same harness.

## Constraints

No version fields. Do not change exit classes or wait reasons.

## Verification

- Run `pnpm --dir cli exec vitest run src/end-reason.test.ts src/daemon/classify.test.ts src/daemon/wait-health.test.ts src/daemon/request-exit-class.test.ts`
  (they must pass unchanged), `pnpm --dir sdk exec vitest run src/ai-catalog`, and typecheck `cli` and `sdk`.
  Report the commands and results.

## Deliverables

Code, tests and the Execution Report.
