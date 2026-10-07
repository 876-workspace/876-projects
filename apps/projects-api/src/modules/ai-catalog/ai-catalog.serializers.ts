import {
  aiHarnessRouteSchema,
  aiHarnessSchema,
  aiModelSchema,
  aiProviderSchema,
  aiRouteSchema,
  resolvedAiAttributionSchema,
  type AiHarness,
  type AiHarnessRoute,
  type AiModel,
  type AiProvider,
  type AiRoute,
  type ResolvedAiAttribution,
} from '@876/projects/contracts'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'

type DbTime = bigint | number

export type AiProviderRow = {
  id: string
  key: string
  name: string
  iconKey: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiModelRow = {
  id: string
  key: string
  name: string
  providerKey: string
  iconKey: string | null
  aliases: string[]
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiHarnessRow = {
  id: string
  key: string
  name: string
  iconKey: string | null
  providerKey: string | null
  capabilities: string[]
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiRouteRow = {
  id: string
  key: string
  name: string
  gatewayProviderKey: string | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type AiHarnessRouteRow = {
  id: string
  harnessKey: string
  routeKey: string
  providerKey: string | null
  createdAt: DbTime
}

export function serializeAiProvider(row: AiProviderRow): AiProvider {
  return aiProviderSchema.parse({
    ...row,
    object: 'projects.ai-provider',
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiModel(row: AiModelRow): AiModel {
  return aiModelSchema.parse({
    ...row,
    object: 'projects.ai-model',
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiHarness(row: AiHarnessRow): AiHarness {
  return aiHarnessSchema.parse({
    ...row,
    object: 'projects.ai-harness',
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiRoute(row: AiRouteRow): AiRoute {
  return aiRouteSchema.parse({
    ...row,
    object: 'projects.ai-route',
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeAiHarnessRoute(
  row: AiHarnessRouteRow
): AiHarnessRoute {
  return aiHarnessRouteSchema.parse({
    ...row,
    object: 'projects.ai-harness-route',
    createdAt: fromDbUnixSeconds(row.createdAt),
  })
}

export function serializeAiAttribution(attribution: {
  provider: AiProviderRow | null
  harness: AiHarnessRow | null
  model: AiModelRow | null
  route: AiRouteRow | null
  harnessRoute: AiHarnessRouteRow | null
}): ResolvedAiAttribution {
  return resolvedAiAttributionSchema.parse({
    object: 'projects.ai-attribution',
    provider: attribution.provider
      ? serializeAiProvider(attribution.provider)
      : null,
    harness: attribution.harness
      ? serializeAiHarness(attribution.harness)
      : null,
    model: attribution.model ? serializeAiModel(attribution.model) : null,
    route: attribution.route ? serializeAiRoute(attribution.route) : null,
    harnessRoute: attribution.harnessRoute
      ? serializeAiHarnessRoute(attribution.harnessRoute)
      : null,
  })
}
