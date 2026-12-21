import { z } from 'zod'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
  nowUnixSeconds,
} from '../../platform/timestamps.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { resolveEnabledTenant, resolveRun } from './delivery.service.js'
import { retrieveExecution } from './delivery.repository.js'
import {
  findTransactionRepositoryChange,
  confirmRepositoryChangeObservation,
  createRepositoryChangeWithPaths,
  listRepositoryChangesBySourceRefs,
  replaceRepositoryChangePaths,
  runInTransaction,
} from '../software/index.js'
import type {
  Attribution,
  CommitRecord,
  PathAttributionItem,
} from '@876/projects/contracts'

export function normalizeRemoteUrl(url: string): string {
  let value = url
    .trim()
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
  const ssh = /^[\w.-]+@([^:]+):(.+)$/.exec(value)
  if (ssh) value = `${ssh[1]}/${ssh[2]}`
  value = value.replace(/^[a-z+]+:\/\//i, '').replace(/^[^@/]+@/, '')
  const [host, ...rest] = value.split('/')
  return [host!.toLowerCase(), ...rest].join('/')
}

export function extractOwnerRepo(urlOrSlug: string): string | null {
  const trimmed = urlOrSlug
    .trim()
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
  if (!trimmed) return null
  const bare = /^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/.exec(trimmed)
  if (bare) return `${bare[1]}/${bare[2]}`.toLowerCase()
  const normalized = normalizeRemoteUrl(trimmed)
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length >= 3) {
    return `${parts[1]}/${parts[2]}`.toLowerCase()
  }
  return null
}

export async function resolveChangeRepository(
  tenantId: string,
  projectId: string | null | undefined,
  input: { repositoryId?: string; remoteUrl?: string }
) {
  if (input.repositoryId) {
    const repo = await prisma.repository.findFirst({
      where: { tenantId, id: input.repositoryId },
    })
    if (repo) return repo
  }

  if (input.remoteUrl) {
    const normalizedInput = normalizeRemoteUrl(input.remoteUrl).toLowerCase()
    const ownerRepo = extractOwnerRepo(input.remoteUrl)
    const repos = await prisma.repository.findMany({
      where: { tenantId },
      include: { githubConnection: { select: { fullName: true, enabled: true } } },
    })
    const matches = repos.filter((r) => {
      if (r.url && normalizeRemoteUrl(r.url).toLowerCase() === normalizedInput)
        return true
      if (ownerRepo) {
        if (r.githubConnection?.fullName?.toLowerCase() === ownerRepo)
          return true
        if (r.url && extractOwnerRepo(r.url) === ownerRepo) return true
        if (r.name.toLowerCase() === ownerRepo) return true
      }
      return false
    })
    const match =
      matches.find((r) => r.githubConnection?.enabled) ??
      matches.find((r) => Boolean(r.githubConnection)) ??
      matches[0]
    if (match) return match
    // Explicit remoteUrl named a specific repository; never silently bind to a different project repo.
    return null
  }

  if (projectId) {
    const links = await prisma.projectRepository.findMany({
      where: { tenantId, projectId },
      include: { repository: true },
    })
    if (links.length === 1 && links[0].repository) {
      return links[0].repository
    }
  }

  return null
}

export const recordExecutionChangeBodySchema = z.strictObject({
  repositoryId: z.string().min(1).optional(),
  remoteUrl: z.string().min(1).max(2000).optional(),
  baseRevision: z.string().min(1).max(100).nullable(),
  truncated: z.boolean().optional(),
  paths: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1000),
        status: z.enum(['added', 'modified', 'deleted', 'renamed']),
      })
    )
    .max(5000),
})
export type RecordExecutionChangeBody = z.infer<
  typeof recordExecutionChangeBodySchema
>

export const recordCommitBodySchema = z.strictObject({
  repositoryId: z.string().min(1).optional(),
  remoteUrl: z.string().min(1).max(2000).optional(),
  sha: z.string().regex(/^[0-9a-fA-F]{7,64}$/),
  parentSha: z
    .string()
    .regex(/^[0-9a-fA-F]{7,64}$/)
    .nullable()
    .optional(),
  committedAt: z.number().int(),
  paths: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1000),
        oldPath: z.string().min(1).max(1000).nullable().optional(),
        status: z.enum(['added', 'modified', 'deleted', 'renamed']),
      })
    )
    .max(5000),
})
export type RecordCommitBody = z.infer<typeof recordCommitBodySchema>

