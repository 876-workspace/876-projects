import { createHash } from 'node:crypto'
import { prisma } from '../../db/index.js'
import { getError, isProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../providers/github/github-issues.js'
import type {
  ExternalIssue,
  ExternalIssueProvider,
} from '../../types/external-issue-provider.js'
import { resolveUserByGitHubId } from '../code/index.js'
import * as labels from '../labels/index.js'
import * as repository from './external-work-items.repository.js'
import { refreshLinkedIssuesFromWebhook } from './github-issue-webhook.js'

const log = getLogger('github-issue-sync')

export const SYNC_HIDDEN_MARKER_PREFIX = '<!-- 876-sync:'
export const UNTRUSTED_EXTERNAL_ACTOR_TYPE = 'untrusted-external'

export function computeBodyHash(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

export function stripSyncMarker(body: string | null | undefined): string {
  if (!body) return ''
  return body
    .replace(/(?:\r?\n\r?\n)?<!--\s*876-sync:[\s\S]*?-->/g, '')
    .replace(/<!--\s*876-sync:[\s\S]*?-->/g, '')
    .trimEnd()
}

export function extractSyncMarker(body: string | null | undefined): string | null {
  if (!body) return null
  const idx = body.indexOf(SYNC_HIDDEN_MARKER_PREFIX)
  if (idx === -1) return null
  const endIdx = body.indexOf('-->', idx)
  if (endIdx === -1) return null
  return body.slice(idx + SYNC_HIDDEN_MARKER_PREFIX.length, endIdx).trim()
}

export function appendSyncMarker(body: string, hash: string): string {
  const stripped = stripSyncMarker(body)
  return stripped.length > 0
    ? `${stripped}\n\n${SYNC_HIDDEN_MARKER_PREFIX} ${hash} -->`
    : `${SYNC_HIDDEN_MARKER_PREFIX} ${hash} -->`
}

export function delimitUntrustedExternal(text: string): string {
  return `<<<untrusted-external>>>\n${text}\n<<<end-untrusted-external>>>`
}

/**
 * Resolves repository sync policy for a given link.
 * Returns 'off' | 'inbound' | 'two-way' and statusMappingEnabled.
 */
export async function getRepositorySyncConfig(
  tenantId: string,
  projectId: string | null,
  repositoryId: string | null
): Promise<{
  policy: 'off' | 'inbound' | 'two-way'
  statusMappingEnabled: boolean
  statusMappings: Record<string, string>
}> {
  if (!projectId || !repositoryId) {
    return { policy: 'off', statusMappingEnabled: false, statusMappings: {} }
  }
  const config = await repository.getConfig(tenantId, projectId)
  if (!config) {
    return { policy: 'off', statusMappingEnabled: false, statusMappings: {} }
  }

  const syncPolicies = (config.syncPolicies ?? {}) as Record<string, unknown>
  const entry = syncPolicies[repositoryId]
  let policy: 'off' | 'inbound' | 'two-way' = 'off'
  let statusMappingEnabled = false
  let statusMappings = (config.statusMappings ?? {}) as Record<string, string>

  if (typeof entry === 'string') {
    if (['off', 'inbound', 'two-way'].includes(entry)) {
      policy = entry as 'off' | 'inbound' | 'two-way'
    }
  } else if (typeof entry === 'object' && entry !== null) {
    const e = entry as Record<string, unknown>
    if (
      typeof e.policy === 'string' &&
      ['off', 'inbound', 'two-way'].includes(e.policy)
    ) {
      policy = e.policy as 'off' | 'inbound' | 'two-way'
    }
    if (e.statusMappingEnabled === true) {
      statusMappingEnabled = true
    }
    if (e.statusMappings && typeof e.statusMappings === 'object') {
      statusMappings = { ...statusMappings, ...(e.statusMappings as Record<string, string>) }
    }
  }

  // Finding 4: Only an explicit statusMappingEnabled: true may enable it.
  if ((config as any).statusMappingEnabled === true) {
    statusMappingEnabled = true
  }

  return { policy, statusMappingEnabled, statusMappings }
}

/**
 * Handles inbound issues webhook event for synced repositories.
 */
export async function syncIssueInbound(
  installationId: string,
  githubRepositoryId: string,
  externalId: string,
  _action?: string
) {
  const links = await repository.findWebhookLinks(
    installationId,
    githubRepositoryId,
    externalId
  )

  for (const link of links) {
    if (!link.repositoryId || link.externalNumber === null) continue

    const connection = await repository.getConnection(
      link.tenantId,
      link.repositoryId
    )
    if (!connection) continue

    const internalIssue = await prisma.issue.findUnique({
      where: {
        tenantId_id: {
          tenantId: link.tenantId,
          id: link.workItemId,
        },
      },
      include: { workflowState: true },
    })
    if (!internalIssue) continue

    const syncConfig = await getRepositorySyncConfig(
      link.tenantId,
      internalIssue.projectId,
      link.repositoryId
    )

    // Only repositories with sync on (inbound or two-way) fetch body and sync fields
    if (syncConfig.policy === 'off') {
      // Fallback: metadata snapshot only, without importing body or discussions
      try {
        const provider = await createGitHubIssueProvider(connection)
        const remote = await provider.getIssue(link.externalNumber)
        await repository.updateSnapshot(
          link.tenantId,
          link.workItemId,
          link.id,
          remote
        )
      } catch (err) {
        if (
          err instanceof GitHubProviderError &&
          err.code === 'projects/github-issue-not-found'
        ) {
          await repository.markUnavailable(link.tenantId, link.id)
          continue
        }
        throw err
      }
      continue
    }

    let remote: ExternalIssue
    let provider: ExternalIssueProvider
    try {
      provider = await createGitHubIssueProvider(connection)
      remote = await provider.getIssue(link.externalNumber)
    } catch (err) {
      if (
        err instanceof GitHubProviderError &&
        err.code === 'projects/github-issue-not-found'
      ) {
        // Provider deletion never hard-deletes; mark availability
        await repository.markUnavailable(link.tenantId, link.id)
        continue
      }
      throw err
    }

    // Loop prevention: check body hash and hidden marker
    const cleanBody = stripSyncMarker(remote.body)
    const inboundHash = computeBodyHash(`${remote.title}\n${cleanBody}`)
    const marker = extractSyncMarker(remote.body)

    const isEcho = Boolean(
      link.lastOutboundHash &&
        (link.lastOutboundHash === inboundHash ||
          (marker !== null &&
            marker === inboundHash &&
            link.lastOutboundHash === marker))
    )

    if (isEcho) {
      log.info(
        { linkId: link.id, externalNumber: remote.number },
        'Echo of outbound write detected; skipping inbound apply.'
      )
      await repository.updateSyncState(link.id, link.tenantId, {
        lastInboundHash: inboundHash,
        lastSyncedAt: toDbUnixSeconds(nowUnixSeconds()),
      })
      continue
    }

    const now = nowUnixSeconds()
    const nowDb = toDbUnixSeconds(now)
    const remoteUpdatedAt = remote.updatedAt
    const internalUpdatedAt = Number(internalIssue.updatedAt)
    const lastSyncedAt = Number(link.lastSyncedAt)

    // Query recent internal issue events since last sync to determine which fields
    // were modified internally.
    const recentEvents =
      (lastSyncedAt > 0
        ? await prisma.issueEvent.findMany({
            where: {
              tenantId: link.tenantId,
              issueId: internalIssue.id,
              createdAt: { gt: BigInt(lastSyncedAt) },
            },
            orderBy: { createdAt: 'desc' },
          })
        : []) ?? []

    // Limitation note for Finding 5:
    // The GitHub REST and webhook APIs only provide a single issue-level updated_at timestamp (remote.updatedAt).
    // They do not provide per-field mutation timestamps. All remote fields therefore share remote.updatedAt
    // for last-writer-wins comparison. Internal mutations track per-field timestamps via projects_issue_events.

    const remoteModifiedSinceSync =
      lastSyncedAt > 0 && remoteUpdatedAt > lastSyncedAt

    // --- Per-field Title Resolution ---
    const titleMatch = remote.title === internalIssue.title
    const internalTitleEvent = recentEvents.find(
      (e) => e.type === 'title-changed' || e.type === 'title'
    )
    const internalTitleModified =
      recentEvents.length > 0
        ? Boolean(internalTitleEvent)
        : internalUpdatedAt > lastSyncedAt
    const internalTitleTime = internalTitleEvent
      ? Number(internalTitleEvent.createdAt)
      : internalUpdatedAt

    // Did remote edit title?
    const remoteTitleUnchanged =
      Boolean(link.titleSnapshot && remote.title === link.titleSnapshot) ||
      Boolean(
        internalTitleEvent?.fromValue &&
          remote.title === internalTitleEvent.fromValue
      )

    let titleConflict = false
    let titleToApply = internalIssue.title

    if (titleMatch) {
      titleToApply = internalIssue.title
    } else if (!internalTitleModified) {
      // Internal did not edit title; remote wins
      titleToApply = remote.title
    } else if (!remoteModifiedSinceSync || remoteTitleUnchanged) {
      // Remote did not edit title; internal wins
      titleToApply = internalIssue.title
    } else {
      // Both sides modified title with differing values -> conflict
      titleConflict = true
      titleToApply =
        remoteUpdatedAt >= internalTitleTime ? remote.title : internalIssue.title
    }

    // --- Per-field Description Resolution ---
    const internalDescription = internalIssue.description ?? ''
    const descMatch = cleanBody === internalDescription
    const internalDescEvent = recentEvents.find(
      (e) => e.type === 'description-changed' || e.type === 'description'
    )
    const internalDescModified =
      recentEvents.length > 0
        ? Boolean(internalDescEvent)
        : internalUpdatedAt > lastSyncedAt
    const internalDescTime = internalDescEvent
      ? Number(internalDescEvent.createdAt)
      : internalUpdatedAt

    // Did remote edit description?
    const remoteDescUnchanged =
      internalDescEvent?.fromValue !== undefined &&
      internalDescEvent?.fromValue !== null &&
      cleanBody === internalDescEvent.fromValue

    let descConflict = false
    let descriptionToApply = internalDescription

    if (descMatch) {
      descriptionToApply = internalDescription
    } else if (!internalDescModified) {
      // Internal did not edit description; remote wins
      descriptionToApply = cleanBody
    } else if (!remoteModifiedSinceSync || remoteDescUnchanged) {
      // Remote did not edit description; internal wins
      descriptionToApply = internalDescription
    } else {
      // Both sides modified description with differing values -> conflict
      descConflict = true
      descriptionToApply =
        remoteUpdatedAt >= internalDescTime ? cleanBody : internalDescription
    }

    // Do not record a conflict when values match; record conflict only when values differ and both sides edited
    const isConflict = titleConflict || descConflict
    const conflictAt = isConflict ? nowDb : null

    if (isConflict) {
      log.warn(
        { linkId: link.id, workItemId: link.workItemId },
        'Sync conflict detected; recording conflictAt.'
      )
      const notifyUser =
        internalIssue.assigneeUserId ?? internalIssue.creatorUserId
      if (notifyUser) {
        try {
          await prisma.notification.create({
            data: {
              id: generateId('notification'),
              tenantId: link.tenantId,
              userId: notifyUser,
              kind: 'github_sync_conflict',
              title: `GitHub sync conflict detected on ${internalIssue.identifier}`,
              subjectType: 'issue',
              subjectId: internalIssue.id,
              createdAt: nowDb,
            },
          })
        } catch {
          // notification failure does not stop sync
        }
      }
    }

    // Status mapping: closure never completes an Issue unless status mapping is explicitly enabled
    let nextStatus = internalIssue.status
    let nextWorkflowStateId = internalIssue.workflowStateId

    if (syncConfig.statusMappingEnabled) {
      const mapped = syncConfig.statusMappings[remote.state]
      if (mapped) {
        const state = await prisma.workflowState.findFirst({
          where: { tenantId: link.tenantId, key: mapped, archivedAt: null },
        })
        if (state) {
          nextStatus = state.key
          nextWorkflowStateId = state.id
        }
      }
    }

    // Finding 7: Assignee mapping - if remote has no assignee or unmapped, clear internal assignee
    let nextAssigneeUserId: string | null = null
    const remoteAssignee =
      remote.assignee ??
      (remote.assignees && remote.assignees.length > 0
        ? remote.assignees[0]
        : null)

    if (remoteAssignee) {
      const resolved = await resolveUserByGitHubId(
        link.tenantId,
        remoteAssignee.id
      )
      if (resolved) {
        nextAssigneeUserId = resolved
      }
    }

    // Finding 7: Priority and non-priority label mapping
    let nextPriority = internalIssue.priority
    const nonPriorityLabels: string[] = []

    for (const label of remote.labels) {
      const lower = label.toLowerCase()
      if (lower.startsWith('priority:')) {
        const p = lower.slice('priority:'.length).trim()
        if (['urgent', 'high', 'medium', 'low'].includes(p)) {
          nextPriority = p
        }
      } else {
        nonPriorityLabels.push(label)
      }
    }

    // Reconcile non-priority labels on internal Issue
    const existingIssueLabels =
      (await prisma.issueLabel.findMany({
        where: { issueId: internalIssue.id },
        include: { label: true },
      })) ?? []

    const existingLabelMap = new Map(
      existingIssueLabels.map((il) => [il.label.name.toLowerCase(), il.label])
    )
    const remoteLabelSet = new Set(
      nonPriorityLabels.map((l) => l.toLowerCase())
    )

    // Remove existing labels that are no longer on remote
    for (const [name, label] of existingLabelMap) {
      if (!remoteLabelSet.has(name)) {
        await prisma.issueLabel.deleteMany({
          where: { issueId: internalIssue.id, labelId: label.id },
        })
        await prisma.issueEvent.create({
          data: {
            id: generateId('issueEvent'),
            tenantId: link.tenantId,
            issueId: internalIssue.id,
            actorType: 'integration',
            actorId: 'github',
            type: 'unlabeled',
            fromValue: label.id,
            toValue: null,
            metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
            createdAt: nowDb,
          },
        })
      }
    }

    // Add new labels from remote
    for (const remoteLabelName of nonPriorityLabels) {
      if (!existingLabelMap.has(remoteLabelName.toLowerCase())) {
        const resolvedLabel = await labels.resolveLabel(
          link.tenantId,
          remoteLabelName
        )
        await prisma.issueLabel.create({
          data: {
            issueId: internalIssue.id,
            labelId: resolvedLabel.id,
          },
        })
        await prisma.issueEvent.create({
          data: {
            id: generateId('issueEvent'),
            tenantId: link.tenantId,
            issueId: internalIssue.id,
            actorType: 'integration',
            actorId: 'github',
            type: 'labeled',
            fromValue: null,
            toValue: resolvedLabel.id,
            metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
            createdAt: nowDb,
          },
        })
      }
    }

    // Finding 8: Sub-issue mapping: only use structured provider parent data,
    // and require the parent issue to be in the same tenant and Project.
    let nextParentIssueId = internalIssue.parentIssueId
    const remoteParentNumber = remote.parent?.number ?? null

    if (remoteParentNumber && link.repositoryId) {
      const parentLink = await prisma.externalWorkItemLink.findFirst({
        where: {
          tenantId: link.tenantId,
          repositoryId: link.repositoryId,
          externalNumber: remoteParentNumber,
          provider: 'github',
        },
      })
      if (parentLink) {
        const parentIssue = await prisma.issue.findFirst({
          where: {
            id: parentLink.workItemId,
            tenantId: link.tenantId,
          },
          select: { id: true, projectId: true },
        })
        if (parentIssue && parentIssue.projectId === internalIssue.projectId) {
          nextParentIssueId = parentIssue.id
        }
      }
    }

    // Apply updates to internal Issue (scoped with tenantId, bump revision)
    await prisma.issue.update({
      where: {
        tenantId_id: {
          tenantId: link.tenantId,
          id: internalIssue.id,
        },
      },
      data: {
        title: titleToApply,
        description: descriptionToApply,
        status: nextStatus,
        workflowStateId: nextWorkflowStateId,
        assigneeUserId: nextAssigneeUserId,
        priority: nextPriority,
        parentIssueId: nextParentIssueId,
        revision: { increment: 1 },
        updatedAt: nowDb,
      },
    })

    // Finding 9: Emit activity events for changes with integration actor and provenance metadata
    if (titleToApply !== internalIssue.title) {
      await prisma.issueEvent.create({
        data: {
          id: generateId('issueEvent'),
          tenantId: link.tenantId,
          issueId: internalIssue.id,
          actorType: 'integration',
          actorId: 'github',
          type: 'title-changed',
          fromValue: internalIssue.title,
          toValue: titleToApply,
          metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
          createdAt: nowDb,
        },
      })
    }

    if (descriptionToApply !== internalIssue.description) {
      await prisma.issueEvent.create({
        data: {
          id: generateId('issueEvent'),
          tenantId: link.tenantId,
          issueId: internalIssue.id,
          actorType: 'integration',
          actorId: 'github',
          type: 'description-changed',
          fromValue: null,
          toValue: null,
          metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
          createdAt: nowDb,
        },
      })
    }

    if (nextStatus !== internalIssue.status) {
      await prisma.issueEvent.create({
        data: {
          id: generateId('issueEvent'),
          tenantId: link.tenantId,
          issueId: internalIssue.id,
          actorType: 'integration',
          actorId: 'github',
          type: 'status-changed',
          fromValue: internalIssue.status,
          toValue: nextStatus,
          metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
          createdAt: nowDb,
        },
      })
    }

    if (nextPriority !== internalIssue.priority) {
      await prisma.issueEvent.create({
        data: {
          id: generateId('issueEvent'),
          tenantId: link.tenantId,
          issueId: internalIssue.id,
          actorType: 'integration',
          actorId: 'github',
          type: 'priority-changed',
          fromValue: internalIssue.priority,
          toValue: nextPriority,
          metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
          createdAt: nowDb,
        },
      })
    }

    if (nextAssigneeUserId !== internalIssue.assigneeUserId) {
      await prisma.issueEvent.create({
        data: {
          id: generateId('issueEvent'),
          tenantId: link.tenantId,
          issueId: internalIssue.id,
          actorType: 'integration',
          actorId: 'github',
          type: nextAssigneeUserId ? 'assigned' : 'unassigned',
          fromValue: internalIssue.assigneeUserId ?? null,
          toValue: nextAssigneeUserId ?? null,
          metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
          createdAt: nowDb,
        },
      })
    }

    if (nextParentIssueId !== internalIssue.parentIssueId) {
      await prisma.issueEvent.create({
        data: {
          id: generateId('issueEvent'),
          tenantId: link.tenantId,
          issueId: internalIssue.id,
          actorType: 'integration',
          actorId: 'github',
          type: 'parent-changed',
          fromValue: internalIssue.parentIssueId ?? null,
          toValue: nextParentIssueId ?? null,
          metadata: { provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE },
          createdAt: nowDb,
        },
      })
    }

    // Update ExternalWorkItemLink
    await repository.updateSnapshot(
      link.tenantId,
      link.workItemId,
      link.id,
      remote
    )
    await repository.updateSyncState(link.id, link.tenantId, {
      lastInboundHash: inboundHash,
      conflictAt,
      lastSyncedAt: nowDb,
    })
  }
}

/**
 * Handles inbound issue_comment webhook event for synced repositories.
 */
export async function syncCommentInbound(
  installationId: string,
  githubRepositoryId: string,
  externalIssueId: string,
  commentPayload: {
    action: string
    commentId?: string
    issueNumber?: number
  }
) {
  const links = await repository.findWebhookLinks(
    installationId,
    githubRepositoryId,
    externalIssueId
  )

  for (const link of links) {
    if (!link.repositoryId || link.externalNumber === null) continue

    const connection = await repository.getConnection(
      link.tenantId,
      link.repositoryId
    )
    if (!connection) continue

    const internalIssue = await prisma.issue.findUnique({
      where: {
        tenantId_id: {
          tenantId: link.tenantId,
          id: link.workItemId,
        },
      },
    })
    if (!internalIssue) continue

    const syncConfig = await getRepositorySyncConfig(
      link.tenantId,
      internalIssue.projectId,
      link.repositoryId
    )

    // Comments are only synced if sync is on (inbound or two-way)
    if (syncConfig.policy === 'off') {
      log.info(
        { repoId: link.repositoryId },
        'Issue comment ignored because sync is off.'
      )
      continue
    }

    if (!commentPayload.commentId) continue

    // Handle provider deletion: never hard-delete, mark deletedAt
    if (commentPayload.action === 'deleted') {
      const commentLink = await repository.findCommentLinkByGithubId(
        link.tenantId,
        commentPayload.commentId
      )
      if (commentLink) {
        await prisma.comment.updateMany({
          where: { id: commentLink.commentId, tenantId: link.tenantId },
          data: {
            deletedAt: toDbUnixSeconds(nowUnixSeconds()),
            updatedAt: toDbUnixSeconds(nowUnixSeconds()),
          },
        })
      }
      continue
    }

    // Fetch comment body from provider at processing time
    const provider = await createGitHubIssueProvider(connection)
    if (!provider.getIssueComment) continue

    let remoteComment
    try {
      remoteComment = await provider.getIssueComment(commentPayload.commentId)
    } catch (err) {
      if (
        err instanceof GitHubProviderError &&
        err.code === 'projects/github-issue-not-found'
      ) {
        continue
      }
      throw err
    }

    const cleanCommentBody = stripSyncMarker(remoteComment.body)
    const bodyHash = computeBodyHash(cleanCommentBody)
    const marker = extractSyncMarker(remoteComment.body)

    // Check for loop echo:
    // Finding 1 & Finding 10: Echo detection compares marker against hash of clean body.
    // If webhook arrives before createCommentLink, a body carrying a valid marker whose
    // hash matches its body is recognized as an echo even with no link yet.
    const existingCommentLink = await repository.findCommentLinkByGithubId(
      link.tenantId,
      remoteComment.id
    )

    const isCommentEcho = Boolean(
      (existingCommentLink &&
        (existingCommentLink.bodyHash === bodyHash ||
          (marker !== null &&
            marker === bodyHash &&
            existingCommentLink.bodyHash === marker))) ||
      (!existingCommentLink && marker !== null && marker === bodyHash)
    )

    if (isCommentEcho) {
      log.info({ commentId: remoteComment.id }, 'Comment echo ignored.')
      continue
    }

    // Map author
    let authorUserId: string | null = null
    if (remoteComment.authorGithubUserId) {
      authorUserId = await resolveUserByGitHubId(
        link.tenantId,
        remoteComment.authorGithubUserId
      )
    }

    const nowDb = toDbUnixSeconds(nowUnixSeconds())

    if (existingCommentLink) {
      // Edit existing comment
      await prisma.comment.updateMany({
        where: { id: existingCommentLink.commentId, tenantId: link.tenantId },
        data: {
          body: cleanCommentBody,
          updatedAt: nowDb,
        },
      })
      await prisma.externalCommentLink.updateMany({
        where: { id: existingCommentLink.id, tenantId: link.tenantId },
        data: {
          bodyHash,
          updatedAt: nowDb,
        },
      })
    } else {
      // Create new comment with untrusted-external provenance
      const commentId = generateId('comment')
      await prisma.comment.create({
        data: {
          id: commentId,
          tenantId: link.tenantId,
          issueId: internalIssue.id,
          authorUserId,
          actorType: UNTRUSTED_EXTERNAL_ACTOR_TYPE,
          body: cleanCommentBody,
          contentFormat: 'markdown',
          createdAt: toDbUnixSeconds(remoteComment.createdAt),
          updatedAt: nowDb,
        },
      })
      await repository.createCommentLink({
        id: generateId('externalComment'),
        tenantId: link.tenantId,
        commentId,
        githubCommentId: remoteComment.id,
        bodyHash,
      })
    }
  }
}

/**
 * Handles outbound comment creation to GitHub.
 * Rules:
 * - Sync policy must be two-way
 * - Agent and internal comments never go out by default
 * - Human comments require a GitHubUserLink
 */
export async function syncCommentOutbound(
  tenantId: string,
  commentId: string
): Promise<{ published: boolean; reason?: string }> {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId, tenantId },
    include: { issue: true },
  })
  if (!comment || comment.deletedAt !== null) {
    return { published: false, reason: 'Comment not found or deleted' }
  }

  // Agent and internal comments never go out by default
  if (
    comment.actorType === 'agent' ||
    comment.actorType === UNTRUSTED_EXTERNAL_ACTOR_TYPE ||
    !comment.clientVisible
  ) {
    return {
      published: false,
      reason: 'Agent or internal comment excluded from outbound sync',
    }
  }

  // Human comment needs a authorUserId
  if (!comment.authorUserId) {
    return {
      published: false,
      reason: 'Anonymous comment excluded from outbound sync',
    }
  }

  // Human comment needs a GitHubUserLink
  const userLink = await prisma.gitHubUserLink.findFirst({
    where: { tenantId, userId: comment.authorUserId },
  })
  if (!userLink) {
    return {
      published: false,
      reason: 'Author has no GitHubUserLink',
    }
  }

  // Find linked external issue
  const link = await prisma.externalWorkItemLink.findFirst({
    where: {
      tenantId,
      workItemId: comment.issueId,
      provider: 'github',
      availability: 'available',
    },
  })
  if (!link || !link.repositoryId || link.externalNumber === null) {
    return { published: false, reason: 'No active GitHub issue link' }
  }

  // Check repo sync policy: must be two-way
  const syncConfig = await getRepositorySyncConfig(
    tenantId,
    comment.issue.projectId,
    link.repositoryId
  )
  if (syncConfig.policy !== 'two-way') {
    return { published: false, reason: 'Repository sync policy is not two-way' }
  }

  const connection = await repository.getConnection(tenantId, link.repositoryId)
  if (!connection) {
    return { published: false, reason: 'Connection not found' }
  }

  const provider = await createGitHubIssueProvider(connection)

  const cleanBody = stripSyncMarker(comment.body)
  const hash = computeBodyHash(cleanBody)
  const bodyWithMarker = appendSyncMarker(cleanBody, hash)

  const existingCommentLink = await repository.findCommentLinkByCommentId(
    tenantId,
    commentId
  )
  if (existingCommentLink) {
    if (provider.updateIssueComment) {
      await provider.updateIssueComment(
        existingCommentLink.githubCommentId,
        bodyWithMarker
      )
      await prisma.externalCommentLink.update({
        where: { id: existingCommentLink.id },
        data: {
          bodyHash: hash,
          updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        },
      })
      return { published: true }
    }
    return { published: false, reason: 'Provider comment update unavailable' }
  }

  if (!provider.createIssueComment) {
    return { published: false, reason: 'Provider comment creation unavailable' }
  }

  const remote = await provider.createIssueComment(
    link.externalNumber,
    bodyWithMarker
  )

  await repository.createCommentLink({
    id: generateId('externalComment'),
    tenantId,
    commentId,
    githubCommentId: remote.id,
    bodyHash: hash,
  })

  return { published: true }
}

