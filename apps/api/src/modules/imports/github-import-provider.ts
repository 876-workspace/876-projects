import { createHash } from 'node:crypto'

import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../providers/github/github-issues.js'
import { getRepositorySyncConfig } from '../external-work-items/index.js'
import * as tenants from '../tenants/index.js'
import type { ImportRowInput } from './import.types.js'
import * as repository from './imports.repository.js'
import {
  serializeImportJob,
  type ImportJobRow,
  type PreviewRow,
  type SerializedImportJob,
} from './imports.serializers.js'
import { buildPreviewRows, importRowExternalRef } from './imports.service.js'
import { mapGitHubIssues } from './mappers/github-issues.js'

/** Issues fetched per page, and pages processed per request. */
export const GITHUB_IMPORT_PAGE_SIZE = 50
export const GITHUB_IMPORT_PAGES_PER_CALL = 2
const DEFAULT_RATE_LIMIT_PAUSE_SECONDS = 60

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type StartGitHubImportInput = {
  repositoryId: string
  projectId?: string | null
  includeComments?: boolean
  perPage?: number
  since?: number
}

type FetchCursor = {
  page: number
  perPage: number
  includeComments: boolean
  repositoryId: string
  since?: number
}

function readCursor(value: unknown): FetchCursor | null {
  if (typeof value !== 'object' || value === null) return null
  const cursor = value as Partial<FetchCursor>
  if (
    typeof cursor.page !== 'number' ||
    typeof cursor.repositoryId !== 'string'
  )
    return null
  return {
    page: cursor.page,
    perPage: cursor.perPage ?? GITHUB_IMPORT_PAGE_SIZE,
    includeComments: cursor.includeComments === true,
    repositoryId: cursor.repositoryId,
    ...(cursor.since === undefined ? {} : { since: cursor.since }),
  }
}

function bundleRows(job: ImportJobRow): ImportRowInput[] {
  const bundle = job.bundle as { rows?: ImportRowInput[] } | null
  return Array.isArray(bundle?.rows) ? bundle.rows : []
}

function previewParts(job: ImportJobRow): {
  rows: PreviewRow[]
  notes: string[]
} {
  const preview = job.preview as {
    rows?: PreviewRow[]
    notes?: string[]
  } | null
  return {
    rows: Array.isArray(preview?.rows) ? preview.rows : [],
    notes: Array.isArray(preview?.notes) ? preview.notes : [],
  }
}

/**
 * Creates the dry-run job for a connected repository and fetches the first
 * bounded pages. The job stays in `preview`; the existing commit imports it
 * once the fetch is complete.
 */
export async function startGitHubImport(
  organizationId: string,
  input: StartGitHubImportInput
): Promise<ServiceResult<SerializedImportJob>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const connection = await prisma.gitHubRepositoryConnection.findFirst({
    where: { tenantId: tenant.id, repositoryId: input.repositoryId },
  })
  if (!connection)
    return {
      data: null,
      error: getError('projects/github-repository-not-connected'),
    }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const cursor: FetchCursor = {
    page: 1,
    perPage: input.perPage ?? GITHUB_IMPORT_PAGE_SIZE,
    includeComments: input.includeComments === true,
    repositoryId: input.repositoryId,
    ...(input.since === undefined ? {} : { since: input.since }),
  }
  const job = await repository.createJob({
    id: generateId('importJob'),
    tenantId: tenant.id,
    source: 'github-issues',
    projectId: input.projectId ?? null,
    status: 'preview',
    rowCount: 0,
    contentHash: createHash('sha256')
      .update(`github:${input.repositoryId}`, 'utf8')
      .digest('hex'),
    bundle: { rows: [] },
    preview: { rows: [], notes: [] },
    unmappedFields: [],
    fetchStatus: 'fetching',
    fetchCursor: cursor,
    pausedUntil: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return advanceFetch(tenant.id, job)
}

/**
 * Continues a fetching or paused job on the same ImportJob row. A job still
 * inside its rate-limit window is returned unchanged without calling GitHub.
 */
export async function resumeGitHubImport(
  organizationId: string,
  jobId: string
): Promise<ServiceResult<SerializedImportJob>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const job = await repository.retrieveJob(tenant.id, jobId)
  if (!job || job.source !== 'github-issues' || !job.fetchStatus)
    return { data: null, error: getError('projects/import-job-not-found') }
  if (job.fetchStatus === 'complete')
    return { data: serializeImportJob(job), error: null }
  if (
    job.fetchStatus === 'paused' &&
    job.pausedUntil !== null &&
    job.pausedUntil !== undefined &&
    Number(job.pausedUntil) > nowUnixSeconds()
  )
    return { data: serializeImportJob(job), error: null }
  return advanceFetch(tenant.id, job)
}