export const attributionQuerySchema = z
  .object({
    repositoryId: z.string().trim().min(1).optional(),
    path: z.string().trim().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    executionId: z.string().trim().min(1).optional(),
  })
  .refine(
    (q) => {
      const isPath = Boolean(q.repositoryId && q.path && !q.executionId)
      const isExec = Boolean(q.executionId && !q.repositoryId && !q.path)
      return isPath || isExec
    },
    {
      message:
        'Query must specify either repositoryId and path, or executionId.',
    }
  )
export type AttributionQuery = z.infer<typeof attributionQuerySchema>

export async function recordExecutionChange(
  organizationId: string,
  executionId: string,
  body: RecordExecutionChangeBody
): Promise<ServiceResult<{ recorded: boolean; changeId?: string }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant

  const execution = await retrieveExecution(tenant.data.id, executionId)
  if (!execution) {
    return { data: null, error: getError('projects/execution-not-found') }
  }

  const runResult = await resolveRun(tenant.data.id, execution.runId)
  if (runResult.error !== null) return runResult
  const run = runResult.data

  const repository = await resolveChangeRepository(
    tenant.data.id,
    run.projectId,
    {
      repositoryId: body.repositoryId,
      remoteUrl: body.remoteUrl,
    }
  )
  if (!repository) {
    return { data: { recorded: false }, error: null }
  }

  const sourceRef = `execution-diff:${executionId}`
  const truncated = body.paths.length > 2000 || body.truncated === true
  const now = BigInt(nowUnixSeconds())

  const pathsToInsert = body.paths.slice(0, 2000).map((p) => ({
    id: generateId('repositoryChangedPath'),
    tenantId: tenant.data.id,
    repositoryId: repository.id,
    path: p.path,
    oldPath: null,
    status: p.status,
    observedAt: now,
  }))

  let changeId: string
  await runInTransaction(async (tx) => {
    const existing = await findTransactionRepositoryChange(
      tx,
      tenant.data.id,
      sourceRef
    )
    if (existing) {
      changeId = existing.id
      await replaceRepositoryChangePaths(
        tx,
        existing.id,
        {
          baseRevision: body.baseRevision ?? null,
          observedAt: now,
          truncated,
          repositoryId: repository.id,
          runId: run.id,
          executionId,
        },
        pathsToInsert
      )
    } else {
      changeId = generateId('repositoryChange')
      await createRepositoryChangeWithPaths(
        tx,
        {
          id: changeId,
          tenantId: tenant.data.id,
          repositoryId: repository.id,
          source: 'execution-diff',
          runId: run.id,
          executionId,
          baseRevision: body.baseRevision ?? null,
          headRevision: null,
          sourceRef,
          truncated,
          observedAt: now,
        },
        pathsToInsert
      )
    }
  })

  return { data: { recorded: true, changeId: changeId! }, error: null }
}

/** Stores one commit, or confirms the stored observation of it. */
async function writeCommit(
  tenantId: string,
  runId: string,
  repository: { id: string },
  body: RecordCommitBody
) {
  const sourceRef = `commit:${repository.id}:${body.sha}`
  const committedAtBigInt = BigInt(body.committedAt)
  const pathsToInsert = body.paths.slice(0, 2000).map((p) => ({
    id: generateId('repositoryChangedPath'),
    tenantId,
    repositoryId: repository.id,
    path: p.path,
    oldPath: p.oldPath ?? null,
    status: p.status,
    observedAt: committedAtBigInt,
  }))

  let record: {
    id: string
    repositoryId: string
    runId: string | null
    headRevision: string | null
    baseRevision: string | null
    observedAt: bigint
  }

  await runInTransaction(async (tx) => {
    const existing = await findTransactionRepositoryChange(
      tx,
      tenantId,
      sourceRef
    )
    if (existing) {
      record = await confirmRepositoryChangeObservation(
        tx,
        existing.id,
        committedAtBigInt
      )
    } else {
      record = await createRepositoryChangeWithPaths(
        tx,
        {
          id: generateId('repositoryChange'),
          tenantId,
          repositoryId: repository.id,
          source: 'commit',
          runId,
          executionId: null,
          headRevision: body.sha,
          baseRevision: body.parentSha ?? null,
          sourceRef,
          truncated: body.paths.length > 2000,
          observedAt: committedAtBigInt,
        },
        pathsToInsert
      )
    }
  })

  return record!
}

