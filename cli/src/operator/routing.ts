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
  '       eight76 routing show [--json]                  Show the organization harness order and resolved models',
  '       eight76 routing set --yes [--harness-order <h,h…>] [--models-by-harness <harness=model>…] [--profiles-by-role <role=p,p…>…] [--json]   Replace the routing policy',
]

const SET_OPTIONS = {
  'harness-order': { type: 'string', multiple: true },
  'models-by-harness': { type: 'string', multiple: true },
  'profiles-by-role': { type: 'string', multiple: true },
  yes: { type: 'boolean' },
} as const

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
      emit(context.out, parsed, result, [
        `harness order: ${policy.harnessOrder.join(', ') || '(none)'}`,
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
  const profilesByRole: Record<string, string[]> = {}
  for (const [role, list] of pairs(
    'profiles-by-role',
    listOption(parsed, 'profiles-by-role')
  )) {
    profilesByRole[role] = splitList([list])
  }
  if (Object.values(profilesByRole).some((names) => names.length === 0)) {
    throw new OperatorUsageError('--profiles-by-role needs profile names')
  }
  return {
    harnessOrder: splitList(listOption(parsed, 'harness-order')),
    modelsByHarness: Object.fromEntries(
      pairs('models-by-harness', listOption(parsed, 'models-by-harness'))
    ),
    ...(Object.keys(profilesByRole).length > 0 ? { profilesByRole } : {}),
  }
}

function describe(parsed: ParsedOptions): string[] {
  const policy = routingPolicyFrom(parsed)
  return [
    `harness order: ${policy.harnessOrder.join(', ') || '(empty)'}`,
    `models by harness: ${JSON.stringify(policy.modelsByHarness)}`,
    ...(policy.profilesByRole
      ? [`profiles by role: ${JSON.stringify(policy.profilesByRole)}`]
      : []),
    'This replaces the whole policy.',
  ]
}
