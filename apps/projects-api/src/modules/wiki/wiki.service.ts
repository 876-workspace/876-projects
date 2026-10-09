import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as collaboration from '../collaboration/index.js'
import * as delivery from '../delivery/index.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './wiki.repository.js'
import type {
  CreatePageBody,
  ListPagesQuery,
  UpdatePageBody,
} from './wiki.schemas.js'
import {
  serializeWikiPage,
  serializeWikiPageSummary,
  serializeWikiRevision,
  type SerializedWikiPage,
  type SerializedWikiRevision,
  type SerializedWikiTombstone,
  type WikiPageRow,
} from './wiki.serializers.js'
import { slugifyTitle, wouldCreateCycle } from './wiki.slug.js'
import { writeIssuePlan } from './wiki.plan.repository.js'
import { planWebUrl } from '@876/projects/contracts'
import type {
  CreateImplementationPlanInput,
  ImplementationPlan,
} from '@876/projects/contracts'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PaginatedWikiPages = {
  items: SerializedWikiPage[]
  hasMore: boolean
  totalCount: number | null
}

export type PaginatedWikiRevisions = {
  items: SerializedWikiRevision[]
  hasMore: boolean
  totalCount: number | null
}

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

export async function writeImplementationPlan(
  organizationId: string,
  projectId: string,
  issueId: string,
  slug: string,
  body: CreateImplementationPlanInput
): Promise<ServiceResult<ImplementationPlan>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const result = await writeIssuePlan({
    ...body,
    status: body.status ?? 'active',
    tenantId: tenant.id,
    projectId,
    issueId,
    slug,
    timestamp: now(),
  })
  if (!result)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'The plan run must be mutable and belong to the same issue.',
      }),
    }
  const { page, revision, revisionCount } = result
  return {
    data: {
      object: 'projects.implementation-plan',
      webUrl: planWebUrl(page.projectId, page.id, process.env.PROJECTS_WEB_URL ?? process.env.NEXT_PUBLIC_PROJECTS_URL),
      id: page.id,
      tenantId: page.tenantId,
      projectId: page.projectId,
      issueId,
      runId: body.runId ?? null,
      revisionId: revision.id,
      status: body.status ?? 'active',
      sourceRef: revision.planSourceRef,
      createdByUserId: revision.authorUserId,
      createdByExecutionId: revision.authorExecutionId,
      title: revision.title,
      summary: revision.planSummary,
      bodyMarkdown: revision.body,
      revisionCount,
      createdAt: Number(page.createdAt),
      updatedAt: Number(revision.createdAt),
    },
    error: null,
  }
}

export async function retrievePlanSnapshot(
  organizationId: string,
  projectId: string,
  pageId: string,
  revisionId: string
) {
  const page = await retrievePage(organizationId, projectId, pageId)
  if (page.error !== null) return page
  const revision = await repository.retrieveRevision(pageId, revisionId)
  if (!revision)
    return { data: null, error: getError('projects/wiki-revision-not-found') }
  return {
    data: {
      page: {
        ...page.data,
        title: revision.title,
        body: revision.body,
        authorUserId: revision.authorUserId,
        authorExecutionId: revision.authorExecutionId,
        implementationPlanStatus: revision.planStatus ?? 'active',
        implementationPlanSummary: revision.planSummary ?? null,
        implementationPlanSourceRef: revision.planSourceRef ?? null,
        revisionCount: revision.planRevisionNumber ?? 1,
        updatedAt: Number(revision.createdAt),
      },
      revision: serializeWikiRevision(revision),
    },
    error: null,
  }
}

async function resolveProject(tenantId: string, projectIdOrKey: string) {
  const project = await projects.resolveProject(tenantId, projectIdOrKey)
  if (!project)
    return { project: null, error: getError('projects/project-not-found') }
  return { project, error: null }
}

async function resolvePage(
  tenantId: string,
  projectId: string,
  pageRef: string
) {
  const byId = await repository.retrievePageById(tenantId, projectId, pageRef)
  if (byId) return { page: byId, error: null }
  const bySlug = await repository.retrievePageBySlug(
    tenantId,
    projectId,
    pageRef
  )
  if (bySlug) return { page: bySlug, error: null }
  return { page: null, error: getError('projects/wiki-page-not-found') }
}

async function pageDetail(page: WikiPageRow): Promise<SerializedWikiPage> {
  const latest = await repository.latestRevision(page.id)
  const count = await repository.countRevisions(page.id)
  return serializeWikiPage(page, latest?.body ?? '', count, latest)
}

export async function listPagesByRun(
  organizationId: string,
  projectIdOrKey: string,
  runId: string,
  kind?: string | null
): Promise<ServiceResult<SerializedWikiPage[]>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }
  const project = projectResolution.project

  const rows = await repository.listPagesByRun(
    tenant.id,
    project.id,
    runId,
    kind
  )
  const items: SerializedWikiPage[] = []
  for (const row of rows) items.push(await pageDetail(row))
  return { data: items, error: null }
}