export async function recordCommit(
  organizationId: string,
  runId: string,
  body: RecordCommitBody
): Promise<ServiceResult<CommitRecord>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant

  const runResult = await resolveRun(tenant.data.id, runId)
  if (runResult.error !== null) return runResult
  const run = runResult.data

  const repository = await resolveChangeRepository(
    tenant.data.id,
    run.projectId,
    {
      repositoryId: body.repositoryId,
      remoteUrl: body.remoteUrl,
    }
  )
  if (!repository) {
    return { data: null, error: getError('projects/repository-not-found') }
  }

  const record = await writeCommit(tenant.data.id, run.id, repository, body)

  return {
    data: {
      id: record.id,
      repositoryId: record.repositoryId,
      runId: record.runId,
      sha: record.headRevision ?? body.sha,
      headRevision: record.headRevision ?? body.sha,
      parentSha: record.baseRevision,
      baseRevision: record.baseRevision,
      committedAt: fromDbUnixSeconds(record.observedAt),
      observedAt: fromDbUnixSeconds(record.observedAt),
      pathCount: body.paths.length,
    },
    error: null,
  }
}

/**
 * Records a Run's commits in order, stopping at the first one with no
 * registered repository. Tenant, Run, repositories and stored commits are read
 * once, so a repeat of an interrupted finalize writes only what is missing.
 */
export async function recordCommits(
  organizationId: string,
  runId: string,
  bodies: readonly RecordCommitBody[]
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { recorded: 0, error: tenant.error }
  const tenantId = tenant.data.id

  const runResult = await resolveRun(tenantId, runId)
  if (runResult.error !== null) return { recorded: 0, error: runResult.error }
  const run = runResult.data

  const repositories = new Map<
    string,
    Awaited<ReturnType<typeof resolveChangeRepository>>
  >()
  const commits: {
    body: RecordCommitBody
    repository: { id: string }
    sourceRef: string
  }[] = []
  for (const body of bodies) {
    const { repositoryId, remoteUrl } = body
    const key = JSON.stringify([repositoryId, remoteUrl])
    if (!repositories.has(key))
      repositories.set(
        key,
        await resolveChangeRepository(tenantId, run.projectId, {
          repositoryId,
          remoteUrl,
        })
      )
    const repository = repositories.get(key)
    if (!repository) break
    commits.push({
      body,
      repository,
      sourceRef: `commit:${repository.id}:${body.sha}`,
    })
  }

  const stored = new Map(
    (
      await listRepositoryChangesBySourceRefs(
        tenantId,
        commits.map((commit) => commit.sourceRef)
      )
    ).map((change) => [change.sourceRef, change])
  )
  for (const { body, repository, sourceRef } of commits) {
    const change = stored.get(sourceRef)
    if (
      change?.invalidatedAt === null &&
      change.observedAt === BigInt(body.committedAt)
    )
      continue
    await writeCommit(tenantId, run.id, repository, body)
  }

  return {
    recorded: commits.length,
    error:
      commits.length < bodies.length
        ? getError('projects/repository-not-found')
        : null,
  }
}

