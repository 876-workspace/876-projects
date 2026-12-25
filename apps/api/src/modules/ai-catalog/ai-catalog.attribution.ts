import {
  buildExecutionConfiguration,
  resolveExecutionReasoningCanonical,
  effectiveRuntimeSelection,
  type RuntimeSelectionInput,
} from '@876/projects/ai-execution-runtime'
import {
  cleanRawModelIdentifier,
  findCatalogModel,
  resolveAiIdentity,
} from '@876/projects/shared/ai-branding/index'
import type { ExecutionConfiguration } from '@876/projects/ai-runtime'
import type {
  AiHarness,
  AiModel,
  ExecutionAttributionResolution,
} from '@876/projects/contracts'
import { getLogger } from '../../platform/logger.js'
import * as repository from './ai-catalog.repository.js'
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
  modelKey?: string | null
  rawModelIdentifier?: string | null
  reasoningEffort?: string | null
  rawReasoningEffort?: string | null
  modelProviderKey?: string | null
  gatewayProviderKey?: string | null
  options?: RuntimeSelectionInput['options']
  runtime?: RuntimeSelectionInput | null
}

export type ExecutionRuntimeAttribution = {
  modelProviderKey: string | null
  gatewayProviderKey: string | null
  harnessKey: string | null
  harnessVersion: string | null
  controllerHarnessKey: string | null
  routeKey: string | null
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

// Merges top-level attribution fields with the generic runtime selection
// (canonical runtime fields win), resolves the canonical catalogue identity,
// and builds the effective runtime snapshot. Never throws: catalogue
// gaps must not block execution tracking.
export async function attributeExecutionRuntime(
  tenantId: string,
  input: ExecutionRuntimeInput
): Promise<ExecutionRuntimeAttribution> {
  const {
    harnessKey,
    harnessVersion,
    controllerHarnessKey,
    routeKey,
    modelKey,
    rawModelIdentifier,
    reasoningEffort,
    rawReasoningEffort,
    options,
  } = effectiveRuntimeSelection(input)

  let canonicalModelKey: string | null = null
  let modelFamily: string | null = null
  let modelDeveloperOrgKey: string | null = null
  let harnessOrgKey: string | null = null
  let impliedEffort: string | null = null
  let modelProviderKey = input.modelProviderKey ?? null
  let gatewayProviderKey: string | null = null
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
    modelProviderKey = resolved.nativeModelProviderKey ?? modelProviderKey
    impliedEffort = resolved.impliedEffort ?? null
    harnessOrgKey = await resolveHarnessOrg(harnessKey)
    if (routeKey) {
      const route = await repository.findRoute(routeKey)
      if (route) gatewayProviderKey = route.gatewayProviderKey
    }
  } catch (error) {
    log.warn({ err: error }, 'ai_catalog_attribution_failed')
  }

  const hasReportedEffort =
    Boolean(reasoningEffort?.trim()) || Boolean(rawReasoningEffort?.trim())
  const effectiveReasoningEffort =
    !hasReportedEffort && impliedEffort ? impliedEffort : reasoningEffort

  const reasoningCanonical = resolveExecutionReasoningCanonical({
    reasoningEffort: effectiveReasoningEffort,
    rawReasoningEffort,
  })

  const hasReasoningOption = options.some(
    (option) => option.key === 'reasoning.effort'
  )
  const effectiveOptions =
    !hasReportedEffort && impliedEffort && !hasReasoningOption
      ? [
          ...options,
          {
            key: 'reasoning.effort',
            value: impliedEffort,
            requestedValue: impliedEffort,
            effectiveValue: impliedEffort,
            source: 'model-identifier' as const,
            reportedBy: 'projects' as const,
          },
        ]
      : options

  const runtimeConfiguration = buildExecutionConfiguration({
    harnessKey,
    harnessVersion,
    controllerHarnessKey,
    routeKey,
    modelKey,
    rawModelIdentifier,
    reasoningEffort: effectiveReasoningEffort,
    rawReasoningEffort,
    options: effectiveOptions,
  })

  return {
    modelProviderKey,
    gatewayProviderKey,
    harnessKey,
    harnessVersion,
    controllerHarnessKey,
    routeKey,
    modelKey,
    rawModelIdentifier,
    reasoningEffort: effectiveReasoningEffort,
    rawReasoningEffort,
    reasoningCanonical,
    canonicalModelKey,
    modelFamily,
    modelDeveloperOrgKey,
    harnessOrgKey,
    runtimeConfiguration,
  }
}

export type ExecutionDisplayInput = {
  modelKey: string | null
  rawModelIdentifier: string | null
  harnessKey: string | null
  runtimeConfiguration?: ExecutionConfiguration | null
}

export type ExecutionDisplayAttribution = {
  modelName: string | null
  harnessName: string | null
  modelIconKey: string | null
  harnessIconKey: string | null
  attributionResolution: ExecutionAttributionResolution
  /** Key of the model the other fields come from, or null when unknown. */
  catalogModelKey: string | null
}

// Read-path display attribution over the database catalogue. Shared by Live
// View scopes and execution reads so every surface resolves names and brand
// keys from the same source. Unknown identities return nulls (the UI falls
// back to raw identifiers and initials); catalogue gaps never throw.
export function resolveExecutionDisplayAttribution(
  execution: ExecutionDisplayInput,
  models: readonly AiModel[],
  harnesses: readonly AiHarness[]
): ExecutionDisplayAttribution {
  const config = execution.runtimeConfiguration ?? null
  const key = config?.model.modelKey ?? execution.modelKey
  const raw = config?.model.rawIdentifier ?? execution.rawModelIdentifier
  const model =
    models.find((candidate) => candidate.key === key) ??
    models.find((candidate) =>
      candidate.aliases.some((alias) => alias === raw || alias === key)
    )
  const harnessKey = config?.harness.harnessKey ?? execution.harnessKey
  const preciseRaw = raw?.trim()
  const rawMatchesCatalogue =
    !preciseRaw ||
    preciseRaw === model?.key ||
    model?.aliases.some((alias) => alias === preciseRaw)
  const reported = preciseRaw || key
  const displayModel =
    (rawMatchesCatalogue ? model : undefined) ??
    (reported ? findCatalogModel(reported, models) : null) ??
    undefined
  const harness = harnesses.find((candidate) => candidate.key === harnessKey)
  const identity = resolveAiIdentity({
    harness: harnessKey,
    model:
      displayModel?.name ??
      (raw ? cleanRawModelIdentifier(raw) : undefined) ??
      key,
  })
  if (identity.unresolved)
    log.debug({ harnessKey, modelKey: key }, 'ai_identity_unresolved')
  return {
    modelName:
      raw || key
        ? identity.model.iconKey
          ? identity.model.name
          : (displayModel?.name?.replaceAll('-', ' ') ?? identity.model.name)
        : null,
    harnessName: harnessKey ? (harness?.name ?? identity.harness.name) : null,
    modelIconKey: displayModel?.iconKey ?? null,
    harnessIconKey: harness?.iconKey ?? identity.harness.iconKey,
    attributionResolution: displayModel
      ? config?.model.modelKey === displayModel.key
        ? 'snapshot'
        : 'catalogue'
      : raw || key
        ? 'raw'
        : 'unknown',
    catalogModelKey: displayModel?.key ?? null,
  }
}
