import type {
  AiHarness,
  AiModel,
  AiRoute,
  Execution,
} from '@876/projects/contracts'
import {
  cleanRawModelIdentifier,
  resolveAiIdentity,
  resolveBrandIcon,
} from '@876/projects/shared/ai-branding/index'
import type { ExecutionAttributionDisplay } from '@/types/delivery-display'

export type ExecutionAttributionCatalog = {
  models?: readonly Pick<AiModel, 'key' | 'name' | 'providerKey' | 'iconKey'>[]
  harnesses?: readonly Pick<AiHarness, 'key' | 'name' | 'iconKey'>[]
  routes?: readonly Pick<AiRoute, 'key' | 'name' | 'gatewayProviderKey'>[]
}

export function resolveExecutionAttribution(
  execution: Pick<
    Execution,
    | 'modelKey'
    | 'rawModelIdentifier'
    | 'modelProviderKey'
    | 'harnessKey'
    | 'routeKey'
    | 'role'
  > &
    Partial<
      Pick<
        Execution,
        | 'canonicalModelKey'
        | 'gatewayProviderKey'
        | 'reasoningEffort'
        | 'rawReasoningEffort'
        | 'modelName'
        | 'harnessName'
        | 'modelIconKey'
        | 'harnessIconKey'
        | 'runtimeConfiguration'
      >
    >,
  catalog?: ExecutionAttributionCatalog
): ExecutionAttributionDisplay {
  execution = {
    ...execution,
    harnessKey:
      execution.runtimeConfiguration?.harness.harnessKey ??
      execution.harnessKey,
    rawModelIdentifier:
      execution.runtimeConfiguration?.model.rawIdentifier ??
      execution.rawModelIdentifier,
    modelKey:
      execution.runtimeConfiguration?.model.modelKey ?? execution.modelKey,
  }
  const model =
    execution.modelKey && catalog?.models
      ? catalog.models.find((entry) => entry.key === execution.modelKey)
      : undefined
  const harness =
    execution.harnessKey && catalog?.harnesses
      ? catalog.harnesses.find((entry) => entry.key === execution.harnessKey)
      : undefined
  const route =
    execution.routeKey && catalog?.routes
      ? catalog.routes.find((entry) => entry.key === execution.routeKey)
      : undefined
  const rawModelIdentifier = execution.rawModelIdentifier?.trim()
  const catalogName = execution.modelName ?? model?.name
  const rawIsCatalogKey =
    rawModelIdentifier?.toLocaleLowerCase() ===
    execution.modelKey?.toLocaleLowerCase()
  const cleanedRaw = rawModelIdentifier
    ? cleanRawModelIdentifier(rawModelIdentifier)
    : undefined
  // The API's catalog match names a prefixed id that is not itself a key.
  const canonicalKey = execution.canonicalModelKey
  const modelName =
    canonicalKey && execution.modelName
      ? execution.modelName
      : rawModelIdentifier && !rawIsCatalogKey
        ? cleanedRaw
        : (catalogName ?? cleanedRaw ?? execution.modelKey)
  const identity = resolveAiIdentity({
    harness: execution.harnessKey,
    model: modelName,
    role: execution.role,
  })
  const catalogModelIcon =
    model?.iconKey && resolveBrandIcon(model.iconKey)
      ? model.iconKey
      : model?.providerKey && resolveBrandIcon(`providers/${model.providerKey}`)
        ? `providers/${model.providerKey}`
        : undefined

  return {
    model: {
      key: canonicalKey ?? execution.modelKey,
      name: identity.model.name,
      iconKey:
        execution.modelIconKey ??
        identity.model.iconKey ??
        catalogModelIcon ??
        undefined,
      providerKey:
        execution.modelProviderKey ??
        model?.providerKey ??
        identity.model.providerKey ??
        null,
    },
    harness: {
      key: execution.harnessKey,
      name:
        (execution.harnessName && execution.harnessName !== execution.harnessKey
          ? execution.harnessName
          : null) ??
        harness?.name ??
        identity.harness.name,
      iconKey:
        execution.harnessIconKey ??
        identity.harness.iconKey ??
        harness?.iconKey ??
        undefined,
    },
    route: {
      key: execution.routeKey,
      name: route?.name ?? execution.routeKey ?? null,
      gatewayProviderKey:
        execution.gatewayProviderKey ?? route?.gatewayProviderKey ?? null,
    },
    role: execution.role,
    reasoningEffort:
      execution.rawReasoningEffort?.trim() || execution.reasoningEffort || null,
  }
}
