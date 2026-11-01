import { prisma } from '@/server/db/index'
import * as tenants from '@/server/modules/tenants/index'
import { docsPageHref } from '@/features/docs/docs-tree'
import {
  TracesToSection,
  type TraceLinkItem,
} from './traces-to-section.js'

export async function IssueTracesToData({
  orgId,
  issueId,
  projectId,
}: {
  orgId: string
  issueId: string
  projectId: string | null
}) {
  if (!projectId) return null
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) return null
  const tenantId = tenant.id

  const [entityLinks, planLinks, runs, criteriaCount, docLinks] =
    await Promise.all([
      prisma.softwareEntityLink.findMany({
        where: { tenantId, subjectType: 'issue', subjectId: issueId },
        include: { entity: { select: { id: true, key: true, name: true } } },
        take: 10,
      }),
      prisma.planAssociation.findMany({
        where: { tenantId, projectId, targetType: 'issue', targetId: issueId },
        include: { plan: { select: { id: true, title: true } } },
        take: 10,
      }),
      prisma.run.findMany({
        where: { tenantId, projectId, issueId, status: { not: 'canceled' } },
        select: {
          id: true,
          number: true,
          title: true,
          status: true,
          _count: { select: { verifications: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      }),
      prisma.issueAcceptanceCriterion.count({
        where: { tenantId, issueId },
      }),
      prisma.docsPageLink.findMany({
        where: { tenantId, projectId, targetType: 'issue', targetId: issueId },
        include: { page: { select: { id: true, key: true, title: true } } },
        take: 10,
      }),
    ])

  const items: TraceLinkItem[] = []

  for (const link of entityLinks) {
    items.push({
      id: link.entity.id,
      kind: 'context',
      label: link.entity.name,
      href: `/projects/${encodeURIComponent(projectId)}/context`,
    })
  }

  for (const link of planLinks) {
    items.push({
      id: link.plan.id,
      kind: 'plan',
      label: link.plan.title,
      href: `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(link.plan.id)}`,
    })
  }

  for (const run of runs) {
    items.push({
      id: run.id,
      kind: 'run',
      label: `Run #${run.number}`,
      meta: run.status,
      href: `/runs/${encodeURIComponent(run.id)}`,
    })
  }

  const totalChecks =
    criteriaCount +
    runs.reduce((sum, r) => sum + r._count.verifications, 0)
  if (totalChecks > 0) {
    items.push({
      id: `ver:${issueId}`,
      kind: 'verification',
      label: `${totalChecks} ${totalChecks === 1 ? 'item' : 'items'}`,
      href: `/projects/${encodeURIComponent(projectId)}/verification`,
    })
  }

  const docsBase = `/projects/${encodeURIComponent(projectId)}/docs`
  for (const link of docLinks) {
    items.push({
      id: link.page.id,
      kind: 'doc',
      label: link.page.title,
      href: docsPageHref(docsBase, link.page.key),
    })
  }

  return <TracesToSection items={items} title="Traces to" />
}
