# Write the product modules documentation

## Objective

After Phases 1 to 4 merge, read the merged code and publish one page with the `docs.write` workflow to project PROJ: "Modules in 876 Projects". It covers the three tiers, every module with its default and dependencies (table generated from `sdk/src/product/modules.ts`), what each reason in Settings → Modules means, that screen modules (`fleet`, `ai-usage`, `ai-catalog`, `code`) hide screens but never stop agent infrastructure (D03), and how to write a module definition. Update the existing modules page if `projects_context` lists one; do not create a second.

Tracking: Issue PROJ-824; plan "Product modules and simplified navigation", Phase 5; Worker: local documentation worker with the 876 Projects MCP (not a cloud agent).

## Constraints

No repository files. Stripe-style: short sections, a table per concept, no marketing copy.

## Verification

The page renders in 876 Projects docs and every module key in `sdk/src/product/modules.ts` appears in its table.
