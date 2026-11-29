import { recordIssueActivity } from '../issues/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import type {
  ExternalIssue,
  GitHubConfigInput,
} from '@876/projects/external-work-items'
import {
  FORMAL_ISSUE_SCHEMA_VERSION,
  FORMAL_ISSUE_RENDERER_VERSION,
  type FormalIssueDocument,
} from '@876/projects/formal-issue'

const now = () => BigInt(nowUnixSeconds())

export const list = (tenantId: string, workItemId: string) =>
  prisma.externalWorkItemLink.findMany({
    where: { tenantId, workItemId },
    orderBy: { createdAt: 'asc' },
  })
export const get = (tenantId: string, workItemId: string, id: string) =>
  prisma.externalWorkItemLink.findFirst({ where: { tenantId, workItemId, id } })
export const getConnection = (tenantId: string, repositoryId: string) =>
  prisma.gitHubRepositoryConnection.findFirst({
    where: { tenantId, repositoryId },
    include: { installation: { select: { state: true } } },
  })
export const getInstallation = (tenantId: string, installationId: string) =>
  prisma.gitHubWorkspaceInstallation.findFirst({
    where: { tenantId, installationId },
  })
export async function registerInstallation(
  tenantId: string,
  installationId: string,
  account: { accountId: string; accountLogin: string }
) {
  await prisma.gitHubWorkspaceInstallation.createMany({
    data: [{ tenantId, installationId, ...account, createdAt: now() }],
    skipDuplicates: true,
  })
  const row = await prisma.gitHubWorkspaceInstallation.findUniqueOrThrow({
    where: { installationId },
  })
  if (row.tenantId !== tenantId)
    return getError('projects/github-repository-unauthorized')
  return row
}
export const getConfig = (tenantId: string, projectId: string) =>
  prisma.gitHubProjectConfig.findFirst({ where: { tenantId, projectId } })
export async function saveConfig(
  tenantId: string,
  projectId: string,
  input: GitHubConfigInput,
  actorUserId?: string
) {
  const { actorUserId: inputActorUserId, ...configFields } = input
  const resolvedActor = actorUserId ?? inputActorUserId
  return prisma.$transaction(async (tx) => {
    const previous = await tx.gitHubProjectConfig.findFirst({
      where: { tenantId, projectId },
    })
    const row = await tx.gitHubProjectConfig.upsert({
      where: { tenantId_projectId: { tenantId, projectId } },
      create: { tenantId, projectId, ...configFields, updatedAt: now() },
      update: { ...configFields, updatedAt: now() },
    })
    const prevAllowMerge = previous?.allowMergeFromProjects ?? false
    const prevRequireVerification =
      previous?.requireVerificationForMerge ?? false
    const nextAllowMerge = row.allowMergeFromProjects ?? false
    const nextRequireVerification = row.requireVerificationForMerge ?? false
    const mergeSettingsChanged =
      prevAllowMerge !== nextAllowMerge ||
      prevRequireVerification !== nextRequireVerification

    if (mergeSettingsChanged || resolvedActor) {
      await tx.activityEvent.create({
        data: {
          id: generateId('activityEvent'),
          tenantId,
          actorType: resolvedActor ? 'user' : 'system',
          actorId: resolvedActor ?? null,
          entityType: 'project',
          entityId: projectId,
          eventType: mergeSettingsChanged
            ? 'project.github_merge_settings_changed'
            : 'project.github_config_changed',
          metadata: {
            projectId,
            allowMergeFromProjects: nextAllowMerge,
            previousAllowMergeFromProjects: prevAllowMerge,
            requireVerificationForMerge: nextRequireVerification,
            previousRequireVerificationForMerge: prevRequireVerification,
          },
          createdAt: now(),
        },
      })
    }
    return row
  })
}
export async function saveConnection(
  tenantId: string,
  repositoryId: string,
  installationId: string,
  remoteId: string,
  name: string
) {
  return prisma.$transaction(async (tx) => {
    await tx.gitHubRepositoryConnection.createMany({
      data: [
        {
          tenantId,
          repositoryId,
          installationId,
          githubRepositoryId: remoteId,
          fullName: name,
          createdAt: now(),
          updatedAt: now(),
        },
      ],
      skipDuplicates: true,
    })
    const existing = await tx.gitHubRepositoryConnection.findFirst({
      where: { tenantId, repositoryId },
    })
    if (!existing || existing.githubRepositoryId !== remoteId)
      return getError('projects/github-publication-conflict')
    return tx.gitHubRepositoryConnection.update({
      where: { repositoryId, tenantId },
      data: {
        installationId,
        fullName: name,
        // An explicit reconnect through an active installation resumes provider writes.
        enabled: true,
        removedAt: null,
        updatedAt: now(),
      },
    })
  })
}

