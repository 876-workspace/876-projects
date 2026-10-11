import {
  buildExecutionConfiguration,
  resolveExecutionReasoningCanonical,
} from '@876/projects/ai-execution-runtime'
import type { ExecutionConfiguration } from '@876/projects/ai-runtime'
import { reasoningEffortSchema } from '@876/projects/contracts'
import { getLogger } from '../../platform/logger.js'
import {
  resolveCatalogModel,
  resolveHarnessOrg,
} from './ai-catalog.resolver.js'

const log = getLogger('ai-catalog-attribution')

export type ExecutionRuntimeInput = {
  harnessKey?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  rawProfile?: string | null
  modelKey?: string | null
  rawModelIdentifier?: string | null
  reasoningEffort?: string | null
  rawReasoningEffort?: string | null
  modelProviderKey?: string | null
  gatewayProviderKey?: string | null
  runtime?: {
    harnessKey?: string | null
    harnessVersion?: string | null
    controllerHarnessKey?: string | null
    modelKey?: string | null
    rawModelIdentifier?: string | null
    routeKey?: string | null
    rawProfile?: string | null
    reasoningEffort?: string | null
    rawReasoningEffort?: string | null
    options?: { key: string; rawKey?: string | null; value: string }[] | null
  } | null
}

export type ExecutionRuntimeAttribution = {
  harnessKey: string | null
  harnessVersion: string | null
  controllerHarnessKey: string | null
  routeKey: string | null
  rawProfile: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  reasoningEffort: string | null
  rawReasoningEffort: string | null
  reasoningCanonical: string | null
  canonicalModelKey: string | null
  modelFamily: string | null
  modelDeveloperOrgKey: string | null
  harnessOrgKey: string | null
  runtimeConfiguration: ExecutionConfiguration
}

function firstPresent(...values: (string | null | undefined)[]): string | null {
  for (const value of values)
    if (value !== null && value !== undefined) return value
  return null
}

// Merges top-level attribution fields with the generic runtime selection
// (top-level wins when present), resolves the canonical catalogue identity,
// and builds the immutable execution snapshot. Never throws: catalogue
// gaps must not block execution tracking.
export async function attributeExecutionRuntime(
  tenantId: string,
  input: ExecutionRuntimeInput
): Promise<ExecutionRuntimeAttribution> {
  const runtime = input.runtime ?? null
  const harnessKey = firstPresent(input.harnessKey, runtime?.harnessKey)
  const harnessVersion = firstPresent(
    input.harnessVersion,
    runtime?.harnessVersion
  )
  const controllerHarnessKey = firstPresent(
    input.controllerHarnessKey,
    runtime?.controllerHarnessKey
  )
  const routeKey = firstPresent(input.routeKey, runtime?.routeKey)
  const rawProfile = firstPresent(input.rawProfile, runtime?.rawProfile)
  const modelKey = firstPresent(input.modelKey, runtime?.modelKey)
  const rawModelIdentifier = firstPresent(
    input.rawModelIdentifier,
    runtime?.rawModelIdentifier
  )

  let reasoningEffort = firstPresent(input.reasoningEffort, null)
  let rawReasoningEffort = firstPresent(
    input.rawReasoningEffort,
    runtime?.rawReasoningEffort
  )
  if (reasoningEffort === null && runtime?.reasoningEffort) {
    const parsed = reasoningEffortSchema.safeParse(
      runtime.reasoningEffort.trim().toLowerCase()
    )
    if (parsed.success) reasoningEffort = parsed.data
    else if (rawReasoningEffort === null)
      rawReasoningEffort = runtime.reasoningEffort
  }

  let canonicalModelKey: string | null = null
  let modelFamily: string | null = null
  let modelDeveloperOrgKey: string | null = null
  let harnessOrgKey: string | null = null
  try {
    const resolved = await resolveCatalogModel({
      tenantId,
      modelKey,
      rawModelIdentifier,
      harnessKey,
      routeKey,
      reportedProviderKey:
        input.modelProviderKey ?? input.gatewayProviderKey ?? null,
    })
    canonicalModelKey = resolved.canonicalModelKey
    modelFamily = resolved.modelFamily
    modelDeveloperOrgKey = resolved.modelDeveloperOrgKey
    harnessOrgKey = await resolveHarnessOrg(harnessKey)
  } catch (error) {
    log.warn({ err: error }, 'ai_catalog_attribution_failed')
  }

  const reasoningCanonical = resolveExecutionReasoningCanonical({
    reasoningEffort,
    rawReasoningEffort,
  })

  let runtimeConfiguration: ExecutionConfiguration
  try {
    runtimeConfiguration = buildExecutionConfiguration({
      harnessKey,
      harnessVersion,
      controllerHarnessKey,
      routeKey,
      rawProfile,
      modelKey: canonicalModelKey ?? modelKey,
      rawModelIdentifier,
      reasoningEffort,
      rawReasoningEffort,
      options: runtime?.options ?? null,
    })
  } catch (error) {
    log.warn({ err: error }, 'ai_catalog_snapshot_failed')
    runtimeConfiguration = buildExecutionConfiguration({})
  }

  return {
    harnessKey,
    harnessVersion,
    controllerHarnessKey,
    routeKey,
    rawProfile,
    modelKey,
    rawModelIdentifier,
    reasoningEffort,
    rawReasoningEffort,
    reasoningCanonical,
    canonicalModelKey,
    modelFamily,
    modelDeveloperOrgKey,
    harnessOrgKey,
    runtimeConfiguration,
  }
}