export async function getAttribution(
  organizationId: string,
  query: AttributionQuery,
  readableProjectIds?: ReadonlySet<string>
): Promise<ServiceResult<Attribution>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant

  if (query.executionId) {
    const execution = await retrieveExecution(tenant.data.id, query.executionId)
    if (!execution) {
      return { data: null, error: getError('projects/execution-not-found') }
    }

    const run = await prisma.run.findFirst({
      where: { tenantId: tenant.data.id, id: execution.runId },
      select: { id: true, title: true },
    })

    const brief = execution.briefId
      ? await prisma.brief.findFirst({
          where: { tenantId: tenant.data.id, id: execution.briefId },
          select: { id: true, key: true, title: true },
        })
      : null

    const change = await prisma.repositoryChange.findFirst({
      where: {
        tenantId: tenant.data.id,
        executionId: query.executionId,
        source: 'execution-diff',
      },
      include: {
        changedPaths: {
          orderBy: { path: 'asc' },
        },
      },
    })

    const paths = change
      ? change.changedPaths.map((p) => ({
          path: p.path,
          status: p.status,
        }))
      : []

    const pathStrings = paths.map((p) => p.path)
    const commits: Array<{ sha: string; committedAt: number }> = []
    if (change && pathStrings.length > 0) {
      const commitPaths = await prisma.repositoryChangedPath.findMany({
        where: {
          tenantId: tenant.data.id,
          repositoryId: change.repositoryId,
          path: { in: pathStrings },
          change: {
            source: 'commit',
            runId: execution.runId,
            observedAt: { gte: change.observedAt },
          },
        },
        include: {
          change: true,
        },
        orderBy: {
          observedAt: 'asc',
        },
      })
      const seenShas = new Set<string>()
      for (const cPath of commitPaths) {
        const sha = cPath.change.headRevision
        if (sha && !seenShas.has(sha)) {
          seenShas.add(sha)
          commits.push({
            sha,
            committedAt: fromDbUnixSeconds(cPath.change.observedAt),
          })
        }
      }
    }

    return {
      data: {
        execution: {
          id: execution.id,
          role: execution.role,
          harnessKey: execution.harnessKey,
          modelKey: execution.modelKey,
          rawModelIdentifier: execution.rawModelIdentifier,
          reasoningEffort: execution.reasoningEffort,
          briefId: execution.briefId,
          runId: execution.runId,
          startedAt: nullableFromDbUnixSeconds(execution.startedAt),
          endedAt: nullableFromDbUnixSeconds(execution.finishedAt),
        },
        brief: brief
          ? { id: brief.id, key: brief.key, title: brief.title }
          : null,
        run: run ? { id: run.id, title: run.title } : null,
        change: change
          ? {
              id: change.id,
              repositoryId: change.repositoryId,
              baseRevision: change.baseRevision,
              headRevision: change.headRevision,
              observedAt: fromDbUnixSeconds(change.observedAt),
              truncated: change.truncated,
            }
          : null,
        truncated: change ? change.truncated : false,
        paths,
        commits,
      },
      error: null,
    }
  }

  // By path
  const limit = query.limit ?? 50
  const changedPaths = await prisma.repositoryChangedPath.findMany({
    where: {
      tenantId: tenant.data.id,
      repositoryId: query.repositoryId,
      path: query.path,
    },
    include: {
      change: true,
    },
    orderBy: {
      observedAt: 'desc',
    },
    take: limit,
  })

  const items: PathAttributionItem[] = []
  for (const cp of changedPaths) {
    if (cp.change.source === 'execution-diff') {
      const execution = cp.change.executionId
        ? await retrieveExecution(tenant.data.id, cp.change.executionId)
        : null
      const brief = execution?.briefId
        ? await prisma.brief.findFirst({
            where: { tenantId: tenant.data.id, id: execution.briefId },
            select: { id: true, key: true, title: true },
          })
        : null
      const runId = cp.change.runId ?? execution?.runId
      const run = runId
        ? await prisma.run.findFirst({
            where: { tenantId: tenant.data.id, id: runId },
            select: { id: true, title: true, projectId: true },
          })
        : null
      if (
        readableProjectIds !== undefined &&
        (!run?.projectId || !readableProjectIds.has(run.projectId))
      ) {
        continue
      }

      const commits: Array<{ sha: string; committedAt: number }> = []
      if (runId) {
        const commitPaths = await prisma.repositoryChangedPath.findMany({
          where: {
            tenantId: tenant.data.id,
            repositoryId: query.repositoryId,
            path: query.path,
            change: {
              source: 'commit',
              runId,
              observedAt: { gte: cp.change.observedAt },
            },
          },
          include: {
            change: true,
          },
          orderBy: {
            observedAt: 'asc',
          },
        })
        const seenShas = new Set<string>()
        for (const cPath of commitPaths) {
          const sha = cPath.change.headRevision
          if (sha && !seenShas.has(sha)) {
            seenShas.add(sha)
            commits.push({
              sha,
              committedAt: fromDbUnixSeconds(cPath.change.observedAt),
            })
          }
        }
      }

      items.push({
        kind: 'execution',
        observedAt: fromDbUnixSeconds(cp.change.observedAt),
        status: cp.status,
        path: cp.path,
        execution: execution
          ? {
              id: execution.id,
              role: execution.role,
              harnessKey: execution.harnessKey,
              modelKey: execution.modelKey,
              rawModelIdentifier: execution.rawModelIdentifier,
              reasoningEffort: execution.reasoningEffort,
              briefId: execution.briefId,
              runId: execution.runId,
              startedAt: nullableFromDbUnixSeconds(execution.startedAt),
              endedAt: nullableFromDbUnixSeconds(execution.finishedAt),
            }
          : undefined,
        brief: brief
          ? { id: brief.id, key: brief.key, title: brief.title }
          : null,
        run: run ? { id: run.id, title: run.title } : null,
        commits,
      })
    } else if (cp.change.source === 'commit') {
      const run = cp.change.runId
        ? await prisma.run.findFirst({
            where: { tenantId: tenant.data.id, id: cp.change.runId },
            select: { id: true, title: true, projectId: true },
          })
        : null
      if (
        readableProjectIds !== undefined &&
        (!run?.projectId || !readableProjectIds.has(run.projectId))
      ) {
        continue
      }

      items.push({
        kind: 'commit',
        observedAt: fromDbUnixSeconds(cp.change.observedAt),
        status: cp.status,
        path: cp.path,
        commit: {
          sha: cp.change.headRevision!,
          committedAt: fromDbUnixSeconds(cp.change.observedAt),
        },
        run: run ? { id: run.id, title: run.title } : null,
      })
    }
  }

  return { data: { items }, error: null }
}