export async function reserve(
  tenantId: string,
  workItemId: string,
  repositoryId: string,
  document: FormalIssueDocument
) {
  await prisma.externalPublication.createMany({
    data: [
      {
        id: generateId('externalPublication'),
        token: generateId('externalPublication'),
        tenantId,
        workItemId,
        repositoryId,
        formalDocument: document,
        createdAt: now(),
        updatedAt: now(),
      },
    ],
    skipDuplicates: true,
  })
  return prisma.externalPublication.findUniqueOrThrow({
    where: {
      tenantId_workItemId_repositoryId: { tenantId, workItemId, repositoryId },
    },
  })
}
export async function claim(
  id: string,
  tenantId: string,
  document: FormalIssueDocument
) {
  const result = await prisma.externalPublication.updateMany({
    where: { id, tenantId, status: 'reserved' },
    data: { status: 'attempting', formalDocument: document, updatedAt: now() },
  })
  return result.count === 1
}
export const markRemote = (id: string, tenantId: string, number: number) =>
  prisma.externalPublication.update({
    where: { id, tenantId },
    data: {
      status: 'remote-created',
      remoteIssueNumber: number,
      updatedAt: now(),
    },
  })
export const releaseRejected = (id: string, tenantId: string) =>
  prisma.externalPublication.update({
    where: { id, tenantId },
    data: { status: 'reserved', updatedAt: now() },
  })

function remoteSnapshot(remote: ExternalIssue) {
  return {
    externalId: remote.externalId,
    externalNumber: remote.number,
    externalNodeId: remote.nodeId,
    url: remote.url,
    repositoryName: remote.repository,
    titleSnapshot: remote.title,
    externalType: remote.type,
    externalState: remote.state,
    externalUpdatedAt: BigInt(remote.updatedAt),
    lastSyncedAt: now(),
    availability: 'available',
    updatedAt: now(),
  }
}

async function event(
  tx: Prisma.TransactionClient,
  tenantId: string,
  workItemId: string,
  actorUserId: string | undefined,
  type: string,
  value: unknown,
  previous?: unknown
) {
  await recordIssueActivity(tx, {
    id: generateId('issueEvent'),
    tenantId,
    issueId: workItemId,
    actorUserId: actorUserId ?? null,
    type,
    toValue: JSON.stringify(value),
    fromValue: previous === undefined ? null : JSON.stringify(previous),
    createdAt: now(),
  })
}

export async function attach(input: {
  tenantId: string
  workItemId: string
  repositoryId: string
  remote: ExternalIssue
  origin: string
  actorUserId?: string
  publicationId?: string
  token?: string
  document?: FormalIssueDocument
  bodyHash?: string
}) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.externalWorkItemLink.findUnique({
        where: {
          tenantId_provider_externalId: {
            tenantId: input.tenantId,
            provider: 'github',
            externalId: input.remote.externalId,
          },
        },
      })
      if (existing) {
        if (
          existing.workItemId !== input.workItemId ||
          existing.repositoryId !== input.repositoryId
        )
          return getError('projects/github-external-issue-already-linked')
        return existing
      }
      const row = await tx.externalWorkItemLink.create({
        data: {
          id: generateId('externalWorkItem'),
          tenantId: input.tenantId,
          workItemId: input.workItemId,
          provider: 'github',
          kind: 'issue',
          repositoryId: input.repositoryId,
          ...remoteSnapshot(input.remote),
          metadata: {
            externalTypeId: input.remote.typeId,
            schemaVersion: FORMAL_ISSUE_SCHEMA_VERSION,
            rendererVersion: FORMAL_ISSUE_RENDERER_VERSION,
          },
          origin: input.origin,
          publicationToken: input.token ?? null,
          renderedBodyHash: input.bodyHash ?? null,
          ...(input.document ? { formalDocument: input.document } : {}),
          createdAt: now(),
        },
      })
      if (input.publicationId)
        await tx.externalPublication.update({
          where: { id: input.publicationId, tenantId: input.tenantId },
          data: {
            status: 'linked',
            remoteIssueNumber: input.remote.number,
            updatedAt: now(),
          },
        })
      await event(
        tx,
        input.tenantId,
        input.workItemId,
        input.actorUserId,
        input.origin === 'published-by-projects'
          ? 'github-issue-published'
          : 'github-issue-linked',
        {
          provider: 'github',
          repository: input.remote.repository,
          number: input.remote.number,
          id: row.id,
          metadata: {
            externalTypeId: input.remote.typeId,
            schemaVersion: FORMAL_ISSUE_SCHEMA_VERSION,
            rendererVersion: FORMAL_ISSUE_RENDERER_VERSION,
          },
          origin: input.origin,
        }
      )
      return row
    })
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const linked = await prisma.externalWorkItemLink.findFirst({
        where: {
          tenantId: input.tenantId,
          workItemId: input.workItemId,
          repositoryId: input.repositoryId,
          externalId: input.remote.externalId,
        },
      })
      if (linked) return linked
      return getError('projects/github-external-issue-already-linked')
    }
    throw error
  }
}

