import type { IssuePlan, IssuePlanRevision } from '@876/projects/contracts'
import { planWebUrl } from '@876/projects/contracts'
import { projectsWebOrigin } from '@876/projects/shared/projects-origins'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import * as issues from '../issues/index.js'
import * as plans from '../plans/index.js'
import * as executionService from './delivery.execution-service.js'
import { resolveEnabledTenant, resolveRun } from './delivery.service.js'
import type {
  PlanHistoryQuery,
  PlanQuery,
  UpsertPlanBody,
} from './delivery.schemas.js'

const PLAN_KIND = 'plan'

function activePage(pages: plans.SerializedPlanPage[]) {
  pages = pages.filter((page) => page.planStanding !== 'previous')
  return (
    pages.find((page) => page.planStanding === 'current') ??
    pages.find((page) => page.planStatus === 'active') ??
    pages.find((page) => page.planStatus === 'completed') ??
    pages.find((page) => page.planStatus === null) ??
    null
  )
}

async function resolveIssue(organizationId: string, issueRef: string) {
  const issue = await issues.retrieve(organizationId, issueRef)
  if (issue.error) return issue
  if (!issue.data.projectId)
    return { data: null, error: getError('projects/issue-project-required') }
  return {
    data: { ...issue.data, projectId: issue.data.projectId },
    error: null,
  }
}

async function listIssuePlanPages(
  organizationId: string,
  projectId: string,
  issueId: string
) {
  const result = await plans.listPagesByIssue(
    organizationId,
    projectId,
    issueId
  )
  if (result.error) return result
  return {
    data: result.data.filter(
      (page) => page.kind === PLAN_KIND || page.kind === 'issue-plan'
    ),
    error: null,
  }
}

async function revisionsForPage(
  organizationId: string,
  projectId: string,
  planId: string,
  limit = 1
) {
  return plans.listRevisions(organizationId, projectId, planId, { limit })
}

function serializePlan(
  page: plans.SerializedPlanPage,
  issueId: string,
  latest: plans.SerializedPlanRevision | null,
  options: { includeBody: boolean; runId?: string | null }
): IssuePlan {
  const rawStatus = page.planStatus
  const status =
    rawStatus === 'draft' ||
    rawStatus === 'active' ||
    rawStatus === 'superseded' ||
    rawStatus === 'completed'
      ? rawStatus
      : 'active'
  return {
    object: 'projects.plan',
    webUrl: planWebUrl(page.projectId, page.id, projectsWebOrigin(process.env)),
    id: page.id,
    tenantId: page.tenantId,
    projectId: page.projectId,
    issueId,
    runId: options.runId ?? null,
    revisionId: latest?.id ?? null,
    status,
    sourceRef: page.planSourceRef,
    createdByUserId: latest?.authorUserId ?? null,
    createdByExecutionId: latest?.authorExecutionId ?? null,
    title: latest?.title ?? page.title,
    summary: page.planSummary,
    bodyMarkdown: options.includeBody ? (latest?.body ?? page.body) : null,
    contentFormat:
      (latest?.contentFormat ?? page.contentFormat) === 'richdoc'
        ? 'richdoc'
        : 'markdown',
    revisionCount: page.revisionCount,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  }
}