export async function listPagesByIssue(
  organizationId: string,
  projectIdOrKey: string,
  issueId: string,
  kind?: string | null
): Promise<ServiceResult<SerializedWikiPage[]>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const rows = await repository.listPagesByIssue(
    tenant.id,
    projectResolution.project.id,
    issueId,
    kind
  )
  const items: SerializedWikiPage[] = []
  for (const row of rows) items.push(await pageDetail(row))
  return { data: items, error: null }
}

async function resolveParent(
  tenantId: string,
  projectId: string,
  parentPageId: string | null | undefined,
  pageId: string | null
): Promise<ProjectsError | null> {
  if (parentPageId === undefined || parentPageId === null) return null
  const parent = await repository.retrievePageById(
    tenantId,
    projectId,
    parentPageId
  )
  if (!parent) return getError('projects/wiki-page-not-found')
  if (pageId) {
    const links = await repository.listAllPageLinks(tenantId, projectId)
    if (wouldCreateCycle(links, pageId, parentPageId))
      return getError('projects/wiki-invalid-parent')
  }
  return null
}

export async function validateRevisionAuthor(
  organizationId: string,
  projectId: string,
  runId: string | null | undefined,
  executionId: string | undefined
): Promise<ProjectsError | null> {
  if (!executionId) return null
  const execution = await delivery.retrieveExecution(
    organizationId,
    executionId
  )
  if (execution.error) return execution.error
  if (runId && execution.data.runId !== runId)
    return getError('projects/agent-execution-not-found')
  const run = await delivery.retrieveRun(organizationId, execution.data.runId)
  if (run.error) return run.error
  return run.data.projectId === projectId
    ? null
    : getError('projects/agent-execution-not-found')
}

async function validatePageLinks(
  organizationId: string,
  projectId: string,
  issueId: string | null | undefined,
  runId: string | null | undefined
): Promise<ProjectsError | null> {
  if (issueId) {
    const issue = await issues.retrieve(organizationId, issueId)
    if (issue.error) return issue.error
    if (issue.data.projectId !== projectId)
      return getError('projects/invalid-request', {
        description: 'The linked Issue must belong to this Project.',
      })
  }
  if (runId) {
    const run = await delivery.retrieveRun(organizationId, runId)
    if (run.error) return run.error
    if (
      run.data.projectId !== projectId ||
      (issueId && run.data.issueId !== issueId)
    )
      return getError('projects/invalid-request', {
        description:
          'The linked Run must belong to this Project and linked Issue.',
      })
  }
  return null
}

export async function listPageSummaries(
  organizationId: string,
  projectIdOrKey: string,
  query: ListPagesQuery
): Promise<
  ServiceResult<{
    items: Omit<
      SerializedWikiPage,
      'body' | 'revisionCount' | 'authorUserId' | 'authorExecutionId'
    >[]
    hasMore: boolean
    totalCount: null
  }>
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await resolveProject(tenant.id, projectIdOrKey)
  if (project.error) return { data: null, error: project.error }
  const limit = query.limit ?? 25
  const rows = await repository.listPages(tenant.id, project.project.id, {
    limit,
    startingAfter: query.starting_after,
    parentPageId: query.parentPageId,
    issueId: query.issueId,
    implementationRunId: query.implementationRunId,
  })
  return {
    data: {
      items: rows.slice(0, limit).map(serializeWikiPageSummary),
      hasMore: rows.length > limit,
      totalCount: null,
    },
    error: null,
  }
}

export async function listPages(
  organizationId: string,
  projectIdOrKey: string,
  query: ListPagesQuery
): Promise<ServiceResult<PaginatedWikiPages>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listPages(
    tenant.id,
    projectResolution.project.id,
    {
      limit,
      startingAfter: query.starting_after,
      issueId: query.issueId,
      implementationRunId: query.implementationRunId,
      ...(query.parentPageId !== undefined
        ? { parentPageId: query.parentPageId }
        : {}),
    }
  )
  const hasMore = rows.length > limit
  const paged = hasMore ? rows.slice(0, limit) : rows
  const items: SerializedWikiPage[] = []
  for (const row of paged) items.push(await pageDetail(row))
  return { data: { items, hasMore, totalCount: null }, error: null }
}

