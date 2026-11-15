---
size: medium
parent: 09-views
dependsOn:
  - 09b-what-changed
scopePaths:
  - apps/api/src/modules/docs/docs.undecided.ts
  - apps/api/src/modules/docs/docs.routes.ts
  - apps/api/src/modules/docs/docs.controller.ts
  - apps/api/src/modules/docs/index.ts
  - apps/api/src/modules/docs/__tests__
  - sdk/src/types/docs-progressive.ts
  - sdk/src/resources/docs.ts
  - src/features/docs
  - src/app/(app)/projects/[projectId]/docs
forbiddenPaths:
  - apps/api/prisma
  - apps/api/src/modules/delivery
---

# Phase 9c: Undecided

Size: M. Worker: Gemini Flash High. Parent: `09-views.md`. Depends on: 09b accepted.

## Goal

A person sees every place where the code makes a choice nobody decided, and turns one into a proposed Decision with one action. Proven by the API and web tests below.

## Confirm first (orchestrator, before launch)

- How to create a Decision from the API with a reference: the service function behind `decisions_create` and the one behind `decision_references_update` (`apps/api/src/modules/delivery/`). Name both, their inputs, and whether a Decision needs a Plan (Decisions have plan-scoped numbers). If it does, state here which Plan a Decision proposed from Docs belongs to, or that none is needed.
- Where a published unit's fields are stored (the same answer as brief 04).
- How documentation reports store "Questions for a person" (brief 07c: the report section `questions` of `report-documentation`).

## Context

- A `business-rule` page has the fields `rule`, `status` (`specified`, `observed`, `undefined`) and `openQuestions`. Other templates may have `openQuestions` too.
- The decision inbox lists Decisions with status `proposed` (`apps/api/src/modules/delivery/delivery.decision-inbox.ts`).
- The proposed Decision's title and context: `plans/progressive-documentation-standard/guidance/agent-text.md` §7. Labels: §6: `Undecided`, `Nobody decided this`, `Propose a decision`.

## Decisions that apply

- **D14**: "A generated view, Undecided, per Project… One action on each item… creates a Decision with status `proposed`… and a reference `governs` to the rule's Software Entity… Creating Decisions automatically for every open question is rejected."

## Contracts

```ts
// sdk/src/types/docs-progressive.ts
export const undecidedItemSchema = z.object({
  id: z.string(),                      // stable: hash of pageId and the question text
  source: z.enum(['undefined-rule', 'open-question', 'report-question']),
  question: z.string(),
  behaviour: z.string().nullable(),    // what the code does today, when known
  pageKey: z.string().nullable(), pageTitle: z.string().nullable(),
  entityId: z.string().nullable(),
  sourcePath: z.string().nullable(),
  proposedDecisionId: z.string().nullable(),
})
```

API: `GET /projects/:projectRef/docs/undecided?limit=&startingAfter=` and `POST /projects/:projectRef/docs/undecided/:id/propose`. SDK: `docs.undecided(...)`, `docs.proposeDecision(...)`.

## Steps

1. `docs.undecided.ts`, list: every active `business-rule` page whose `status` field is `undefined` (question: the page's `rule`; behaviour: the same text); every string in any active page's `openQuestions`; every item under "Questions for a person" in documentation reports of the Project's Runs. An item is dropped when a Decision that is not rejected already governs the item's entity and was created from it (matched by `proposedDecisionId`, stored as described in step 3).
2. Order: undefined rules first, then open questions, then report questions; newest page first within each.
**Scope ruling (orchestrator, 2026-11-14).** A Decision needs a Run, Plan or phase and this brief does not change that. A Decision proposed from Docs gets `runId` of the Run that last published a revision of the item's page; an item taken from a documentation report gets that report's Run. An item with no such Run is listed without the `Propose a decision` action and the API returns `projects/invalid-request` with the description `No Run to attach a decision to.` if it is called. Do not change `assertDecisionScope` or the inbox query.

3. Propose: create a Decision with status `proposed`, title and context from `guidance/agent-text.md` §7 with `{question}`, `{behaviour}` and `{path}` filled, and a reference with relation `governs` to the item's entity when it has one. Record the item id on the Decision so a second call returns the existing Decision and creates nothing. Use the service functions named under "Confirm first"; this brief adds no Decision logic of its own.
4. Route, controller, SDK methods. Proposing requires the permission that creating a Decision requires.
5. Page `Undecided` under the Project's Docs: each item shows the question, what the code does today, the page it comes from as a link, and the action `Propose a decision`. After proposing, the row shows the Decision's identifier as a link and no action.

## Tests

- API: a rule page with status `undefined`, a page with two open questions and a documentation report with one question give four items in the stated order.
- API: proposing creates one proposed Decision with a `governs` reference to the rule's entity; it appears in the decision inbox; proposing again returns the same Decision.
- API: after the Decision is accepted and the rule page is rewritten with status `specified`, the item is absent.
- API: a caller without permission to create Decisions gets the same error the Decision route gives.
- Web: the action calls the propose client once and the row then shows the Decision link.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm test:api:delivery-db
pnpm exec vitest run src/features/docs
```

## Report

`plans/progressive-documentation-standard/reports/09c-undecided-report.md`.