async function resolvePlan(
  organizationId: string,
  issueRef: string,
  query: PlanQuery,
  runId?: string | null
): Promise<ServiceResult<IssuePlan>> {
  const issueResult = await resolveIssue(organizationId, issueRef)
  if (issueResult.error !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const issue = issueResult.data
  const pages = await listIssuePlanPages(
    organizationId,
    issue.projectId,
    issue.id
  )
  if (pages.error !== null) return { data: null, error: pages.error }
  const page = activePage(pages.data)
  if (!page)
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  const revisions = await revisionsForPage(
    organizationId,
    issue.projectId,
    page.id
  )
  if (revisions.error !== null) return { data: null, error: revisions.error }
  return {
    data: serializePlan(page, issue.id, revisions.data.items[0] ?? null, {
      includeBody: query.include_body ?? false,
      runId,
    }),
    error: null,
  }
}

async function validatePlanAuthor(
  organizationId: string,
  tenantId: string,
  issueId: string,
  executionId: string | null | undefined
) {
  if (!executionId) return null
  const execution = await executionService.retrieveExecution(
    organizationId,
    executionId
  )
  if (execution.error !== null) return execution.error
  const run = await resolveRun(tenantId, execution.data.runId)
  if (run.error !== null) return run.error
  if (run.data.issueId !== issueId)
    return getError('projects/invalid-request', {
      description: 'The plan author execution must belong to the same issue.',
    })
  return null
}

export async function getIssuePlan(
  organizationId: string,
  issueRef: string,
  query: PlanQuery
) {
  return resolvePlan(organizationId, issueRef, query)
}

export async function upsertIssuePlan(
  organizationId: string,
  issueRef: string,
  body: UpsertPlanBody
): Promise<ServiceResult<IssuePlan>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const issueResult = await resolveIssue(organizationId, issueRef)
  if (issueResult.error !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const issue = issueResult.data
  const authorError = await validatePlanAuthor(
    organizationId,
    tenant.data.id,
    issue.id,
    body.createdByExecutionId
  )
  if (authorError !== null) return { data: null, error: authorError }

  return plans.writeIssuePlan(
    organizationId,
    issue.projectId,
    issue.id,
    `plan-${issue.identifier.toLowerCase()}`,
    body
  )
}

export async function listIssuePlanHistory(
  organizationId: string,
  issueRef: string,
  query: PlanHistoryQuery
): Promise<ServiceResult<IssuePlanRevision[]>> {
  const issueResult = await resolveIssue(organizationId, issueRef)
  if (issueResult.error !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const issue = issueResult.data
  const pages = await listIssuePlanPages(
    organizationId,
    issue.projectId,
    issue.id
  )
  if (pages.error !== null) return { data: null, error: pages.error }
  const page = activePage(pages.data) ?? pages.data[0]
  if (!page)
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  const revisions = await revisionsForPage(
    organizationId,
    issue.projectId,
    page.id,
    query.limit
  )
  if (revisions.error !== null) return { data: null, error: revisions.error }
  return {
    data: revisions.data.items.map((revision, index) => ({
      object: 'projects.plan-revision',
      id: revision.id,
      planId: page.id,
      version: Math.max(page.revisionCount - index, 1),
      title: revision.title,
      bodyMarkdown: revision.body,
      createdByUserId: revision.authorUserId,
      createdByExecutionId: revision.authorExecutionId,
      createdAt: revision.createdAt,
    })),
    error: null,
  }
}

export async function getPlan(
  organizationId: string,
  runId: string,
  query: PlanQuery
): Promise<ServiceResult<IssuePlan>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return run
  if (run.data.planId && run.data.planRevisionId) {
    const snapshot = await plans.retrievePlanSnapshot(
      organizationId,
      run.data.projectId,
      run.data.planId,
      run.data.planRevisionId
    )
    if (snapshot.error !== null) return { data: null, error: snapshot.error }
    if (snapshot.data.page.issueId !== run.data.issueId)
      return { data: null, error: getError('projects/invalid-request') }
    return {
      data: serializePlan(
        snapshot.data.page,
        run.data.issueId,
        snapshot.data.revision,
        { includeBody: query.include_body ?? false, runId }
      ),
      error: null,
    }
  }
  return resolvePlan(organizationId, run.data.issueId, query, run.data.id)
}

export async function upsertPlan(
  organizationId: string,
  runId: string,
  body: UpsertPlanBody
): Promise<ServiceResult<IssuePlan>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return run
  return upsertIssuePlan(organizationId, run.data.issueId, {
    ...body,
    runId: run.data.id,
  })
}

export async function listPlanHistory(
  organizationId: string,
  runId: string,
  query: PlanHistoryQuery
): Promise<ServiceResult<IssuePlanRevision[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return run
  if (run.data.planId && run.data.planRevisionId) {
    const plan = await getPlan(organizationId, runId, { include_body: true })
    if (plan.error !== null) return plan
    // Run history is deliberately the pinned snapshot. Issue history exposes
    // all revisions; later issue revisions cannot change this run's history.
    return {
      data: [
        {
          object: 'projects.plan-revision',
          id: plan.data.revisionId!,
          planId: plan.data.id,
          version: plan.data.revisionCount,
          title: plan.data.title,
          bodyMarkdown: plan.data.bodyMarkdown!,
          createdByUserId: plan.data.createdByUserId,
          createdByExecutionId: plan.data.createdByExecutionId,
          createdAt: plan.data.updatedAt,
        },
      ],
      error: null,
    }
  }
  return listIssuePlanHistory(organizationId, run.data.issueId, query)
}