export async function createPage(
  organizationId: string,
  projectIdOrKey: string,
  body: CreatePageBody
): Promise<ServiceResult<SerializedWikiPage>> {
  if (body.kind === 'plan')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Create planning documents through the Plans API.',
      }),
    }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }
  const project = projectResolution.project

  const slug = body.slug ?? slugifyTitle(body.title)
  const slugTaken = await repository.retrievePageBySlug(
    tenant.id,
    project.id,
    slug
  )
  if (slugTaken)
    return { data: null, error: getError('projects/wiki-page-slug-taken') }

  const parentError = await resolveParent(
    tenant.id,
    project.id,
    body.parentPageId ?? null,
    null
  )
  if (parentError) return { data: null, error: parentError }

  const authorError = await validateRevisionAuthor(
    organizationId,
    project.id,
    body.implementationRunId,
    body.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const linkError = await validatePageLinks(
    organizationId,
    project.id,
    body.issueId,
    body.implementationRunId
  )
  if (linkError) return { data: null, error: linkError }
  const timestamp = now()
  const created = await repository.createPage({
    id: generateId('wikiPage'),
    tenantId: tenant.id,
    projectId: project.id,
    slug,
    title: body.title,
    parentPageId: body.parentPageId ?? null,
    issueId: body.issueId ?? null,
    implementationRunId: body.implementationRunId ?? null,
    kind: body.kind ?? null,
    implementationPlanStatus: body.implementationPlanStatus ?? null,
    implementationPlanSourceRef: body.implementationPlanSourceRef ?? null,
    implementationPlanSummary: body.implementationPlanSummary ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  await repository.createRevision({
    id: generateId('wikiRevision'),
    tenantId: tenant.id,
    pageId: created.id,
    title: body.title,
    body: body.body,
    authorUserId: body.authorUserId ?? null,
    authorExecutionId: body.authorExecutionId ?? null,
    createdAt: timestamp,
  })

  const mentioned = collaboration.mentionedUserIds(
    `${body.title}\n${body.body}`,
    body.authorUserId ?? null
  )
  const follows: Array<{
    subjectType: string
    subjectId: string
    userId: string
  }> = []
  if (body.authorUserId)
    follows.push({
      subjectType: 'project',
      subjectId: project.id,
      userId: body.authorUserId,
    })
  for (const userId of mentioned)
    follows.push({ subjectType: 'project', subjectId: project.id, userId })
  await collaboration.ensureFollows(repository.wikiWriter(), tenant.id, follows)
  await collaboration.notifyMentionedUsers({
    tenantId: tenant.id,
    userIds: mentioned,
    subjectType: 'wiki-page',
    subjectId: created.id,
    title: `You were mentioned in ${body.title}`,
  })

  return { data: await pageDetail(created), error: null }
}

export async function retrievePage(
  organizationId: string,
  projectIdOrKey: string,
  pageRef: string
): Promise<ServiceResult<SerializedWikiPage>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const resolution = await resolvePage(
    tenant.id,
    projectResolution.project.id,
    pageRef
  )
  if (resolution.error) return { data: null, error: resolution.error }
  return { data: await pageDetail(resolution.page), error: null }
}

export async function updatePage(
  organizationId: string,
  projectIdOrKey: string,
  pageRef: string,
  body: UpdatePageBody
): Promise<ServiceResult<SerializedWikiPage>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const resolution = await resolvePage(
    tenant.id,
    projectResolution.project.id,
    pageRef
  )
  if (resolution.error) return { data: null, error: resolution.error }
  const page = resolution.page

  if (
    body.kind !== undefined &&
    body.kind !== page.kind &&
    (body.kind === 'plan' || page.kind === 'plan')
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Plan kind is managed by the Plans API.',
      }),
    }

  if (body.parentPageId !== undefined) {
    const parentError = await resolveParent(
      tenant.id,
      projectResolution.project.id,
      body.parentPageId,
      page.id
    )
    if (parentError) return { data: null, error: parentError }
  }

  const authorError = await validateRevisionAuthor(
    organizationId,
    page.projectId,
    body.implementationRunId === undefined
      ? page.implementationRunId
      : body.implementationRunId,
    body.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const nextTitle = body.title ?? page.title
  if (body.issueId !== undefined || body.implementationRunId !== undefined) {
    const linkError = await validatePageLinks(
      organizationId,
      page.projectId,
      body.issueId === undefined ? page.issueId : body.issueId,
      body.implementationRunId === undefined
        ? page.implementationRunId
        : body.implementationRunId
    )
    if (linkError) return { data: null, error: linkError }
  }
  const contentChanged = body.title !== undefined || body.body !== undefined
  const timestamp = now()

  const updated = await repository.updatePage(page.id, {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.parentPageId !== undefined
      ? { parentPageId: body.parentPageId }
      : {}),
    ...(body.issueId !== undefined ? { issueId: body.issueId } : {}),
    ...(body.implementationRunId !== undefined
      ? { implementationRunId: body.implementationRunId }
      : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {}),
    ...(body.implementationPlanStatus !== undefined
      ? { implementationPlanStatus: body.implementationPlanStatus }
      : {}),
    ...(body.implementationPlanSourceRef !== undefined
      ? { implementationPlanSourceRef: body.implementationPlanSourceRef }
      : {}),
    ...(body.implementationPlanSummary !== undefined
      ? { implementationPlanSummary: body.implementationPlanSummary }
      : {}),
    updatedAt: timestamp,
  })

  if (contentChanged) {
    const latest = await repository.latestRevision(page.id)
    await repository.createRevision({
      id: generateId('wikiRevision'),
      tenantId: tenant.id,
      pageId: page.id,
      title: nextTitle,
      body: body.body ?? latest?.body ?? '',
      authorUserId: body.authorUserId ?? null,
      authorExecutionId: body.authorExecutionId ?? null,
      createdAt: timestamp,
    })
  }

  if (body.body !== undefined) {
    const mentioned = collaboration.mentionedUserIds(
      body.body,
      body.authorUserId ?? null
    )
    const follows = mentioned.map((userId) => ({
      subjectType: 'project',
      subjectId: projectResolution.project.id,
      userId,
    }))
    await collaboration.ensureFollows(
      repository.wikiWriter(),
      tenant.id,
      follows
    )
    await collaboration.notifyMentionedUsers({
      tenantId: tenant.id,
      userIds: mentioned,
      subjectType: 'wiki-page',
      subjectId: page.id,
      title: `You were mentioned in ${nextTitle}`,
    })
  }

  return { data: await pageDetail(updated), error: null }
}

