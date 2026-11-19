---
title: PostHog feature flags and multivariate experiments
summary: Server-side PostHog evaluation authority, local platform governance precedence, anonymous visitorId support, and ExperimentDecision SDK contracts.
layer: internals
kind: architecture
sources:
  - apps/api/src/providers/posthog/flags.ts
  - apps/api/src/services/features.ts
  - apps/api/src/modules/features/features.service.ts
  - packages/core/src/platform/experiments.ts
  - packages/platform/src/resources/features.ts
  - apps/console/src/lib/features/index.ts
  - apps/876/src/lib/features/index.ts
replaces:
  - /root/projects/876/docs/architecture/024-posthog-experiments.md
---

# PostHog feature flags and multivariate experiments

Core `apps/api` is the server-side authority for evaluating PostHog feature flags and A/B/n multivariate experiments. Experiments select presentation variants only and **never** grant permissions or bypass authorization (see Console/App RBAC).

## Server-side evaluation (`apps/api/src/providers/posthog/flags.ts`)

- Evaluation runs inside `apps/api` via `posthog-node` with `FEATURE_FLAG_EVALUATION_TIMEOUT_MS = 3_000` (3 seconds) and local evaluation polling every `FEATURE_FLAGS_POLLING_INTERVAL_MS = 30_000` (30 seconds) when `personalApiKey` is configured.
- Each evaluation makes one scoped `evaluateFlags()` call passing `flagKeys`; deprecated `getFeatureFlag` and `getFeatureFlagPayload` APIs must not be used.
- `FeatureFlagEvaluator.evaluate()` returns `Map<string, { enabled: boolean; variant: string | null; payload: unknown }>`, reading payloads from the same snapshot with zero extra provider round-trips (`null` when absent).
- Accessing a flag emits `$feature_flag_called` once per `(distinctId, flag, value)` tuple, deduplicated by the SDK.

## Local platform governance precedence

{% rule id="core-local-feature-governance-wins" name="Local feature governance overrides PostHog rollouts" status="specified" %}
Local Postgres feature rules always beat PostHog rollout state in fixed order: global kill switch (`feature.enabled = false` clears variant and payload), parent/child feature hierarchy, explicit organization and user overrides, and finally subscription/module entitlements.
{% source path="apps/api/src/services/features.ts" role="enforcer" /%}
{% decision id="ADR-024" status="accepted" /%}
{% /rule %}

## Anonymous visitor support

`FeatureEvaluationContext` accepts an optional `visitorId`. When `userId` is `null` (for example on landing, registration, or pre-login flows), the supplied `visitorId` is passed as PostHog's `distinctId`. Establishing a durable anonymous visitor identifier remains the responsibility of each consuming web application.

## Client contract (`ExperimentDecision<T>`)

`@876/platform` (`packages/platform/src/resources/features.ts`) and `@876/core/platform` (`packages/core/src/platform/resources/features.ts`) expose `getExperiment<T>(featureSlug, context)` as thin transport wrappers over the single resolver `resolveExperimentDecision` (`packages/core/src/platform/experiments.ts`):

```ts
export type ExperimentDecision<T = unknown> = {
  key: string
  enabled: boolean
  variant: string | null
  payload: T | null
  isControl: boolean
}
```

Web hosts wrap cached request-scoped evaluation with `createAppExperimentResolver` (for example in `apps/console/src/lib/features/index.ts` and `apps/876/src/lib/features/index.ts`).

## Used by

{% used-by targets=["permissions:CONS/console-rbac-pattern", "architecture:CORE/module-runtime-access"] %}
- Core feature evaluation endpoints (`apps/api/src/modules/features/`).
- Console, Account (`apps/876`), Invoice, and hosted Projects feature & experiment helpers.
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/providers/posthog/flags.ts" symbol="FeatureFlagEvaluator" role="owner" /%}
{% source path="apps/api/src/services/features.ts" role="enforcer" /%}
{% source path="packages/core/src/platform/experiments.ts" symbol="resolveExperimentDecision" role="owner" /%}
{% source path="packages/platform/src/resources/features.ts" role="caller" /%}
{% source path="apps/console/src/lib/features/index.ts" role="caller" /%}
{% decision id="ADR-024" summary="PostHog experiments and multivariate testing with local governance precedence" status="accepted" /%}
