import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as docs from '../docs/index.js'
import * as plans from '../plans/index.js'

const TRACE_LINK_LIMIT = 10
const TRACE_RUN_LIMIT = 5

/**
 * Everything an Issue traces to: context entities, Plans, Runs, verification
 * counts and Docs pages. Read-only, tenant and Project scoped.
 */
export async function getIssueTraces(
  tenantId: string,
  projectId: string,
  issueId: string
) {
  const target = { targetType: 'issue', targetId: issueId }
  const [entityLinks, planLinks, runs, criteriaCount, docLinks] =
    await Promise.all([
      prisma.softwareEntityLink.findMany({
        where: { tenantId, subjectType: 'issue', subjectId: issueId },
        include: { entity: { select: { id: true, key: true, name: true } } },
        take: TRACE_LINK_LIMIT,
      }),
      plans.listPlanAssociationsForTarget(
        tenantId,
        projectId,
        target,
        TRACE_LINK_LIMIT
      ),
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
        take: TRACE_RUN_LIMIT,
      }),
      prisma.issueAcceptanceCriterion.count({ where: { tenantId, issueId } }),
      docs.listPageLinksForTarget(
        tenantId,
        projectId,
        target,
        TRACE_LINK_LIMIT
      ),
    ])
  return { entityLinks, planLinks, runs, criteriaCount, docLinks }
}

/**
 * Traces for one Issue addressed by id or identifier within an organization.
 * The Project scope comes from the Issue itself, never from the caller.
 */
export async function getIssueTracesForOrganization(
  organizationId: string,
  issueRef: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const issue = await prisma.issue.findFirst({
    where: {
      tenantId: tenant.id,
      deletedAt: null,
      ...(issueRef.startsWith('iss_')
        ? { id: issueRef }
        : { identifier: issueRef.toUpperCase() }),
    },
    select: { id: true, projectId: true },
  })
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const traces = issue.projectId
    ? await getIssueTraces(tenant.id, issue.projectId, issue.id)
    : {
        entityLinks: [],
        planLinks: [],
        runs: [],
        criteriaCount: await prisma.issueAcceptanceCriterion.count({
          where: { tenantId: tenant.id, issueId: issue.id },
        }),
        docLinks: [],
      }
  return {
    data: {
      object: 'projects.issue-traces' as const,
      entityLinks: traces.entityLinks.map((link) => ({ entity: link.entity })),
      planLinks: traces.planLinks.map((link) => ({ plan: link.plan })),
      runs: traces.runs,
      criteriaCount: traces.criteriaCount,
      docLinks: traces.docLinks.map((link) => ({ page: link.page })),
    },
    error: null,
  }
}
