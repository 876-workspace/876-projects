import type { Execution, IssueEvent } from '@876/projects/contracts'
import {
  resolveAiIdentity,
  resolveModelLogoKey,
} from '@876/projects/shared/ai-branding/identity'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'

export type ActivityAgentIdentity = {
  label: string
  iconKey: string | null
  iconName: string
  /** The agent that started this one, when there is one. */
  launchedBy?: string
}

export function executionToActivityAgent(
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
        | 'reasoningEffort'
        | 'rawReasoningEffort'
        | 'modelName'
        | 'harnessName'
        | 'modelIconKey'
        | 'harnessIconKey'
        | 'runtimeConfiguration'
      >
    >
): ActivityAgentIdentity {
  const attribution = resolveExecutionAttribution(execution)
  const modelLogoKey =
    resolveModelLogoKey({
      model: attribution.model.key || attribution.model.name,
      iconKey: attribution.model.iconKey?.trim().startsWith('models/')
        ? attribution.model.iconKey
        : null,
    }) ??
    resolveModelLogoKey({
      model: attribution.model.name,
      iconKey: attribution.model.iconKey,
    })
  return {
    label: `${attribution.model.name} · ${attribution.harness.name}`,
    iconKey: attribution.harness.iconKey ?? modelLogoKey,
    iconName: attribution.harness.name || attribution.model.name || 'Agent',
  }
}

export function issueEventExecutionId(
  event: Pick<IssueEvent, 'actorType' | 'actorId' | 'metadata'>
): string | null {
  if (event.actorType !== 'agent') return null
  if (typeof event.metadata?.executionId === 'string') {
    return event.metadata.executionId
  }
  return event.actorId ?? null
}

function metadataString(
  metadata: Record<string, unknown> | null | undefined,
  keys: readonly string[]
): string | null {
  if (!metadata) return null
  for (const key of keys) {
    const value = metadata[key]
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim()
    }
  }
  return null
}

/**
 * Resolves a brand icon and display name for an agent actor in activity
 * history. Uses loaded execution attribution first, then event metadata, then
 * falls back to matching known harnesses/models from a label string.
 */
export function resolveActivityAgentIcon({
  actor,
  label,
  metadata,
}: {
  actor?: ActivityAgentIdentity | null
  label?: string | null
  metadata?: Record<string, unknown> | null
}): { iconKey: string | null; iconName: string } {
  if (actor) {
    if (actor.iconKey) {
      return { iconKey: actor.iconKey, iconName: actor.iconName }
    }
    const fromActor = resolveActivityAgentIcon({
      label: actor.label,
      metadata,
    })
    return {
      iconKey: fromActor.iconKey,
      iconName: actor.iconName || fromActor.iconName,
    }
  }

  const explicitHarnessIcon = metadataString(metadata, ['harnessIconKey'])
  const explicitModelIcon = metadataString(metadata, ['modelIconKey'])
  const explicitGenericIcon = metadataString(metadata, ['iconKey'])
  const harnessInput = metadataString(metadata, [
    'harnessKey',
    'harnessName',
    'harness',
  ])
  const modelInput = metadataString(metadata, [
    'modelKey',
    'modelName',
    'model',
    'agentName',
  ])
  if (explicitHarnessIcon) {
    return {
      iconKey: explicitHarnessIcon,
      iconName: harnessInput ?? modelInput ?? label ?? 'Agent',
    }
  }
  if (
    explicitGenericIcon &&
    !explicitGenericIcon.startsWith('providers/') &&
    !explicitGenericIcon.startsWith('organizations/')
  ) {
    return {
      iconKey: explicitGenericIcon,
      iconName: harnessInput ?? modelInput ?? label ?? 'Agent',
    }
  }
  const resolvedExplicitModelLogo = explicitModelIcon
    ? resolveModelLogoKey({ model: modelInput, iconKey: explicitModelIcon })
    : null
  if (resolvedExplicitModelLogo) {
    return {
      iconKey: resolvedExplicitModelLogo,
      iconName: modelInput ?? harnessInput ?? label ?? 'Agent',
    }
  }

  if (harnessInput || modelInput) {
    const resolved = resolveAiIdentity({
      harness: harnessInput,
      model: modelInput,
    })
    const iconKey =
      resolved.harness.iconKey ??
      resolveModelLogoKey({ model: modelInput ?? resolved.model.name })
    if (iconKey) {
      return {
        iconKey,
        iconName: resolved.harness.iconKey
          ? resolved.harness.name
          : resolved.model.name,
      }
    }
  }

  if (label) {
    const parts = label
      .split(/[·,]/)
      .map((part) => part.trim())
      .filter((part) => part.length > 0 && part.toLowerCase() !== 'agent')

    for (const part of parts) {
      const asHarness = resolveAiIdentity({ harness: part })
      if (asHarness.harness.iconKey) {
        return {
          iconKey: asHarness.harness.iconKey,
          iconName: asHarness.harness.name,
        }
      }
    }
    for (const part of parts) {
      const logoKey = resolveModelLogoKey({ model: part })
      if (logoKey) {
        const asModel = resolveAiIdentity({ model: part })
        return {
          iconKey: logoKey,
          iconName: asModel.model.name,
        }
      }
    }
  }

  return {
    iconKey: null,
    iconName: harnessInput ?? modelInput ?? label ?? 'Agent',
  }
}

export function activityAgentLabels(
  actors?: Readonly<Record<string, ActivityAgentIdentity>>
): Record<string, string> {
  if (!actors) return {}
  return Object.fromEntries(
    Object.entries(actors).map(([id, actor]) => [id, actor.label])
  )
}
