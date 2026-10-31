import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import { buildDelegatedHarnessCommand } from './harnesses/command.js'
import type { HarnessId } from './harness.js'

export type RoutingSnapshot = {
  policy: { harnessOrder: string[]; modelsByHarness: Record<string, string> }
  resolvedModels: Record<string, string>
}
export class AutoRoutingError extends Error {
  constructor(
    readonly code:
      'HARNESS_NOT_INSTALLED' | 'MODEL_UNSUPPORTED' | 'ACCESS_MODE_UNSUPPORTED',
    message: string
  ) {
    super(message)
  }
}

/** Resolve only against installed harnesses and server-verified catalog bindings. */
export function resolveAutoRoute(input: {
  harness: string
  model?: string
  effort?: string
  access: 'standard' | 'trusted'
  installed: string[]
  routing: RoutingSnapshot
}): { harness: HarnessId; model?: string } {
  const known = Object.keys(HARNESS_LAUNCH_PROFILES)
  const preferred = input.routing.policy.harnessOrder.length
    ? input.routing.policy.harnessOrder
    : known
  const candidates = (
    input.harness === 'auto' ? preferred : [input.harness]
  ).filter((id) => input.installed.includes(id))
  if (!candidates.length)
    throw new AutoRoutingError(
      'HARNESS_NOT_INSTALLED',
      'No configured harness is installed on this host.'
    )
  let accessUnsupported = false
  let modelUnsupported = false
  for (const candidate of candidates) {
    if (!known.includes(candidate) || !input.installed.includes(candidate))
      continue
    const model =
      input.model === 'auto'
        ? input.routing.resolvedModels[candidate]
        : input.model
    if (input.model === 'auto' && !model) {
      modelUnsupported = true
      continue
    }
    try {
      buildDelegatedHarnessCommand(
        {
          taskId: 'task',
          briefId: 'brief',
          harness: candidate as HarnessId,
          model,
          effort: input.effort,
          access: input.access,
        },
        'work'
      )
      return { harness: candidate as HarnessId, ...(model ? { model } : {}) }
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ACCESS_MODE_UNSUPPORTED'
      )
        accessUnsupported = true
      else modelUnsupported = true
    }
  }
  if (accessUnsupported && !modelUnsupported)
    throw new AutoRoutingError(
      'ACCESS_MODE_UNSUPPORTED',
      'No installed policy harness supports the requested access mode.'
    )
  throw new AutoRoutingError(
    'MODEL_UNSUPPORTED',
    'No installed policy harness has a compatible catalog model or requested options. Configure a model with agent_routing_config.'
  )
}