export async function removePage(
  organizationId: string,
  projectIdOrKey: string,
  pageRef: string
): Promise<ServiceResult<SerializedWikiTombstone>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const resolution = await resolvePage(
    tenant.id,
    projectResolution.project.id,
    pageRef
  )
  if (resolution.error) return { data: null, error: resolution.error }

  if (process.env.DELETION_MODE === 'hard')
    await repository.hardDeletePage(resolution.page.id)
  else await repository.softDeletePage(resolution.page.id, now())

  return {
    data: {
      object: 'projects.wiki-page',
      id: resolution.page.id,
      deleted: true,
    },
    error: null,
  }
}

export async function listRevisions(
  organizationId: string,
  projectIdOrKey: string,
  pageRef: string,
  query: { limit?: number; starting_after?: string }
): Promise<ServiceResult<PaginatedWikiRevisions>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const resolution = await resolvePage(
    tenant.id,
    projectResolution.project.id,
    pageRef
  )
  if (resolution.error) return { data: null, error: resolution.error }

  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listRevisions(resolution.page.id, {
    limit,
    startingAfter: query.starting_after,
  })
  const hasMore = rows.length > limit
  const paged = hasMore ? rows.slice(0, limit) : rows
  return {
    data: {
      items: paged.map(serializeWikiRevision),
      hasMore,
      totalCount: null,
    },
    error: null,
  }
}

export async function retrieveRevision(
  organizationId: string,
  projectIdOrKey: string,
  pageRef: string,
  revisionId: string
): Promise<ServiceResult<SerializedWikiRevision>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const resolution = await resolvePage(
    tenant.id,
    projectResolution.project.id,
    pageRef
  )
  if (resolution.error) return { data: null, error: resolution.error }

  const revision = await repository.retrieveRevision(
    resolution.page.id,
    revisionId
  )
  if (!revision)
    return {
      data: null,
      error: getError('projects/wiki-revision-not-found'),
    }
  return { data: serializeWikiRevision(revision), error: null }
}

export async function restoreRevision(
  organizationId: string,
  projectIdOrKey: string,
  pageRef: string,
  revisionId: string,
  authorUserId?: string | null,
  authorExecutionId?: string
): Promise<ServiceResult<SerializedWikiPage>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const projectResolution = await resolveProject(tenant.id, projectIdOrKey)
  if (projectResolution.error)
    return { data: null, error: projectResolution.error }

  const resolution = await resolvePage(
    tenant.id,
    projectResolution.project.id,
    pageRef
  )
  if (resolution.error) return { data: null, error: resolution.error }

  const revision = await repository.retrieveRevision(
    resolution.page.id,
    revisionId
  )
  if (!revision)
    return {
      data: null,
      error: getError('projects/wiki-revision-not-found'),
    }

  const authorError = await validateRevisionAuthor(
    organizationId,
    resolution.page.projectId,
    resolution.page.implementationRunId,
    authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const timestamp = now()
  await repository.createRevision({
    id: generateId('wikiRevision'),
    tenantId: tenant.id,
    pageId: resolution.page.id,
    title: revision.title,
    body: revision.body,
    authorUserId: authorUserId ?? null,
    authorExecutionId: authorExecutionId ?? null,
    createdAt: timestamp,
  })
  const updated = await repository.updatePage(resolution.page.id, {
    title: revision.title,
    updatedAt: timestamp,
  })

  return { data: await pageDetail(updated), error: null }
}
