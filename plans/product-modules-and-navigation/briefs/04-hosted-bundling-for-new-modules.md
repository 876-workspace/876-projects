# Declare the new Projects modules in the hosted package

## Objective

The 876 repository's hosted Projects package accepts the four new module keys from Phase 1 (`fleet`, `ai-usage`, `ai-catalog`, `code`) so the Projects SDK pin can move without the hosted package failing closed.

Tracking: Issue PROJ-822; plan "Product modules and simplified navigation", Phase 4; Repository: 876 (`876-workspace/876`); Branch: `feat/projects-hosted-new-modules` → pull request into `main`.

## When

After Phases 1 to 3 merge into Projects main and the orchestrator publishes the new Projects SDK tarball into `vendor/projects-sdk/` of the 876 repository. This Brief includes that pin bump only if the orchestrator has not already done it.

## Read first

- `packages/projects-hosted/src/modules.ts:10-60` (`communityDecisions`, `communityIcons`; "an undeclared capability fails closed")
- `packages/projects-hosted/src/cloud-modules.ts` and `modules.test.ts`
- Plan Decision D02 (`plans/product-modules-and-navigation/decisions/D02-advanced-features-become-modules.md` in the Projects repository)

## Requirements

Add to `communityDecisions`:

```ts
// Screens split out of Delivery and Integrations (Projects product modules plan D02).
fleet: { decision: 'bundled', with: 'delivery' },
'ai-usage': { decision: 'bundled', with: 'delivery' },
'ai-catalog': { decision: 'bundled', with: 'delivery' },
code: { decision: 'bundled', with: 'integrations' },
```

Bundled modules are not Core modules, so they need no icon entry. If the tests require one per key, follow the test's rule and say so in the report.

## Constraints

- No new Core module, plan or grant.
- No change outside `packages/projects-hosted` except the vendor pin, if included.

## Verification

`pnpm --filter @876/projects-hosted test` (scoped to the package). Report the counts.

## Deliverables

- Pull request into 876 `main` titled `feat(projects-hosted): Bundle the new Projects screen modules`.
- Report as a comment on the pull request, in the report template.
