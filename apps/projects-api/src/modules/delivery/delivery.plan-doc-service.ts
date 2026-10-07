import type {
  ImplementationPlan,
  ImplementationPlanRevision,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
import * as wiki from '../wiki/index.js'
import * as executionService from './delivery.execution-service.js'
import * as repository from './delivery.repository.js'
import {
  assertRunMutable,
  resolveEnabledTenant,
  resolveRun,
} from './delivery.service.js'
import type {
  PlanHistoryQuery,
  PlanQuery,
  UpsertPlanBody,
} from './delivery.schemas.js'

const PLAN_KIND = 'implementation-plan'

function activePage(pages: wiki.SerializedWikiPage[]) {
  return (
    pages.find((page) => page.implementationPlanStatus === 'active') ??
    pages.find((page) => page.implementationPlanStatus === null) ??
    null
  )
}

async function resolveIssue(organizationId: string, issueRef: string) {
  const issue = await issues.retrieve(organizationId, issueRef)
  return issue.error === null ? { data: issue.data, error: null } : issue
}

async function listIssuePlanPages(
  organizationId: string,
  projectId: string,
  issueId: string
) {
  return wiki.listPagesByIssue(organizationId, projectId, issueId, PLAN_KIND)
}

async function revisionsForPage(
  organizationId: string,
  projectId: string,
  pageId: string,
  limit = 1
) {
  return wiki.listRevisions(organizationId, projectId, pageId, { limit })
}

function serializePlan(
  page: wiki.SerializedWikiPage,
  issueId: string,
  latest: wiki.SerializedWikiRevision | null,
  options: { includeBody: boolean; runId?: string | null }
): ImplementationPlan {
  const rawStatus = page.implementationPlanStatus
  const status =
    rawStatus === 'draft' ||
    rawStatus === 'active' ||
    rawStatus === 'superseded' ||
    rawStatus === 'completed'
      ? rawStatus
      : 'active'
  return {
    object: 'projects.implementation-plan',
    id: page.id,
    tenantId: page.tenantId,
    projectId: page.projectId,
    issueId,
    runId: options.runId ?? null,
    revisionId: latest?.id ?? null,
    status,
    sourceRef: page.implementationPlanSourceRef,
    createdByUserId: latest?.authorUserId ?? null,
    createdByExecutionId: latest?.authorExecutionId ?? null,
    title: page.title,
    summary: page.implementationPlanSummary,
    bodyMarkdown: options.includeBody ? page.body : null,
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
): Promise<ServiceResult<ImplementationPlan>> {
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
      error: getError('projects/implementation-plan-not-found'),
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

async function pinPlanToRun(
  tenantId: string,
  issueId: string,
  runId: string,
  pageId: string,
  revisionId: string
) {
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return run.error
  if (run.data.issueId !== issueId)
    return getError('projects/invalid-request', {
      description:
        'The run and implementation plan must belong to the same issue.',
    })
  const immutable = assertRunMutable(run.data)
  if (immutable !== null) return immutable
  const updated = await repository.updateRun(
    tenantId,
    run.data.id,
    run.data.status,
    {
      planPageId: pageId,
      planRevisionId: revisionId,
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    }
  )
  return updated ? null : getError('projects/invalid-run-transition')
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
): Promise<ServiceResult<ImplementationPlan>> {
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

  const listed = await listIssuePlanPages(
    organizationId,
    issue.projectId,
    issue.id
  )
  if (listed.error !== null) return { data: null, error: listed.error }
  const pages = listed.data
  const current = activePage(pages) ?? pages[0] ?? null
  const status = body.status ?? 'active'
  const otherActivePages = pages.filter(
    (page) =>
      page.id !== current?.id && page.implementationPlanStatus === 'active'
  )
  for (const page of otherActivePages) {
    const superseded = await wiki.updatePage(
      organizationId,
      issue.projectId,
      page.id,
      { implementationPlanStatus: 'superseded' }
    )
    if (superseded.error !== null)
      return { data: null, error: superseded.error }
  }

  let page: wiki.SerializedWikiPage
  if (current) {
    const updated = await wiki.updatePage(
      organizationId,
      issue.projectId,
      current.id,
      {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(current.body !== body.bodyMarkdown
          ? { body: body.bodyMarkdown }
          : {}),
        implementationRunId: null,
        implementationPlanStatus: status,
        ...(body.sourceRef !== undefined
          ? { implementationPlanSourceRef: body.sourceRef }
          : {}),
        ...(body.summary !== undefined
          ? { implementationPlanSummary: body.summary }
          : {}),
        ...(body.createdByUserId ? { authorUserId: body.createdByUserId } : {}),
        ...(body.createdByExecutionId
          ? { authorExecutionId: body.createdByExecutionId }
          : {}),
      }
    )
    if (updated.error !== null) return { data: null, error: updated.error }
    page = updated.data
  } else {
    const created = await wiki.createPage(organizationId, issue.projectId, {
      title: body.title ?? 'Implementation plan',
      body: body.bodyMarkdown,
      slug: `implementation-plan-${issue.identifier.toLowerCase()}`,
      issueId: issue.id,
      implementationRunId: null,
      kind: PLAN_KIND,
      implementationPlanStatus: status,
      implementationPlanSourceRef: body.sourceRef ?? null,
      implementationPlanSummary: body.summary ?? null,
      ...(body.createdByUserId ? { authorUserId: body.createdByUserId } : {}),
      ...(body.createdByExecutionId
        ? { authorExecutionId: body.createdByExecutionId }
        : {}),
    })
    if (created.error !== null) return { data: null, error: created.error }
    page = created.data
  }

  const revisions = await revisionsForPage(
    organizationId,
    issue.projectId,
    page.id
  )
  if (revisions.error !== null) return { data: null, error: revisions.error }
  const latest = revisions.data.items[0] ?? null
  if (body.runId && latest) {
    const pinError = await pinPlanToRun(
      tenant.data.id,
      issue.id,
      body.runId,
      page.id,
      latest.id
    )
    if (pinError !== null) return { data: null, error: pinError }
  }
  return {
    data: serializePlan(page, issue.id, latest, {
      includeBody: true,
      runId: body.runId,
    }),
    error: null,
  }
}

export async function listIssuePlanHistory(
  organizationId: string,
  issueRef: string,
  query: PlanHistoryQuery
): Promise<ServiceResult<ImplementationPlanRevision[]>> {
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
      error: getError('projects/implementation-plan-not-found'),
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
      object: 'projects.implementation-plan-revision',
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
): Promise<ServiceResult<ImplementationPlan>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return run
  return resolvePlan(organizationId, run.data.issueId, query, run.data.id)
}

export async function upsertPlan(
  organizationId: string,
  runId: string,
  body: UpsertPlanBody
): Promise<ServiceResult<ImplementationPlan>> {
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
): Promise<ServiceResult<ImplementationPlanRevision[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return run
  return listIssuePlanHistory(organizationId, run.data.issueId, query)
}
