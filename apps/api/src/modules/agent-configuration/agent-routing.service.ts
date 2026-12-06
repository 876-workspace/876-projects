import {
  HARNESS_LAUNCH_PROFILES,
  SEED_HARNESSES,
} from '@876/projects/ai-catalog/seed'
import {
  agentRoutingPolicySchema,
  type AgentRoutingPolicyInput,
} from '@876/projects/agent-configuration'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

/** Organization-owned runtime preferences; Core still owns access and entitlements. */
export async function readRouting(organizationId: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { organizationId },
    select: { agentRoutingPolicy: true },
  })
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const parsed = agentRoutingPolicySchema.safeParse(tenant.agentRoutingPolicy)
  if (!parsed.success)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Stored agent routing policy is invalid.',
      }),
    }
  const policy = parsed.data
  const harnessKeys = new Map(
    SEED_HARNESSES.flatMap((harness) =>
      harness.launchProfile
        ? [[harness.launchProfile.id, harness.key] as const]
        : []
    )
  )
  const requested = Object.entries(policy.modelsByHarness).flatMap(
    ([harness, model]) => {
      const harnessKey = harnessKeys.get(
        harness as keyof typeof HARNESS_LAUNCH_PROFILES
      )
      return harnessKey
        ? [
            {
              harnessKey,
              OR: [{ modelKey: model }, { rawModelIdentifier: model }],
            },
          ]
        : []
    }
  )
  const bindings = requested.length
    ? await prisma.aiHarnessModel.findMany({
        where: {
          status: 'active',
          model: {
            lifecycle: {
              notIn: ['deprecated', 'retired', 'restricted', 'unresolved'],
            },
          },
          harness: { status: { notIn: ['deprecated', 'retired'] } },
          OR: requested,
        },
        orderBy: [{ routeKey: 'asc' }, { id: 'asc' }],
        select: { harnessKey: true, modelKey: true, rawModelIdentifier: true },
      })
    : []
  const resolvedModels: Record<string, string> = {}
  for (const [harness, model] of Object.entries(policy.modelsByHarness)) {
    const harnessKey = harnessKeys.get(
      harness as keyof typeof HARNESS_LAUNCH_PROFILES
    )
    const binding = bindings.find(
      (entry) =>
        entry.harnessKey === harnessKey &&
        (entry.modelKey === model || entry.rawModelIdentifier === model)
    )
    if (binding && binding.rawModelIdentifier.length <= 200)
      resolvedModels[harness] = binding.rawModelIdentifier
  }
  return { data: { policy, resolvedModels }, error: null } as const
}

export async function updateRouting(
  organizationId: string,
  input: AgentRoutingPolicyInput
) {
  const parsed = agentRoutingPolicySchema.safeParse(input)
  if (!parsed.success)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Routing policy is invalid.',
      }),
    }
  const policy = parsed.data
  const known = new Set(Object.keys(HARNESS_LAUNCH_PROFILES))
  if (
    [
      ...policy.harnessOrder,
      ...Object.keys(policy.modelsByHarness),
      ...Object.values(policy.routesByRole).flatMap((routes) =>
        routes.flatMap((route) => (route.harness ? [route.harness] : []))
      ),
    ].some((id) => !known.has(id)) ||
    new Set(policy.harnessOrder).size !== policy.harnessOrder.length
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Routing policy contains an unknown or duplicate harness.',
      }),
    }
  const updated = await prisma.tenant.updateMany({
    where: { organizationId },
    data: {
      agentRoutingPolicy: policy,
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    },
  })
  return updated.count
    ? ({ data: policy, error: null } as const)
    : { data: null, error: getError('projects/tenant-not-found') }
}
