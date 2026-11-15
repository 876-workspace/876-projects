# L19: `@876/ui` without domain SDK imports

**Trigger:** before split Stage 2. Decision D18. Monorepo branch. Uses the Phase 01 list (section F.2) of imports from
`@876/ui` into `@876/crm`, `@876/time`, `@876/work`, `@876/communications`, `@876/account`, `@876/telemetry`.

## Do

For each import: move the component that needs the domain into that domain's package under a `ui` entrypoint
(`@876/crm/ui`, …) or into the product that uses it, and replace the import in `@876/ui` with props the host fills.
`@876/ui` keeps primitives, layout and theming and depends on `@876/core` at most. Update each consumer's imports.
One commit per domain.

## Checks

`pnpm --filter @876/ui build`, each moved package's build and tests, Invoice and Console builds;
`grep -rn "@876/(crm|time|work|communications|account|telemetry)" packages/ui/src` → nothing.