async function advanceFetch(
  tenantId: string,
  initial: ImportJobRow
): Promise<ServiceResult<SerializedImportJob>> {
  let job = initial
  const cursor = readCursor(job.fetchCursor)
  if (!cursor)
    return { data: null, error: getError('projects/import-job-not-ready') }
  const connection = await prisma.gitHubRepositoryConnection.findFirst({
    where: { tenantId, repositoryId: cursor.repositoryId },
  })
  if (!connection)
    return {
      data: null,
      error: getError('projects/github-repository-not-connected'),
    }
  const provider = await createGitHubIssueProvider(connection)

  const sync = await getRepositorySyncConfig(
    tenantId,
    job.projectId,
    cursor.repositoryId
  )
  // Closed never means done unless the project configured and enabled a mapping.
  const workflowStateMapping: Record<string, string> = {}
  if (sync.statusMappingEnabled) {
    for (const state of ['open', 'closed'])
      if (sync.statusMappings[state])
        workflowStateMapping[state] = sync.statusMappings[state]
  }
  const userLinks = await prisma.gitHubUserLink.findMany({
    where: { tenantId },
  })
  const userMapping: Record<string, string> = {}
  for (const link of userLinks) userMapping[link.githubUserId] = link.userId

  let page = cursor.page
  for (let fetched = 0; fetched < GITHUB_IMPORT_PAGES_PER_CALL; fetched++) {
    const payload: Array<Record<string, unknown>> = []
    let hasMore = false
    let nextPage: number | undefined
    try {
      if (!provider.listIssues)
        throw new GitHubProviderError('projects/github-unavailable')
      const result = await provider.listIssues({
        state: 'all',
        page,
        perPage: cursor.perPage,
        since: cursor.since,
      })
      hasMore = result.hasMore
      nextPage = result.nextPage
      for (const issue of result.issues) {
        let commentsData: Array<Record<string, unknown>> = []
        if (cursor.includeComments && provider.listIssueComments) {
          // Not caught: a rate limit here pauses the whole page.
          const comments = await provider.listIssueComments(issue.number)
          commentsData = comments.map((comment) => ({
            id: comment.id,
            body: comment.body,
            user: comment.authorGithubUserId
              ? {
                  id: comment.authorGithubUserId,
                  login: comment.authorLogin ?? '',
                }
              : null,
            created_at: new Date(comment.createdAt * 1000).toISOString(),
          }))
        }
        payload.push({
          id: issue.externalId,
          number: issue.number,
          title: issue.title,
          body: issue.body,
          state: issue.state,
          html_url: issue.url,
          labels: issue.labels.map((name) => ({ name })),
          assignee: issue.assignee
            ? { id: issue.assignee.id, login: issue.assignee.login }
            : null,
          assignees: issue.assignees?.map((a) => ({
            id: a.id,
            login: a.login,
          })),
          milestone: issue.milestone
            ? {
                id: issue.milestone.id,
                number: issue.milestone.number,
                title: issue.milestone.title,
              }
            : null,
          comments_data: commentsData,
        })
      }
    } catch (error) {
      const now = nowUnixSeconds()
      if (
        error instanceof GitHubProviderError &&
        error.code === 'projects/github-rate-limited'
      ) {
        // Stop here: the cursor still points at this page, nothing from it was kept.
        job = await repository.updateFetchProgress(tenantId, job.id, {
          fetchStatus: 'paused',
          pausedUntil: toDbUnixSeconds(
            Math.ceil(error.resetAt ?? now + DEFAULT_RATE_LIMIT_PAUSE_SECONDS)
          ),
          updatedAt: toDbUnixSeconds(now),
        })
        return { data: serializeImportJob(job), error: null }
      }
      await repository.updateFetchProgress(tenantId, job.id, {
        fetchStatus: 'failed',
        pausedUntil: null,
        updatedAt: toDbUnixSeconds(now),
      })
      throw error
    }

    const mapped = mapGitHubIssues(
      JSON.stringify({ repositoryId: cursor.repositoryId, issues: payload }),
      {
        repositoryId: cursor.repositoryId,
        userMapping,
        workflowStateMapping,
      }
    )
    const existing = bundleRows(job)
    const known = new Set(
      existing.flatMap((row) =>
        row.kind === 'work-item' && row.workItem.githubIssueId
          ? [row.workItem.githubIssueId]
          : []
      )
    )
    const fresh = mapped.bundle.rows.filter(
      (row) =>
        row.kind !== 'work-item' ||
        !row.workItem.githubIssueId ||
        !known.has(row.workItem.githubIssueId)
    )
    const previous = previewParts(job)
    const startIndex = existing.length
    const previewRows = buildPreviewRows(fresh, startIndex, job.projectId)
    const done = !hasMore
    const timestamp = toDbUnixSeconds(nowUnixSeconds())
    job = await repository.appendFetchPage(
      tenantId,
      job.id,
      {
        rowCount: startIndex + fresh.length,
        bundle: { rows: [...existing, ...fresh] },
        preview: {
          rows: [...previous.rows, ...previewRows],
          notes: [...new Set([...previous.notes, ...mapped.notes])],
        },
        unmappedFields: mapped.unmappedFields,
        rows: fresh.map((row, offset) => ({
          id: generateId('importJobRow'),
          tenantId,
          jobId: job.id,
          rowIndex: startIndex + offset,
          kind: row.kind,
          status: previewRows[offset]?.valid ? 'pending' : 'invalid',
          externalRef: importRowExternalRef(row),
          createdAt: timestamp,
          updatedAt: timestamp,
        })),
      },
      {
        fetchStatus: done ? 'complete' : 'fetching',
        fetchCursor: done ? null : { ...cursor, page: nextPage ?? page + 1 },
        pausedUntil: null,
        updatedAt: timestamp,
      }
    )
    if (done) break
    page = nextPage ?? page + 1
  }
  return { data: serializeImportJob(job), error: null }
}
