import {
  emit,
  confirmGuard,
  listOption,
  OperatorUsageError,
  pairs,
  runOperator,
  splitList,
  unwrap,
  type OperatorContext,
  type ParsedOptions,
} from './shared.js'

export const ROUTING_USAGE = [
  '       eight76 routing show [--json]                  Show the organization harness order, role routes and resolved models',
  '       eight76 routing set --yes [--harness-order <h,h…>] [--models-by-harness <harness=model>…] [--route <role>=<model>[:<effort>][@<harness>]…] [--json]   Replace the routing policy',
]

const SET_OPTIONS = {
  'harness-order': { type: 'string', multiple: true },
  'models-by-harness': { type: 'string', multiple: true },
  route: { type: 'string', multiple: true },
  yes: { type: 'boolean' },
} as const

export type ParsedRoleRoute = {
  model: string
  effort?: string
  harness?: string
}

export function parseRouteValue(spec: string): ParsedRoleRoute {
  let rest = spec.trim()
  let harness: string | undefined
  const atIndex = rest.lastIndexOf('@')
  if (atIndex >= 0) {
    harness = rest.slice(atIndex + 1).trim()
    if (!harness) {
      throw new OperatorUsageError('--route harness must not be empty')
    }
    rest = rest.slice(0, atIndex).trim()
  }
  let effort: string | undefined
  const colonIndex = rest.lastIndexOf(':')
  if (colonIndex >= 0) {
    effort = rest.slice(colonIndex + 1).trim()
    if (!effort) {
      throw new OperatorUsageError('--route effort must not be empty')
    }
    rest = rest.slice(0, colonIndex).trim()
  }
  if (!rest) {
    throw new OperatorUsageError(
      '--route must be <role>=<model>[:<effort>][@<harness>]'
    )
  }
  return {
    model: rest,
    ...(effort ? { effort } : {}),
    ...(harness ? { harness } : {}),
  }
}

export async function commandRouting(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
  if (sub === 'show') {
    return runOperator(context, rest, {}, async (api, parsed) => {
      const result = unwrap(
        context.out,
        await api.projects.agentConfiguration.routing(api.organizationId)
      )
      if (!result) return 1
      const policy = result.policy
      const routesByRole = policy.routesByRole ?? {}
      emit(context.out, parsed, result, [
        `harness order: ${policy.harnessOrder.join(', ') || '(none)'}`,
        ...(Object.keys(routesByRole).length > 0
          ? [`routes by role: ${JSON.stringify(routesByRole)}`]
          : []),
        ...Object.entries(result.resolvedModels).map(
          ([harness, model]) => `${harness}: ${model}`
        ),
      ])
      return 0
    })
  }
  if (sub === 'set') {
    return runOperator(
      context,
      rest,
      SET_OPTIONS,
      async (api, parsed) => {
        const policy = routingPolicyFrom(parsed)
        const saved = unwrap(
          context.out,
          await api.projects.agentConfiguration.updateRouting(
            api.organizationId,
            policy
          )
        )
        if (!saved) return 1
        emit(context.out, parsed, saved, [
          `Saved routing policy: ${policy.harnessOrder.join(', ') || '(no harness order)'}`,
        ])
        return 0
      },
      (parsed) =>
        confirmGuard(parsed, context.out, 'routing set', describe(parsed))
    )
  }
  context.out.log(ROUTING_USAGE.join('\n'))
  return 2
}

function routingPolicyFrom(parsed: ParsedOptions) {
  const routesByRole: Record<string, ParsedRoleRoute[]> = {}
  for (const [role, spec] of pairs('route', listOption(parsed, 'route'))) {
    const route = parseRouteValue(spec)
    ;(routesByRole[role] ??= []).push(route)
  }
  return {
    harnessOrder: splitList(listOption(parsed, 'harness-order')),
    modelsByHarness: Object.fromEntries(
      pairs('models-by-harness', listOption(parsed, 'models-by-harness'))
    ),
    ...(Object.keys(routesByRole).length > 0 ? { routesByRole } : {}),
  }
}

function describe(parsed: ParsedOptions): string[] {
  const policy = routingPolicyFrom(parsed)
  return [
    `harness order: ${policy.harnessOrder.join(', ') || '(empty)'}`,
    `models by harness: ${JSON.stringify(policy.modelsByHarness)}`,
    ...(policy.routesByRole
      ? [`routes by role: ${JSON.stringify(policy.routesByRole)}`]
      : []),
    'This replaces the whole policy.',
  ]
}
