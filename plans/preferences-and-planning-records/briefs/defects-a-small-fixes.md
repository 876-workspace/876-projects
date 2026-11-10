# Defects A: three small API fixes

Size: S. Worker: Gemini (agy2). Not a phase brief; fixes defects found by the whole API suite. Touch only the files named here. Report: `plans/preferences-and-planning-records/reports/defects-a-small-fixes-report.md`.

## 1. preferences.service.ts imports another module's repository

`apps/api/src/modules/preferences/preferences.service.ts` line 17 imports `bumpGuidanceVersion` from `../guidance/guidance.repository.js`. The rule (`apps/api/src/modules/__tests__/module-boundaries.test.ts`, test "never imports another module's repository") requires cross-module calls to go through the owning module's `index.ts`.

Steps:
1. Open `apps/api/src/modules/guidance/index.ts`. If it does not export `bumpGuidanceVersion`, add `export { bumpGuidanceVersion } from './guidance.repository.js'`.
2. In `preferences.service.ts` change the import to `import { bumpGuidanceVersion } from '../guidance/index.js'`.
3. Run `pnpm --filter @876/projects-api exec vitest run src/modules/preferences src/modules/guidance`. If importing `../guidance/index.js` creates a circular import that breaks a test, stop, do not work around it, and write the exact error in the report.

## 2. automation.controller.ts: `testRuleBodySchema` is undefined at import

`apps/api/src/modules/custom-modules/__tests__/custom-modules.automation.test.ts` fails to load: `TypeError: Cannot read properties of undefined (reading 'extend')` at `apps/api/src/modules/automation/automation.controller.ts:25`. `testRuleBodySchema` is defined in `automation.schemas.ts:194`, so this is an import cycle or a mock.

Steps:
1. Run `pnpm --filter @876/projects-api exec vitest run src/modules/custom-modules/__tests__/custom-modules.automation.test.ts` and read the full stack.
2. Find which import cycle makes `automation.schemas.js` evaluate after `automation.controller.ts` (the stack shows the chain). Check whether a `vi.mock` in the test replaces `automation.schemas.js` without `testRuleBodySchema`.
3. Fix the cause only if the fix is a one-line import change or a missing key in the test's mock. Otherwise write the full chain in the report and change nothing.

## 3. Report only

Run `pnpm --filter @876/projects-api exec vitest run src/modules/__tests__/domain-lint.test.ts` three times, once alone. Report whether "rejects imports from plans to docs" fails alone or only under load (it has a 30 s timeout). Change nothing.

## Done when

- `module-boundaries.test.ts` "never imports another module's repository" no longer lists `preferences.service.ts` (reviews files may still be listed; they are not yours).
- Item 2 passes, or the report holds the exact chain.
- Report written with the template in `briefs/00-shared-rules.md`, including the YAML front matter.
