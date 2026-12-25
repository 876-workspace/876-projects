import { z } from 'zod'

import { SEED_ORGANIZATIONS } from './organizations.js'
import { SEED_PROVIDERS } from './providers.js'
import { SEED_PLANS } from './plans.js'
import { SEED_ROUTES, SEED_HARNESS_ROUTES } from './routes.js'
import { SEED_HARNESS_MODELS } from './harness-models.js'
import { FIRST_PARTY_HARNESSES } from './harnesses/first-party.js'
import { CODING_AGENT_HARNESSES } from './harnesses/coding-agents.js'
import { CONTROLLER_HARNESSES } from './harnesses/controllers.js'
import {
  CATALOG_LAUNCH_IDS,
  HARNESS_LAUNCH_PROFILES,
} from './harnesses/launch-profiles.js'
import {
  seedHarnessModelSchema,
  seedHarnessRouteSchema,
  seedHarnessSchema,
  seedModelAliasSchema,
  seedOrganizationSchema,
  seedPlanSchema,
  seedProviderSchema,
  seedRouteSchema,
  type SeedModelAlias,
} from './types.js'

export const SEED_HARNESSES = [
  ...FIRST_PARTY_HARNESSES,
  ...CODING_AGENT_HARNESSES,
  ...CONTROLLER_HARNESSES,
].map((harness) => {
  const id = CATALOG_LAUNCH_IDS[harness.key]
  const launchability = id
    ? 'headless-cli'
    : harness.kind === 'terminal-agent'
      ? 'unverified'
      : 'not-launchable'
  return {
    ...harness,
    launchability,
    launchProfile: id ? HARNESS_LAUNCH_PROFILES[id] : null,
  }
})

// Harness-scoped aliases derived from harness-model bindings whose exposed
// identifier differs from the canonical key without implying extra options
// (e.g. Junie "gpt", OpenCode "anthropic/claude-sonnet-5-5"). Bindings that
// encode options in the model id (e.g. Antigravity effort suffixes) stay on
// AiHarnessModel.impliedOptions instead of bare aliases (D08).
export function deriveHarnessAliases(): SeedModelAlias[] {
  return SEED_HARNESS_MODELS.filter(
    (binding) =>
      binding.rawModelIdentifier !== binding.modelKey &&
      Object.keys(binding.impliedOptions ?? {}).length === 0
  ).map((binding) =>
    seedModelAliasSchema.parse({
      modelKey: binding.modelKey,
      alias: binding.rawModelIdentifier,
      scope: 'harness',
      harnessKey: binding.harnessKey,
      routeKey: binding.routeKey ?? null,
    })
  )
}

const seedCatalogSchema = z.strictObject({
  organizations: z.array(seedOrganizationSchema),
  providers: z.array(seedProviderSchema),
  harnesses: z.array(seedHarnessSchema),
  routes: z.array(seedRouteSchema),
  harnessRoutes: z.array(seedHarnessRouteSchema),
  harnessModels: z.array(seedHarnessModelSchema),
  plans: z
    .array(seedPlanSchema)
    .refine(
      (plans) =>
        new Set(plans.map((plan) => `${plan.providerKey}\0${plan.key}`)).size ===
        plans.length,
      'Plan (providerKey, key) pairs must be unique within the seed.'
    ),
})

// Validates the whole bootstrap dataset. Throws on the first invalid record.
export function validateSeedCatalog() {
  return seedCatalogSchema.parse({
    organizations: SEED_ORGANIZATIONS,
    providers: SEED_PROVIDERS,
    harnesses: SEED_HARNESSES,
    routes: SEED_ROUTES,
    harnessRoutes: SEED_HARNESS_ROUTES,
    harnessModels: SEED_HARNESS_MODELS,
    plans: SEED_PLANS,
  })
}

export {
  SEED_ORGANIZATIONS,
  SEED_PROVIDERS,
  SEED_PLANS,
  SEED_ROUTES,
  SEED_HARNESS_ROUTES,
  SEED_HARNESS_MODELS,
}
export * from './types.js'
export * from './claude-family.js'
export * from './harnesses/launch-profile.js'
export * from './harnesses/launch-profiles.js'
export * from './harnesses/harness-names.js'
export * from './harnesses/failure-messages.js'
