import { createHash } from 'node:crypto'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../providers/github/github-issues.js'
import type { ImportRowInput } from './import.types.js'
import * as repository from './imports.repository.js'
import {
  serializeImportJob,
  type PreviewRow,
  type SerializedImportJob,
} from './imports.serializers.js'
import { mapGitHubIssues } from './mappers/github-issues.js'

export type FetchAndImportOptions = {
  tenantId: string
  organizationId: string
  projectId?: string | null
  repositoryId: string
  installationId: string
  githubRepositoryId: string
  page?: number
  perPage?: number
  since?: number
  includeComments?: boolean
  existingJobId?: string
}

export type FetchAndImportResult = {
  rateLimited: boolean
  job: SerializedImportJob | null
  error?: string | null
  pagination: {
    page: number
    hasMore: boolean
    nextPage?: number
  }
}

/**
 * Paginates through the GitHub provider with rate-limit handling, creating a
 * resumable ImportJob for dry-run preview and idempotent commit.
 */
export async function fetchGitHubIssuesAndCreateImportJob(
  options: FetchAndImportOptions
): Promise<FetchAndImportResult> {
  const provider = await createGitHubIssueProvider({
    installationId: options.installationId,
    githubRepositoryId: options.githubRepositoryId,
  })

  const page = options.page ?? 1
  const perPage = options.perPage ?? 100
  let fetchResult
  try {
    if (provider.listIssues) {
      fetchResult = await provider.listIssues({
        state: 'all',
        page,
        perPage,
        since: options.since,
      })
    } else {
      fetchResult = { issues: [], hasMore: false }
    }
  } catch (error) {
    if (
      error instanceof GitHubProviderError &&
      error.code === 'projects/github-rate-limited'
    ) {
      return {
        rateLimited: true,
        job: null,
        error: error.code,
        pagination: { page, hasMore: true, nextPage: page },
      }
    }
    throw error
  }

  const rawIssues = fetchResult.issues
  const issuesPayload: Array<Record<string, unknown>> = []

  for (const issue of rawIssues) {
    let commentsData: Array<Record<string, unknown>> = []
    if (options.includeComments && provider.listIssueComments) {
      try {
        const comments = await provider.listIssueComments(issue.number)
        commentsData = comments.map((c) => ({
          id: c.id,
          body: c.body,
          user: c.authorGithubUserId
            ? { id: c.authorGithubUserId, login: c.authorLogin ?? '' }
            : null,
          created_at: new Date(c.createdAt * 1000).toISOString(),
        }))
      } catch {
        // Comments are optional; proceed even if comments fail or rate limit
      }
    }

    issuesPayload.push({
      id: issue.externalId,
      number: issue.number,
      title: issue.title,
      body: issue.body,
      state: issue.state,
      html_url: issue.url,
      labels: issue.labels.map((l) => ({ name: l })),
      assignee: issue.assignee
        ? { id: issue.assignee.id, login: issue.assignee.login }
        : null,
      assignees: issue.assignees?.map((a) => ({ id: a.id, login: a.login })),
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

  const userLinks = await prisma.gitHubUserLink.findMany({
    where: { tenantId: options.tenantId },
  })
  const userMapping: Record<string, string> = {}
  for (const ul of userLinks) {
    userMapping[ul.githubUserId] = ul.userId
  }

  const jsonContent = JSON.stringify({
    repositoryId: options.repositoryId,
    issues: issuesPayload,
  })

  const mapperResult = mapGitHubIssues(jsonContent, {
    repositoryId: options.repositoryId,
    userMapping,
  })

  const contentHash = createHash('sha256')
    .update(jsonContent, 'utf8')
    .digest('hex')
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const jobId = options.existingJobId ?? generateId('importJob')

  const preview: PreviewRow[] = mapperResult.bundle.rows.map(
    (row, rowIndex) => ({
      rowIndex,
      kind: row.kind,
      title: row.kind === 'work-item' ? row.workItem.title : 'Time entry',
      valid: true,
      errors: [],
    })
  )

  const saved = await repository.createJob({
    id: jobId,
    tenantId: options.tenantId,
    source: 'github-issues',
    projectId: options.projectId ?? null,
    status: 'preview',
    rowCount: mapperResult.bundle.rows.length,
    contentHash,
    bundle: {
      rows: mapperResult.bundle.rows,
      pagination: {
        page,
        hasMore: fetchResult.hasMore,
        nextPage: fetchResult.nextPage,
        since: options.since,
        repositoryId: options.repositoryId,
      },
    },
    preview: { rows: preview, notes: mapperResult.notes },
    unmappedFields: mapperResult.unmappedFields,
    createdAt: timestamp,
    updatedAt: timestamp,
  })

  await repository.createJobRows(
    mapperResult.bundle.rows.map((row: ImportRowInput, rowIndex: number) => ({
      id: generateId('importJobRow'),
      tenantId: options.tenantId,
      jobId,
      rowIndex,
      kind: row.kind,
      status: 'pending',
      externalRef:
        row.kind === 'work-item' ? row.workItem.externalRef ?? null : null,
      createdAt: timestamp,
      updatedAt: timestamp,
    }))
  )

  return {
    rateLimited: false,
    job: serializeImportJob(saved),
    pagination: {
      page,
      hasMore: fetchResult.hasMore,
      nextPage: fetchResult.nextPage,
    },
  }
}