export async function updateSnapshot(
  tenantId: string,
  workItemId: string,
  id: string,
  remote: ExternalIssue,
  actorUserId?: string,
  content?: { document: FormalIssueDocument; hash: string }
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_external_work_item_links WHERE id = ${id} AND tenant_id = ${tenantId} AND work_item_id = ${workItemId} FOR UPDATE`
    const old = await tx.externalWorkItemLink.findFirst({
      where: { tenantId, workItemId, id },
    })
    if (!old) return getError('projects/external-work-item-not-found')
    if (old.externalId !== remote.externalId)
      return getError('projects/github-publication-conflict')
    if (!content && Number(old.externalUpdatedAt) > remote.updatedAt) return old
    const row = await tx.externalWorkItemLink.update({
      where: { id, tenantId, workItemId },
      data: {
        ...remoteSnapshot(remote),
        metadata: {
          ...(old.metadata &&
          typeof old.metadata === 'object' &&
          !Array.isArray(old.metadata)
            ? old.metadata
            : {}),
          externalTypeId: remote.typeId,
        },
        ...(content
          ? { formalDocument: content.document, renderedBodyHash: content.hash }
          : {}),
      },
    })
    const changed =
      old.titleSnapshot !== remote.title ||
      old.externalState !== remote.state ||
      old.externalType !== remote.type ||
      Number(old.externalUpdatedAt) !== remote.updatedAt ||
      old.availability !== 'available'
    if (content || changed)
      await event(
        tx,
        tenantId,
        workItemId,
        actorUserId,
        content
          ? 'github-issue-updated'
          : old.externalState !== remote.state
            ? `github-issue-${remote.state === 'closed' ? 'closed-remotely' : 'reopened-remotely'}`
            : 'github-issue-refreshed',
        {
          repository: remote.repository,
          number: remote.number,
          state: remote.state,
          title: remote.title,
          type: remote.type,
        },
        {
          state: old.externalState,
          title: old.titleSnapshot,
          type: old.externalType,
        }
      )
    return row
  })
}
export const markUnavailable = (tenantId: string, id: string) =>
  prisma.externalWorkItemLink.update({
    where: { id, tenantId },
    data: { availability: 'unavailable', lastSyncedAt: now() },
  })
export async function unlink(
  tenantId: string,
  workItemId: string,
  id: string,
  actorUserId?: string
) {
  return prisma.$transaction(async (tx) => {
    const row = await tx.externalWorkItemLink.findFirst({
      where: { tenantId, workItemId, id },
    })
    if (!row) return getError('projects/external-work-item-not-found')
    await tx.externalWorkItemLink.delete({
      where: { id, tenantId, workItemId },
    })
    // Keep the reservation: re-publishing can recover the same remote identity.
    await event(
      tx,
      tenantId,
      workItemId,
      actorUserId,
      'github-issue-unlinked',
      {
        provider: row.provider,
        repository: row.repositoryName,
        number: row.externalNumber,
      }
    )
  })
}
export const findWebhookLinks = (
  installationId: string,
  githubRepositoryId: string,
  externalId: string
) =>
  prisma.gitHubRepositoryConnection
    .findMany({ where: { installationId, githubRepositoryId } })
    .then(async (connections) => {
      const results = await Promise.all(
        connections.map((connection) =>
          prisma.externalWorkItemLink.findFirst({
            where: {
              tenantId: connection.tenantId,
              repositoryId: connection.repositoryId,
              externalId,
              provider: 'github',
            },
          })
        )
      )
      return results.filter((row) => row !== null)
    })

export const findLinkByExternalId = (
  tenantId: string,
  externalId: string,
  provider = 'github'
) =>
  prisma.externalWorkItemLink.findFirst({
    where: { tenantId, externalId, provider },
  })

export const updateSyncState = (
  id: string,
  tenantId: string,
  data: {
    lastInboundHash?: string | null
    lastOutboundHash?: string | null
    titleSnapshot?: string
    conflictAt?: bigint | null
    syncDirection?: string
    availability?: string
    lastSyncedAt?: bigint
  }
) =>
  prisma.externalWorkItemLink.update({
    where: { id, tenantId },
    data: {
      ...data,
      updatedAt: now(),
    },
  })

export const createCommentLink = (data: {
  id: string
  tenantId: string
  commentId: string
  githubCommentId: string
  bodyHash: string
}) =>
  prisma.externalCommentLink.create({
    data: {
      ...data,
      createdAt: now(),
      updatedAt: now(),
    },
  })

export const updateCommentLinkHash = (
  tenantId: string,
  id: string,
  bodyHash: string
) =>
  prisma.externalCommentLink.updateMany({
    where: { id, tenantId },
    data: { bodyHash, updatedAt: now() },
  })

export const findCommentLinkByGithubId = (
  tenantId: string,
  githubCommentId: string
) =>
  prisma.externalCommentLink.findFirst({
    where: { tenantId, githubCommentId },
  })

export const findCommentLinkByCommentId = (
  tenantId: string,
  commentId: string
) =>
  prisma.externalCommentLink.findFirst({
    where: { tenantId, commentId },
  })

export const deleteCommentLink = (tenantId: string, commentId: string) =>
  prisma.externalCommentLink.deleteMany({
    where: { tenantId, commentId },
  })
