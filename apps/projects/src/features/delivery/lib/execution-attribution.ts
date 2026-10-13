import type { Execution } from '@876/projects/contracts'
import { resolveAiIdentity } from '@876/ai-branding'
import {
  findDeliveryModel,
  findDeliveryHarness,
  findDeliveryRoute,
  resolveDeliveryModelIconKey,
} from '@876/projects/delivery-catalog'
import type { ExecutionAttributionDisplay } from '@/types/delivery-display'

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
        | 'gatewayProviderKey'
        | 'rawProfile'
        | 'reasoningEffort'
        | 'rawReasoningEffort'
        | 'modelName'
        | 'harnessName'
        | 'modelIconKey'
        | 'harnessIconKey'
      >
    >
): ExecutionAttributionDisplay {
  const model = execution.modelKey
    ? findDeliveryModel(execution.modelKey)
    : undefined
  const harness = execution.harnessKey
    ? findDeliveryHarness(execution.harnessKey)
    : undefined
  const route = execution.routeKey
    ? findDeliveryRoute(execution.routeKey)
    : undefined
  const rawModelIdentifier = execution.rawModelIdentifier?.trim()
  const catalogName = execution.modelName ?? model?.name
  const rawIsCatalogKey =
    rawModelIdentifier?.toLocaleLowerCase() ===
    execution.modelKey?.toLocaleLowerCase()
  const rawIsBroaderThanCatalog =
    rawModelIdentifier &&
    catalogName &&
    catalogName
      .toLocaleLowerCase()
      .startsWith(`${rawModelIdentifier.toLocaleLowerCase()} `)
  const modelName =
    rawModelIdentifier && !rawIsCatalogKey && !rawIsBroaderThanCatalog
      ? rawModelIdentifier
      : (catalogName ?? rawModelIdentifier ?? execution.modelKey)
  const identity = resolveAiIdentity({
    harness: execution.harnessKey,
    model: modelName,
    role: execution.role,
  })

  return {
    model: {
      key: execution.modelKey,
      name: identity.model.name,
      iconKey:
        execution.modelIconKey ??
        identity.model.iconKey ??
        (model ? resolveDeliveryModelIconKey(model) : undefined),
      providerKey: execution.modelProviderKey ?? model?.providerKey ?? null,
    },
    harness: {
      key: execution.harnessKey,
      name:
        (execution.harnessName && execution.harnessName !== execution.harnessKey
          ? execution.harnessName
          : null) ?? identity.harness.name,
      iconKey:
        execution.harnessIconKey ??
        identity.harness.iconKey ??
        harness?.iconKey,
    },
    route: {
      key: execution.routeKey,
      name: route?.name ?? execution.routeKey ?? execution.rawProfile ?? null,
      gatewayProviderKey:
        execution.gatewayProviderKey ?? route?.gatewayProviderKey ?? null,
    },
    role: execution.role,
    reasoningEffort:
      execution.rawReasoningEffort?.trim() || execution.reasoningEffort || null,
  }
}
