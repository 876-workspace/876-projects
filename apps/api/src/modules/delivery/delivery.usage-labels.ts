/** Names for the groups of a usage summary, so that a caller looks nothing up. */
import { PRIVATE_ACCOUNT_GROUP, type UsageSummaryGroupBy } from '@876/projects'
import { cleanWorkName } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import type { UsageMoneyViewer } from './delivery.fleet-access.js'
import { canNameAccount } from './delivery.usage-filters.js'

/** The name of each key. A record that the viewer may not read has none. */
export async function usageLabels(
  tenantId: string,
  groupBy: UsageSummaryGroupBy,
  keys: string[],
  reader: { projectIds?: string[]; money: UsageMoneyViewer }
): Promise<Map<string, string>> {
  const { projectIds, money } = reader
  const where = { tenantId, id: { in: keys } }
  const project = projectIds ? { projectId: { in: projectIds } } : {}
  const named = (rows: { id: string; title: string | null }[]) =>
    new Map(rows.flatMap((row) => (row.title ? [[row.id, row.title]] : [])))
  switch (groupBy) {
    case 'brief':
      return named(
        await prisma.brief.findMany({
          where: {
            ...where,
            ...(projectIds
              ? { OR: [{ run: project }, { runId: null, phase: project }] }
              : {}),
          },
          select: { id: true, title: true },
        })
      )
    case 'phase':
      return named(
        await prisma.planPhase.findMany({
          where: { ...where, ...project },
          select: { id: true, title: true },
        })
      )
    case 'plan':
      return named(
        await prisma.plan.findMany({
          where: { ...where, ...project },
          select: { id: true, title: true },
        })
      )
    case 'run':
      return named(
        await prisma.run.findMany({
          where: { ...where, ...project },
          select: { id: true, title: true },
        })
      )
    case 'project':
      return named(
        (
          await prisma.project.findMany({
            where: {
              tenantId,
              id: { in: keys.filter((id) => projectIds?.includes(id) ?? true) },
            },
            select: { id: true, name: true },
          })
        ).map(({ id, name }) => ({ id, title: name }))
      )
    case 'execution':
      return named(
        (
          await prisma.execution.findMany({
            where: { ...where, run: project },
            select: {
              id: true,
              sessionTitle: true,
              brief: { select: { title: true } },
            },
          })
        ).map(({ id, sessionTitle, brief }) => ({
          id,
          title: cleanWorkName(sessionTitle) || (brief?.title ?? null),
        }))
      )
    case 'session': {
      // A session has no title of its own: its first execution carries it.
      const executions = await prisma.execution.findMany({
        where: { tenantId, harnessSessionId: { in: keys }, run: project },
        orderBy: { createdAt: 'desc' },
        select: {
          harnessSessionId: true,
          sessionTitle: true,
          run: { select: { title: true } },
        },
      })
      return new Map(
        executions.map((row) => [
          row.harnessSessionId!,
          cleanWorkName(row.sessionTitle) || row.run.title,
        ])
      )
    }
    case 'account': {
      const accounts = await prisma.account.findMany({
        where,
        select: {
          id: true,
          label: true,
          displayName: true,
          ownerUserId: true,
          visibility: true,
        },
      })
      return new Map([
        [PRIVATE_ACCOUNT_GROUP, 'Private account'],
        ...accounts
          .filter((account) => canNameAccount(money, account))
          .map(
            (row) => [row.id, row.displayName ?? row.label] as [string, string]
          ),
      ])
    }
    default:
      return new Map()
  }
}
