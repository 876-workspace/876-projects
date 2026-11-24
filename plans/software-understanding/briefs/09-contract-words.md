# Phase 9: Every public Invoice field and operation has a description and an example

## Goal
The contract has the words the references need. Monorepo work.

## Issues
BILL-1.

## Scope
Public Invoice resources first: customers, contacts, items, quotes, invoices, recurring invoices, payments, credit notes, expenses, taxes. Internal routes are out of scope and marked internal.

## Read first
`apps/billing-api/src/http/openapi/registry.ts`, `v1-contract.ts`; `packages/billing/src/types/*.schema.ts`; `.agents/rules/types.md`, `sdk-conventions.md`.

## Why the words are missing (research applied, verified)
Each shape exists three times: documented interfaces in `packages/billing/src/types/*.ts`, undocumented Zod in `*.schema.ts`, and Zod again in `apps/billing-api/src/modules/*/*.schemas.ts`. A frozen compatibility contract (`v1-contract.generated.ts`, 179,022 lines, applied by `v1-contract.ts`) overwrites live Zod output unless a route sets `v1Contract: 'route'`.

## Work
0. Remove the frozen contract. Pre-launch there is no outside caller. Compare every operation's live schema with it first and list real differences; fix the schema where the SDK depends on the frozen shape. `contracts/v1/openapi.json` becomes generated output only.
0b. `packages/billing/src/types/*.schema.ts` is the owner; routes import it. Move existing JSDoc words into `.meta({ description, example })` through a typed `docField` helper that requires both. Zod 4 and `zod-openapi` already carry these; add no dependency. Allowed-value meanings use `x-enum-descriptions`; `x-secondary` marks More parameters.
0c. Extend `scripts/check_express_contract.ts`: a new public field needs a description of at least four words and an example; a described field may not lose them; the undocumented count only falls.
1. Mechanism: descriptions and examples through the schema library's metadata so `zod-openapi`, generated SDK comments and the docs collector read one source. Components are shared references, so a field described once appears everywhere; today repeated inlining makes 20,826 entries of far fewer real fields. Measure distinct fields before and after.
2. Each operation: plain summary, description, operation ID, auth sentence, errors, side effects, idempotency, one request and one response example. The 82 placeholder summaries go.
3. Examples validate against their schema in a test. SDK examples compile in a test.
4. `check:contract-words` reports coverage by resource; a baseline file only shrinks; a new public field without a description fails.
5. Writers work one resource at a time from the code and the agreed statements. A description never repeats the field name, says when the value changes, and gives each allowed value its own line.

## Verification
Coverage for the ten resources is complete; contract tests and SDK typecheck pass; the response shape is unchanged (compare the contract with descriptions removed).

## Report
`reports/09-contract-words-report.md`
