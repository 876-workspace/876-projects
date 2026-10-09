import type { AgentExecution } from '@876/projects/contracts'
import {
  findDeliveryModel,
  findDeliveryHarness,
  findDeliveryRoute,
  resolveDeliveryModelIconKey,
} from '@876/projects/delivery-catalog'
import type { ExecutionAttributionDisplay } from '@/types/delivery-display'

export function resolveExecutionAttribution(
  execution: Pick<
    AgentExecution,
    | 'modelKey'
    | 'rawModelIdentifier'
    | 'modelProviderKey'
    | 'harnessKey'
    | 'routeKey'
    | 'role'
  > &
    Partial<
      Pick<
        AgentExecution,
        | 'gatewayProviderKey'
        | 'rawProfile'
        | 'reasoningEffort'
        | 'rawReasoningEffort'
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
  const catalogName = model?.name
  const rawIsBroaderThanCatalog =
    rawModelIdentifier &&
    catalogName &&
    catalogName
      .toLocaleLowerCase()
      .startsWith(`${rawModelIdentifier.toLocaleLowerCase()} `)

  return {
    model: {
      key: execution.modelKey,
      name:
        rawModelIdentifier && !rawIsBroaderThanCatalog
          ? rawModelIdentifier
          : (catalogName ??
            rawModelIdentifier ??
            execution.modelKey ??
            'Unknown model'),
      iconKey: model ? resolveDeliveryModelIconKey(model) : undefined,
      providerKey: execution.modelProviderKey ?? model?.providerKey ?? null,
    },
    harness: {
      key: execution.harnessKey,
      name: harness?.name ?? execution.harnessKey ?? 'Unknown harness',
      iconKey: harness?.iconKey,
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