/**
 * Handles outbound issue update to GitHub.
 * Rules:
 * - Sync policy must be two-way
 * - Loops prevented by hash and hidden marker
 */
export async function syncIssueOutbound(
  tenantId: string,
  issueId: string
): Promise<{ synced: boolean; reason?: string }> {
  const issue = await prisma.issue.findUnique({
    where: { tenantId_id: { tenantId, id: issueId } },
  })
  if (!issue || Boolean(issue.deletedAt)) {
    return { synced: false, reason: 'Issue not found or deleted' }
  }

  const link = await prisma.externalWorkItemLink.findFirst({
    where: {
      tenantId,
      workItemId: issueId,
      provider: 'github',
      availability: 'available',
    },
  })
  if (!link || !link.repositoryId || link.externalNumber === null) {
    return { synced: false, reason: 'No active GitHub issue link' }
  }

  const syncConfig = await getRepositorySyncConfig(
    tenantId,
    issue.projectId,
    link.repositoryId
  )
  if (syncConfig.policy !== 'two-way') {
    return { synced: false, reason: 'Repository sync policy is not two-way' }
  }

  const connection = await repository.getConnection(tenantId, link.repositoryId)
  if (!connection) {
    return { synced: false, reason: 'Connection not found' }
  }

  const provider = await createGitHubIssueProvider(connection)

  const cleanBody = stripSyncMarker(issue.description ?? '')
  const hash = computeBodyHash(`${issue.title}\n${cleanBody}`)
  const bodyWithMarker = appendSyncMarker(cleanBody, hash)

  const state: 'open' | 'closed' =
    syncConfig.statusMappingEnabled &&
    (issue.status === 'done' || issue.status === 'canceled')
      ? 'closed'
      : 'open'

  // Fetch issue labels and priority
  const issueLabels =
    (await prisma.issueLabel.findMany({
      where: { issueId: issue.id },
      include: { label: true },
    })) ?? []
  const outboundLabels = issueLabels.map((l) => l.label.name)
  if (issue.priority && issue.priority !== 'none') {
    outboundLabels.push(`priority:${issue.priority}`)
  }

  // Resolve assignee to GitHub login
  let assignees: string[] = []
  if (issue.assigneeUserId) {
    const userLink = await prisma.gitHubUserLink.findFirst({
      where: { tenantId, userId: issue.assigneeUserId },
    })
    if (userLink?.githubLogin) {
      assignees = [userLink.githubLogin]
    }
  }

  await provider.updateIssue(link.externalNumber, {
    title: issue.title,
    body: bodyWithMarker,
    state,
    labels: outboundLabels,
    assignees,
  })

  await repository.updateSyncState(link.id, tenantId, {
    lastOutboundHash: hash,
    lastSyncedAt: toDbUnixSeconds(nowUnixSeconds()),
  })

  return { synced: true }
}
