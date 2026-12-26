/** What each agent inside one session used. Only the records know the agent. */
import type { ExecutionAgentUsage } from '@876/projects'
import { prisma } from '../../db/index.js'
import { canSeeMoney, type UsageMoneyViewer } from './delivery.fleet-access.js'
import type { AggregatedUsage, UsageGroup } from './delivery.usage-aggregate.js'
import { groupFigures } from './delivery.usage-aggregate.js'
import type { UsageState } from './delivery.usage-completeness.js'
import {
  dailyRowsOf,
  partOf,
  utcDay,
  type ValuedRecord,
} from './delivery.usage-daily.js'
import { sumParts } from './delivery.usage-figures.js'

/** The group of the main thread; every other key is the tool's own agent id. */
export const MAIN_AGENT = 'main'

/** Of one execution's records, the usage of each agent and of all of them. */
export async function usageByAgent(
  tenantId: string,
  input: {
    priced: readonly ValuedRecord[]
    state: UsageState
    viewer: UsageMoneyViewer
    since?: string
    until?: string
    accountId?: string
    limit?: number
  }
): Promise<AggregatedUsage> {
  const { state, viewer, since, until, accountId, limit } = input
  const priced = input.priced.filter(({ record }) => {
    const day = utcDay(record.observedAt)
    return (
      (!since || day >= since) &&
      (!until || day <= until) &&
      (!accountId || record.accountId === accountId)
    )
  })
  const owners = new Map(
    (
      await prisma.account.findMany({
        where: {
          tenantId,
          id: { in: priced.flatMap(({ record }) => record.accountId ?? []) },
        },
        select: { id: true, ownerUserId: true },
      })
    ).map((account) => [account.id, account])
  )
  const hidden = ({ record }: ValuedRecord) => {
    if (viewer.all) return false
    // A charge without an account has no owner to show it to.
    if (record.accountId === null)
      return record.funding !== 'unknown' && record.funding !== 'local'
    const account = owners.get(record.accountId)
    return !account || !canSeeMoney(viewer, account)
  }
  const groupOf = (records: readonly ValuedRecord[]): UsageGroup => ({
    usage: sumParts(dailyRowsOf(records).map(partOf)),
    states: [{ ...state, executions: 1 }],
    restricted: records.some(hidden),
  })

  const byAgent = new Map<string, ValuedRecord[]>()
  for (const item of priced) {
    const key = item.record.nativeAgentId ?? MAIN_AGENT
    const group = byAgent.get(key)
    if (group) group.push(item)
    else byAgent.set(key, [item])
  }
  const valueOf = (group: UsageGroup) => group.usage.money.apiValue
  const groups = [...byAgent]
    .map(([key, records]) => [key, groupOf(records)] as const)
    .sort(([keyA, a], [keyB, b]) => {
      if (keyA === MAIN_AGENT || keyB === MAIN_AGENT)
        return keyA === MAIN_AGENT ? -1 : 1
      const [valueA, valueB] = [valueOf(a), valueOf(b)]
      if (valueA === null || valueB === null)
        return valueA === valueB ? 0 : valueA === null ? 1 : -1
      return valueB.cmp(valueA)
    })
  const left = groups.slice(limit ?? groups.length)
  return {
    total: groupOf(priced),
    groups: new Map(groups.slice(0, limit)),
    rest:
      left.length > 0
        ? {
            groups: left.length,
            group: groupOf(left.flatMap(([key]) => byAgent.get(key) ?? [])),
          }
        : null,
  }
}

export const agentFigures = ({
  groups,
}: AggregatedUsage): ExecutionAgentUsage[] =>
  [...groups].map(([key, group]) => {
    const figures = groupFigures(group)
    return {
      agentId: key === MAIN_AGENT ? null : key,
      requests: figures.requests,
      figures,
    }
  })
