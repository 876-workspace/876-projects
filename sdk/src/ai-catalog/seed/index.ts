import { z } from 'zod'

import { OPENAI_MODELS } from './models/openai.js'
import { ANTHROPIC_MODELS } from './models/anthropic.js'
import { GOOGLE_MODELS } from './models/google.js'
import { XAI_MODELS } from './models/xai.js'
import { DEEPSEEK_MODELS } from './models/deepseek.js'
import { MISTRAL_MODELS } from './models/mistral.js'
import { QWEN_MODELS } from './models/qwen.js'
import { ZAI_MODELS } from './models/zai.js'
import { MOONSHOT_MODELS } from './models/moonshot.js'
import { MINIMAX_MODELS } from './models/minimax.js'
import { XIAOMI_MODELS } from './models/xiaomi.js'
import { META_MODELS } from './models/meta.js'
import { COHERE_MODELS } from './models/cohere.js'
import { MICROSOFT_MODELS } from './models/microsoft.js'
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
  seedModelSchema,
  seedOrganizationSchema,
  seedPlanSchema,
  seedProviderSchema,
  seedRouteSchema,
  type SeedModelAlias,
} from './types.js'

export const SEED_MODELS = [
  ...OPENAI_MODELS,
  ...ANTHROPIC_MODELS,
  ...GOOGLE_MODELS,
  ...XAI_MODELS,
  ...DEEPSEEK_MODELS,
  ...MISTRAL_MODELS,
  ...QWEN_MODELS,
  ...ZAI_MODELS,
  ...MOONSHOT_MODELS,
  ...MINIMAX_MODELS,
  ...XIAOMI_MODELS,
  ...META_MODELS,
  ...COHERE_MODELS,
  ...MICROSOFT_MODELS,
]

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
// identifier differs from the canonical key (e.g. Junie "gpt",
// OpenCode "anthropic/claude-sonnet-5-5"). Global aliases stay on the model.
export function deriveHarnessAliases(): SeedModelAlias[] {
  return SEED_HARNESS_MODELS.filter(
    (binding) => binding.rawModelIdentifier !== binding.modelKey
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
  models: z.array(seedModelSchema),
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
    models: SEED_MODELS,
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
export * from './harnesses/launch-profile.js'
export * from './harnesses/launch-profiles.js'
export * from './harnesses/failure-messages.js'
