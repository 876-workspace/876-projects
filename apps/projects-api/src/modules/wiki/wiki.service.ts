import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as collaboration from '../collaboration/index.js'
import * as delivery from '../delivery/index.js'
import * as issues from '../issues/index.js'
import * as planArtifacts from '../plan-artifacts/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './wiki.repository.js'
import {
  resolveRevisionContent,
  revisionConflictError,
} from './wiki.content.js'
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
import { writeIssuePlan as persistIssuePlan } from './wiki.plan.repository.js'
import { documentStanding } from './wiki.lineage.repository.js'
import { planWebUrl } from '@876/projects/contracts'
import type { CreateIssuePlanInput, IssuePlan } from '@876/projects/contracts'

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

export async function writeIssuePlan(
  organizationId: string,
  projectId: string,
  issueId: string,
  slug: string,
  body: CreateIssuePlanInput
): Promise<ServiceResult<IssuePlan>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const content = resolveRevisionContent({
    body: body.bodyMarkdown,
    content: body.content,
    contentFormat: body.contentFormat,
  })
  if (content.error) return { data: null, error: content.error }
  if (content.data.format === 'richdoc') {
    const pinError = await planArtifacts.validatePins(
      tenant.id,
      projectId,
      content.data.doc
    )
    if (pinError) return { data: null, error: pinError }
  }
  if (content.data.format === 'markdown' && !body.bodyMarkdown) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'bodyMarkdown',
        description: 'A Markdown plan revision requires bodyMarkdown.',
      }),
    }
  }
  const result = await persistIssuePlan({
    ...body,
    bodyMarkdown: content.data.body,
    contentFormat: content.data.format,
    contentJson:
      content.data.format === 'richdoc' ? content.data.doc : undefined,
    contentSchemaVersion:
      content.data.format === 'richdoc' ? content.data.doc.version : null,
    expectedRevisionId: body.expectedRevisionId ?? null,
    status: body.status ?? 'active',
    tenantId: tenant.id,
    projectId,
    issueId,
    slug,
    timestamp: now(),
  })
  if (result.status === 'primary-plan')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: `Revise the current primary Plan ${result.pageId} using plan_update.`,
      }),
    }
  if (result.status === 'run-closed')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'The plan run must be mutable and belong to the same issue.',
      }),
    }
  if (result.status === 'conflict')
    return {
      data: null,
      error: revisionConflictError(
        body.expectedRevisionId,
        result.currentRevisionId
      ),
    }
  const { page, revision, revisionCount } = result
  return {
    data: {
      object: 'projects.plan',
      webUrl: planWebUrl(
        page.projectId,
        page.id,
        process.env.PROJECTS_WEB_URL ?? process.env.NEXT_PUBLIC_PROJECTS_URL
      ),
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
      contentFormat:
        revision.contentFormat === 'richdoc' ? 'richdoc' : 'markdown',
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
        contentFormat: revision.contentFormat,
        content: revision.contentJson ?? null,
        contentSchemaVersion: revision.contentSchemaVersion,
        currentRevisionId: revision.id,
        authorUserId: revision.authorUserId,
        authorExecutionId: revision.authorExecutionId,
        planStatus: revision.planStatus ?? 'active',
        planSummary: revision.planSummary ?? null,
        planSourceRef: revision.planSourceRef ?? null,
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
  const standings = await documentStanding(
    tenant.id,
    projectResolution.project.id,
    rows.map((row) => row.id),
    issueId
  )
  const items: SerializedWikiPage[] = []
  for (const row of rows)
    items.push({ ...(await pageDetail(row)), ...standings.get(row.id) })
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
      | 'body'
      | 'content'
      | 'contentFormat'
      | 'contentSchemaVersion'
      | 'revisionCount'
      | 'authorUserId'
      | 'authorExecutionId'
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
    runId: query.runId,
  })
  const standings = await documentStanding(
    tenant.id,
    project.project.id,
    rows.slice(0, limit).map((row) => row.id),
    query.issueId
  )
  return {
    data: {
      items: rows
        .slice(0, limit)
        .map((row) => ({
          ...serializeWikiPageSummary(row),
          ...standings.get(row.id),
        })),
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
      runId: query.runId,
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

  const authorError = await collaboration.validateExecutionAuthor(
    organizationId,
    project.id,
    body.runId,
    body.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const linkError = await validatePageLinks(
    organizationId,
    project.id,
    body.issueId,
    body.runId
  )
  if (linkError) return { data: null, error: linkError }
  const content = resolveRevisionContent({
    body: body.body,
    content: body.content,
    contentFormat: body.contentFormat,
  })
  if (content.error) return { data: null, error: content.error }
  if (content.data.format === 'richdoc') {
    const pinError = await planArtifacts.validatePins(
      tenant.id,
      project.id,
      content.data.doc
    )
    if (pinError) return { data: null, error: pinError }
  }
  if (content.data.format === 'markdown' && !body.body) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'body',
        description: 'A Markdown page requires a body.',
      }),
    }
  }
  const timestamp = now()
  const created = await repository.createPage({
    id: generateId('wikiPage'),
    tenantId: tenant.id,
    projectId: project.id,
    slug,
    title: body.title,
    parentPageId: body.parentPageId ?? null,
    issueId: body.issueId ?? null,
    runId: body.runId ?? null,
    kind: body.kind ?? null,
    planStatus: body.planStatus ?? null,
    planSourceRef: body.planSourceRef ?? null,
    planSummary: body.planSummary ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  const revisionId = generateId('wikiRevision')
  await repository.createRevision({
    id: revisionId,
    tenantId: tenant.id,
    pageId: created.id,
    title: body.title,
    body: content.data.body,
    contentFormat: content.data.format,
    contentJson:
      content.data.format === 'richdoc' ? content.data.doc : undefined,
    contentSchemaVersion:
      content.data.format === 'richdoc' ? content.data.doc.version : null,
    authorUserId: body.authorUserId ?? null,
    authorExecutionId: body.authorExecutionId ?? null,
    createdAt: timestamp,
  })

  const mentioned = collaboration.mentionedUserIds(
    `${body.title}\n${content.data.body}`,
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

  // The creation row predates the revision pointer; project the known id so
  // the response carries a usable concurrency token without a re-read.
  return {
    data: await pageDetail({ ...created, currentRevisionId: revisionId }),
    error: null,
  }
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

  const authorError = await collaboration.validateExecutionAuthor(
    organizationId,
    page.projectId,
    body.runId === undefined ? page.runId : body.runId,
    body.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const nextTitle = body.title ?? page.title
  if (body.issueId !== undefined || body.runId !== undefined) {
    const linkError = await validatePageLinks(
      organizationId,
      page.projectId,
      body.issueId === undefined ? page.issueId : body.issueId,
      body.runId === undefined ? page.runId : body.runId
    )
    if (linkError) return { data: null, error: linkError }
  }
  // Rollout contract: every page update carries the revision the writer
  // read. A missing or stale token fails visibly with the current revision;
  // there is no unguarded overwrite path.
  if (body.expectedRevisionId === undefined) {
    return {
      data: null,
      error: revisionConflictError(undefined, page.currentRevisionId),
    }
  }
  const contentChanged =
    body.title !== undefined ||
    body.body !== undefined ||
    body.content !== undefined ||
    body.contentFormat !== undefined
  const timestamp = now()

  let revision: Omit<
    repository.CreateRevisionParams,
    'tenantId' | 'pageId'
  > | null = null
  let revisionBody: string | null = null
  if (contentChanged) {
    const latest = await repository.latestRevision(page.id)
    if (
      body.content === undefined &&
      body.body === undefined &&
      body.contentFormat === undefined
    ) {
      // Title-only change: snapshot the new title against the latest body,
      // inheriting its format triple so rich pages are never downgraded.
      revisionBody = latest?.body ?? ''
      revision = {
        id: generateId('wikiRevision'),
        title: nextTitle,
        body: revisionBody,
        contentFormat: latest?.contentFormat ?? 'markdown',
        contentJson: latest?.contentJson,
        contentSchemaVersion: latest?.contentSchemaVersion ?? null,
        authorUserId: body.authorUserId ?? null,
        authorExecutionId: body.authorExecutionId ?? null,
        createdAt: timestamp,
      }
    } else {
      const content = resolveRevisionContent({
        body: body.body,
        content: body.content,
        contentFormat: body.contentFormat,
      })
      if (content.error) return { data: null, error: content.error }
      if (content.data.format === 'richdoc') {
        const pinError = await planArtifacts.validatePins(
          tenant.id,
          page.projectId,
          content.data.doc
        )
        if (pinError) return { data: null, error: pinError }
      }
      revisionBody = content.data.body
      revision = {
        id: generateId('wikiRevision'),
        title: nextTitle,
        body: revisionBody,
        contentFormat: content.data.format,
        contentJson:
          content.data.format === 'richdoc' ? content.data.doc : undefined,
        contentSchemaVersion:
          content.data.format === 'richdoc' ? content.data.doc.version : null,
        authorUserId: body.authorUserId ?? null,
        authorExecutionId: body.authorExecutionId ?? null,
        createdAt: timestamp,
      }
    }
  }

  const written = await repository.updatePageContent({
    tenantId: tenant.id,
    pageId: page.id,
    expectedRevisionId: body.expectedRevisionId,
    page: {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.parentPageId !== undefined
        ? { parentPageId: body.parentPageId }
        : {}),
      ...(body.issueId !== undefined ? { issueId: body.issueId } : {}),
      ...(body.runId !== undefined ? { runId: body.runId } : {}),
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.planStatus !== undefined ? { planStatus: body.planStatus } : {}),
      ...(body.planSourceRef !== undefined
        ? { planSourceRef: body.planSourceRef }
        : {}),
      ...(body.planSummary !== undefined
        ? { planSummary: body.planSummary }
        : {}),
      updatedAt: timestamp,
    },
    revision,
  })
  if (written.status === 'not-found')
    return { data: null, error: getError('projects/wiki-page-not-found') }
  if (written.status === 'conflict')
    return {
      data: null,
      error: revisionConflictError(
        body.expectedRevisionId,
        written.currentRevisionId
      ),
    }

  if (revisionBody !== null) {
    const mentioned = collaboration.mentionedUserIds(
      revisionBody,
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

  return { data: await pageDetail(written.page), error: null }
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
  authorExecutionId?: string,
  expectedRevisionId?: string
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

  const authorError = await collaboration.validateExecutionAuthor(
    organizationId,
    resolution.page.projectId,
    resolution.page.runId,
    authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  if (expectedRevisionId === undefined) {
    return {
      data: null,
      error: revisionConflictError(
        undefined,
        resolution.page.currentRevisionId
      ),
    }
  }
  const timestamp = now()
  // Restore snapshots the old content verbatim — including its format triple
  // — under a new revision id and author. History is never mutated.
  const written = await repository.updatePageContent({
    tenantId: tenant.id,
    pageId: resolution.page.id,
    expectedRevisionId,
    page: { title: revision.title, updatedAt: timestamp },
    revision: {
      id: generateId('wikiRevision'),
      title: revision.title,
      body: revision.body,
      contentFormat: revision.contentFormat,
      contentJson: revision.contentJson,
      contentSchemaVersion: revision.contentSchemaVersion,
      authorUserId: authorUserId ?? null,
      authorExecutionId: authorExecutionId ?? null,
      createdAt: timestamp,
    },
  })
  if (written.status === 'not-found')
    return { data: null, error: getError('projects/wiki-page-not-found') }
  if (written.status === 'conflict')
    return {
      data: null,
      error: revisionConflictError(
        expectedRevisionId,
        written.currentRevisionId
      ),
    }

  return { data: await pageDetail(written.page), error: null }
}
