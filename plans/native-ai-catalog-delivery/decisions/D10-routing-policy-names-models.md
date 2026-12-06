# The organization routing policy names models and harnesses, not profiles

## Context

`agentRoutingPolicySchema` in `sdk/src/agent-configuration.ts` has `harnessOrder`, `modelsByHarness` (harness to one model) and `profilesByRole` (role to profile names). Profile names only exist on one machine, so a server-side policy that names them only works where those names exist. Model policy rules (`ModelPolicyRules`, selectors with `harness`, `model`, `family` in `sdk/src/preferences/catalog.ts`) already describe what is allowed.

## Decision

- `profilesByRole` is replaced by `routesByRole: Record<role, Array<{ model: string; effort?: string; harness?: string }>>` (at most 20 per role). Order is preference order.
- `modelsByHarness` stays: the default model when a target names only a harness.
- `harnessOrder` stays: the order used when a model is exposed by several harnesses.
- When a launch has no model, the daemon walks `routesByRole[role]`, then `routesByRole.implementer`, skipping routes the model policy denies or whose harness has no install on the machine, and picks the first with quota.
- Pre-launch: no conversion of stored `profilesByRole` values; the migration in Phase 6 clears the field from stored policies.

## Rationale

A policy is organization data and must mean the same on every machine.

## Alternatives considered

- Keep profile names in the policy: breaks on machines without those profiles, as now.

## Consequences

Phase 6 changes the schema, the agent-configuration service and its settings UI, and the CLI routing (`cli/src/operator/routing.ts`).
