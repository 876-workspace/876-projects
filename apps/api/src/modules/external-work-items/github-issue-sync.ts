import { createHash } from 'node:crypto'
import { prisma } from '../../db/index.js'
import { getError, isProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { isConnectionActive } from '../../providers/github/connection-state.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../providers/github/github-issues.js'
import type {
  ExternalIssue,
  ExternalIssueProvider,
} from '../../types/external-issue-provider.js'
import { resolveUserByGitHubId } from '../development-links/index.js'
import * as automation from '../automation/index.js'
import * as comments from '../comments/index.js'
import * as issuesApi from '../issues/index.js'
import * as labels from '../labels/index.js'
import * as repository from './external-work-items.repository.js'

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

export function extractSyncMarker(
  body: string | null | undefined
): string | null {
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
 * Per-field last-writer-wins. Equal values never conflict; a side that did not
 * edit yields to the side that did; when both edited, the later writer wins and
 * the caller records a conflict.
 */
export function resolveFieldLastWriter<T>(args: {
  internal: T
  remote: T
  internalModified: boolean
  remoteModified: boolean
  internalTime: number
  remoteTime: number
}): { value: T; conflict: boolean } {
  if (args.internal === args.remote)
    return { value: args.internal, conflict: false }
  if (!args.internalModified) return { value: args.remote, conflict: false }
  if (!args.remoteModified) return { value: args.internal, conflict: false }
  return {
    value: args.remoteTime >= args.internalTime ? args.remote : args.internal,
    conflict: true,
  }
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
  let acknowledgedPublicTwoWay = false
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
    acknowledgedPublicTwoWay = e.acknowledgedPublicTwoWay === true
    if (e.statusMappings && typeof e.statusMappings === 'object') {
      statusMappings = {
        ...statusMappings,
        ...(e.statusMappings as Record<string, string>),
      }
    }
  }

  // Two-way on a repository that is not known to be private needs an explicit
  // acknowledgement. Checked on every resolve, not only when the config is saved,
  // so a missing connection or a later visibility change cannot widen sync.
  if (policy === 'two-way' && !acknowledgedPublicTwoWay) {
    const connection = await repository.getConnection(tenantId, repositoryId)
    if (connection?.isPrivate !== true) {
      log.warn(
        { repositoryId },
        'Two-way sync downgraded to inbound: repository is not known private and public two-way is unacknowledged.'
      )
      policy = 'inbound'
    }
  }

  return { policy, statusMappingEnabled, statusMappings }
}

/**
 * The remote must still be the issue the link was created for. A repointed
 * connection can return a different GitHub issue under the same number. The
 * webhook's external id is what selected the links, so it is the identity to match.
 */
function isLinkedRemote(
  linkedExternalId: string,
  remote: { externalId: string }
) {
  return remote.externalId === linkedExternalId
}

/**
 * Stores a verified remote snapshot. An identity conflict marks the link
 * unavailable; any other error is surfaced so the receipt retries.
 */
async function storeSnapshot(
  link: { id: string; tenantId: string; workItemId: string },
  remote: ExternalIssue
): Promise<boolean> {
  const snapshot = await repository.updateSnapshot(
    link.tenantId,
    link.workItemId,
    link.id,
    remote
  )
  if (!isProjectsError(snapshot)) return true
  if (snapshot.code === 'projects/external-work-item-not-found') return false
  if (snapshot.code === 'projects/github-publication-conflict') {
    await repository.markUnavailable(link.tenantId, link.id)
    return false
  }
  throw new Error(`Unexpected Projects snapshot error: ${snapshot.code}`)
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
        if (!isLinkedRemote(externalId, remote)) {
          await repository.markUnavailable(link.tenantId, link.id)
          continue
        }
        await storeSnapshot(link, remote)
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

    // Verify identity before anything is applied.
    if (!isLinkedRemote(externalId, remote)) {
      log.warn(
        { linkId: link.id },
        'Remote issue identity does not match the link; marking unavailable.'
      )
      await repository.markUnavailable(link.tenantId, link.id)
      continue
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

    // An echo covers only the title and body it carries. Other fields still
    // reconcile and the snapshot still refreshes. If inbound text was applied
    // after the push (internal text equals the last inbound text), a remote
    // return to the pushed text is a real edit, not an echo.
    const internalTextHash = computeBodyHash(
      `${internalIssue.title}\n${internalIssue.description ?? ''}`
    )
    const textEcho = isEcho && internalTextHash !== link.lastInboundHash
    if (textEcho) {
      log.info(
        { linkId: link.id, externalNumber: remote.number },
        'Echo of outbound write detected; skipping inbound text apply.'
      )
    }

    const now = nowUnixSeconds()
    const nowDb = toDbUnixSeconds(now)
    const remoteUpdatedAt = remote.updatedAt
    const internalUpdatedAt = Number(internalIssue.updatedAt)
    const lastSyncedAt = Number(link.lastSyncedAt)

    // Internal edits since the last sync. The query is inclusive of lastSyncedAt
    // (an edit in the same second as a sync is still unsynced) and excludes
    // integration-authored events (those are inbound applies, not internal edits).
    const recentEvents =
      (lastSyncedAt > 0
        ? await issuesApi.listInternalIssueEventsSince(
            link.tenantId,
            internalIssue.id,
            BigInt(lastSyncedAt)
          )
        : []) ?? []

    // The GitHub REST and webhook APIs only provide a single issue-level updated_at
    // timestamp (remote.updatedAt), not per-field mutation timestamps. Every remote
    // field therefore shares remote.updatedAt for last-writer-wins comparison.
    // Internal mutations track per-field timestamps via projects_issue_events.
    const remoteModifiedSinceSync =
      lastSyncedAt > 0 && remoteUpdatedAt > lastSyncedAt

    const internalEdit = (types: string[]) => {
      const event = recentEvents.find((e) => types.includes(e.type))
      return {
        event,
        modified:
          recentEvents.length > 0
            ? Boolean(event)
            : internalUpdatedAt > lastSyncedAt,
        time: event ? Number(event.createdAt) : internalUpdatedAt,
      }
    }

    // --- Per-field Title Resolution ---
    const titleMatch = remote.title === internalIssue.title
    const titleEdit = internalEdit(['title-changed', 'title'])
    const internalTitleEvent = titleEdit.event
    const internalTitleModified = titleEdit.modified
    const internalTitleTime = titleEdit.time

    // Did remote edit title?
    const remoteTitleUnchanged =
      Boolean(link.titleSnapshot && remote.title === link.titleSnapshot) ||
      Boolean(
        internalTitleEvent?.fromValue &&
        remote.title === internalTitleEvent.fromValue
      )

    let titleConflict = false
    let titleToApply = internalIssue.title

    if (titleMatch || textEcho) {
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
        remoteUpdatedAt >= internalTitleTime
          ? remote.title
          : internalIssue.title
    }

    // --- Per-field Description Resolution ---
    const internalDescription = internalIssue.description ?? ''
    const descMatch = cleanBody === internalDescription
    const descEdit = internalEdit(['description-changed', 'description'])
    const internalDescEvent = descEdit.event
    const internalDescModified = descEdit.modified
    const internalDescTime = descEdit.time

    // Did remote edit description?
    const remoteDescUnchanged =
      internalDescEvent?.fromValue !== undefined &&
      internalDescEvent?.fromValue !== null &&
      cleanBody === internalDescEvent.fromValue

    let descConflict = false
    let descriptionToApply = internalDescription

    if (descMatch || textEcho) {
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

    // Remaining fields share the same per-field rule as title and description.
    const lastWriter = <T>(
      internal: T,
      remoteValue: T,
      types: string[]
    ): { value: T; conflict: boolean } => {
      const edit = internalEdit(types)
      return resolveFieldLastWriter({
        internal,
        remote: remoteValue,
        internalModified: edit.modified,
        remoteModified: remoteModifiedSinceSync,
        internalTime: edit.time,
        remoteTime: remoteUpdatedAt,
      })
    }

    // Status mapping: closure never completes an Issue unless status mapping is explicitly enabled
    let nextStatus = internalIssue.status
    let mappedState: { id: string; key: string; category: string } | undefined
    let statusConflict = false

    if (syncConfig.statusMappingEnabled) {
      const mapped = syncConfig.statusMappings[remote.state]
      if (mapped) {
        const state = await prisma.workflowState.findFirst({
          where: { tenantId: link.tenantId, key: mapped, archivedAt: null },
        })
        if (state && state.key !== internalIssue.status) {
          const decision = lastWriter(internalIssue.status, state.key, [
            'status-changed',
            'closed',
            'reopened',
          ])
          statusConflict = decision.conflict
          if (decision.value === state.key) {
            nextStatus = state.key
            mappedState = state
          }
        }
      }
    }

    // Assignee: an unmapped remote assignee never clears a mapped internal one.
    // Only an explicit "no assignee" on GitHub, or a mapped assignee, is a remote value.
    let nextAssigneeUserId: string | null = internalIssue.assigneeUserId ?? null
    let assigneeConflict = false
    const remoteAssignee =
      remote.assignee ??
      (remote.assignees && remote.assignees.length > 0
        ? remote.assignees[0]
        : null)

    let remoteAssigneeCandidate: string | null | undefined
    if (!remoteAssignee) {
      // An internal assignee without a GitHub identity could never have been
      // pushed, so an empty remote assignee says nothing about it.
      const internalAssigneeLink = nextAssigneeUserId
        ? await prisma.gitHubUserLink.findFirst({
            where: { tenantId: link.tenantId, userId: nextAssigneeUserId },
          })
        : null
      remoteAssigneeCandidate =
        nextAssigneeUserId && !internalAssigneeLink ? undefined : null
    } else {
      const resolved = await resolveUserByGitHubId(
        link.tenantId,
        remoteAssignee.id
      )
      remoteAssigneeCandidate = resolved ?? undefined
    }
    if (
      remoteAssigneeCandidate !== undefined &&
      remoteAssigneeCandidate !== nextAssigneeUserId
    ) {
      const decision = lastWriter<string | null>(
        nextAssigneeUserId,
        remoteAssigneeCandidate,
        ['assigned', 'unassigned']
      )
      assigneeConflict = decision.conflict
      nextAssigneeUserId = decision.value
    }

    // Priority label mapping; non-priority labels are reconciled below.
    let remotePriority: string | null = null
    const nonPriorityLabels: string[] = []

    for (const label of remote.labels) {
      const lower = label.toLowerCase()
      if (lower.startsWith('priority:')) {
        const p = lower.slice('priority:'.length).trim()
        if (['urgent', 'high', 'medium', 'low'].includes(p)) {
          remotePriority = p
        }
      } else {
        nonPriorityLabels.push(label)
      }
    }
    let nextPriority = internalIssue.priority
    let priorityConflict = false
    if (remotePriority && remotePriority !== internalIssue.priority) {
      const decision = lastWriter(internalIssue.priority, remotePriority, [
        'priority-changed',
      ])
      priorityConflict = decision.conflict
      nextPriority = decision.value
    }

    // Labels. Where only the remote changed, mirror it (add and remove). Where
    // the internal side changed too, merge additively: internal labels that have
    // not been pushed yet are never deleted by an inbound apply.
    const existingIssueLabels =
      (await issuesApi.listIssueLabelsForIntegration(
        link.tenantId,
        internalIssue.id
      )) ?? []

    const existingLabelMap = new Map(
      existingIssueLabels.map((il) => [il.label.name.toLowerCase(), il.label])
    )
    const remoteLabelSet = new Set(
      nonPriorityLabels.map((l) => l.toLowerCase())
    )
    const labelEdit = internalEdit(['labeled', 'unlabeled'])
    const mayRemoveLabels = !labelEdit.modified
    const labelEvents: Array<{
      type: 'labeled' | 'unlabeled'
      fromValue: string | null
      toValue: string | null
    }> = []

    for (const [name, label] of existingLabelMap) {
      if (!remoteLabelSet.has(name) && mayRemoveLabels) {
        await issuesApi.detachIssueLabelForIntegration(
          link.tenantId,
          internalIssue.id,
          label.id
        )
        labelEvents.push({
          type: 'unlabeled',
          fromValue: label.id,
          toValue: null,
        })
      }
    }

    for (const remoteLabelName of nonPriorityLabels) {
      if (!existingLabelMap.has(remoteLabelName.toLowerCase())) {
        const resolvedLabel = await labels.resolveLabel(
          link.tenantId,
          remoteLabelName
        )
        if (resolvedLabel.archivedAt != null) continue
        const attached = await issuesApi.attachIssueLabelForIntegration(
          link.tenantId,
          internalIssue.id,
          resolvedLabel.id
        )
        for (const removedId of attached.removedLabelIds)
          labelEvents.push({
            type: 'unlabeled',
            fromValue: removedId,
            toValue: null,
          })
        labelEvents.push({
          type: 'labeled',
          fromValue: null,
          toValue: resolvedLabel.id,
        })
      }
    }

    // Sub-issue mapping: only use structured provider parent data, and require
    // the parent issue to be in the same tenant and Project.
    let nextParentIssueId = internalIssue.parentIssueId
    let parentConflict = false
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
        if (
          parentIssue &&
          parentIssue.projectId === internalIssue.projectId &&
          parentIssue.id !== internalIssue.parentIssueId
        ) {
          const decision = lastWriter<string | null>(
            internalIssue.parentIssueId ?? null,
            parentIssue.id,
            ['parent-changed', 'parent']
          )
          parentConflict = decision.conflict
          nextParentIssueId = decision.value
        }
      }
    }

    // Do not record a conflict when values match; record conflict only when values differ and both sides edited
    const isConflict =
      titleConflict ||
      descConflict ||
      statusConflict ||
      assigneeConflict ||
      priorityConflict ||
      parentConflict
    const conflictAt = isConflict ? nowDb : null

    if (isConflict) {
      log.warn(
        { linkId: link.id, workItemId: link.workItemId },
        'Sync conflict detected; recording conflictAt.'
      )
      const notifyUser =
        internalIssue.assigneeUserId ?? internalIssue.creatorUserId
      if (
        notifyUser &&
        (await automation.isNotificationEnabled(
          link.tenantId,
          notifyUser,
          'github_sync_conflict'
        ))
      ) {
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

    // Apply updates to internal Issue (tenant-scoped, bumps revision, no outbox
    // event: an inbound apply must not trigger outbound sync).
    const fieldsChanged =
      titleToApply !== internalIssue.title ||
      descriptionToApply !== internalDescription ||
      nextStatus !== internalIssue.status ||
      nextAssigneeUserId !== (internalIssue.assigneeUserId ?? null) ||
      nextPriority !== internalIssue.priority ||
      nextParentIssueId !== internalIssue.parentIssueId
    if (fieldsChanged) {
      await issuesApi.updateIssueForIntegration(
        link.tenantId,
        internalIssue,
        {
          title: titleToApply,
          description: descriptionToApply,
          ...(titleToApply !== internalIssue.title ||
          descriptionToApply !== internalDescription
            ? { descriptionProvenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE }
            : {}),
          status: nextStatus,
          workflowStateId: mappedState?.id ?? internalIssue.workflowStateId,
          assigneeUserId: nextAssigneeUserId,
          priority: nextPriority,
          parentIssueId: nextParentIssueId,
          updatedAt: nowDb,
        },
        mappedState
      )
    }

    const recordEvent = (event: {
      type: string
      fromValue: string | null
      toValue: string | null
    }) =>
      issuesApi.recordIntegrationIssueEvent({
        tenantId: link.tenantId,
        issueId: internalIssue.id,
        provenance: UNTRUSTED_EXTERNAL_ACTOR_TYPE,
        createdAt: nowDb,
        ...event,
      })

    for (const event of labelEvents) await recordEvent(event)

    if (titleToApply !== internalIssue.title) {
      await recordEvent({
        type: 'title-changed',
        fromValue: internalIssue.title,
        toValue: titleToApply,
      })
    }
    if (descriptionToApply !== internalDescription) {
      await recordEvent({
        type: 'description-changed',
        fromValue: internalIssue.description ?? null,
        toValue: descriptionToApply,
      })
    }
    if (nextStatus !== internalIssue.status) {
      await recordEvent({
        type: 'status-changed',
        fromValue: internalIssue.status,
        toValue: nextStatus,
      })
    }
    if (nextPriority !== internalIssue.priority) {
      await recordEvent({
        type: 'priority-changed',
        fromValue: internalIssue.priority,
        toValue: nextPriority,
      })
    }
    if (nextAssigneeUserId !== (internalIssue.assigneeUserId ?? null)) {
      await recordEvent({
        type: nextAssigneeUserId ? 'assigned' : 'unassigned',
        fromValue: internalIssue.assigneeUserId ?? null,
        toValue: nextAssigneeUserId ?? null,
      })
    }
    if (nextParentIssueId !== internalIssue.parentIssueId) {
      await recordEvent({
        type: 'parent-changed',
        fromValue: internalIssue.parentIssueId ?? null,
        toValue: nextParentIssueId ?? null,
      })
    }

    // Update ExternalWorkItemLink
    await storeSnapshot(link, remote)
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
        await comments.markIntegrationCommentDeleted(
          link.tenantId,
          commentLink.commentId,
          toDbUnixSeconds(nowUnixSeconds())
        )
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

    // Loop echo detection. A marker is text any GitHub author can type, so a
    // marker whose hash matches its own body proves nothing by itself. It is an
    // echo only when a link records it, or (the outbound race: the webhook
    // arrives before the link is written) an internal comment with this exact
    // body is still waiting to be linked.
    const existingCommentLink = await repository.findCommentLinkByGithubId(
      link.tenantId,
      remoteComment.id
    )
    const markerMatchesBody = marker !== null && marker === bodyHash

    let isCommentEcho = false
    if (existingCommentLink) {
      isCommentEcho =
        existingCommentLink.bodyHash === bodyHash ||
        (markerMatchesBody && existingCommentLink.bodyHash === marker)
    } else if (markerMatchesBody) {
      isCommentEcho = Boolean(
        await comments.findUnlinkedOutboundSource(
          link.tenantId,
          internalIssue.id,
          cleanCommentBody
        )
      )
    }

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
      await comments.updateIntegrationCommentBody(
        link.tenantId,
        existingCommentLink.commentId,
        cleanCommentBody,
        nowDb,
        UNTRUSTED_EXTERNAL_ACTOR_TYPE
      )
      await repository.updateCommentLinkHash(
        link.tenantId,
        existingCommentLink.id,
        bodyHash
      )
    } else {
      // Create new comment with untrusted-external provenance
      const commentId = generateId('comment')
      await comments.createIntegrationComment({
        id: commentId,
        tenantId: link.tenantId,
        issueId: internalIssue.id,
        authorUserId,
        actorType: UNTRUSTED_EXTERNAL_ACTOR_TYPE,
        body: cleanCommentBody,
        contentFormat: 'markdown',
        createdAt: toDbUnixSeconds(remoteComment.createdAt),
        updatedAt: nowDb,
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

  // Only human comments go out. The Comment model has no internal-note marker
  // (clientVisible is the client-portal flag, not a publish permission), so the
  // rule is by author: agent, system, integration and untrusted-external
  // comments never publish; a human comment still needs a GitHubUserLink below.
  if (comment.actorType && comment.actorType !== 'user') {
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
  if (!isConnectionActive(connection)) {
    return { published: false, reason: 'Connection is not active' }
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
      await repository.updateCommentLinkHash(
        tenantId,
        existingCommentLink.id,
        hash
      )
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
  if (!isConnectionActive(connection)) {
    return { synced: false, reason: 'Connection is not active' }
  }

  const provider = await createGitHubIssueProvider(connection)

  const cleanBody = stripSyncMarker(issue.description ?? '')
  const internalHash = computeBodyHash(`${issue.title}\n${cleanBody}`)

  // Labels and priority from internal state.
  const issueLabels =
    (await issuesApi.listIssueLabelsForIntegration(tenantId, issue.id)) ?? []
  const desiredLabels = issueLabels.map((l) => l.label.name)
  if (issue.priority && issue.priority !== 'none') {
    desiredLabels.push(`priority:${issue.priority}`)
  }

  // Resolve assignee to a GitHub login. An assignee with no GitHub identity
  // cannot be represented remotely, so it leaves the remote assignee alone.
  let desiredAssignees: string[] | null = []
  if (issue.assigneeUserId) {
    const userLink = await prisma.gitHubUserLink.findFirst({
      where: { tenantId, userId: issue.assigneeUserId },
    })
    desiredAssignees = userLink?.githubLogin ? [userLink.githubLogin] : null
  }

  // Compare against the remote so only changed fields are sent and a remote
  // edit made after the last sync is never overwritten.
  const remote = await provider.getIssue(link.externalNumber)
  const lastSyncedAt = Number(link.lastSyncedAt ?? 0)
  const remoteModified = lastSyncedAt > 0 && remote.updatedAt > lastSyncedAt
  const remoteCleanBody = stripSyncMarker(remote.body)
  const remoteHash = computeBodyHash(`${remote.title}\n${remoteCleanBody}`)
  const remoteTextEdited =
    remoteModified &&
    remoteHash !== link.lastOutboundHash &&
    remoteHash !== link.lastInboundHash
  const textUnchangedSinceLastPush = internalHash === link.lastOutboundHash

  const patch: Parameters<ExternalIssueProvider['updateIssue']>[1] = {}
  const titleEditedRemotely =
    remoteTextEdited && remote.title !== link.titleSnapshot
  const sendTitle =
    !textUnchangedSinceLastPush &&
    !titleEditedRemotely &&
    remote.title !== issue.title
  const sendBody =
    !textUnchangedSinceLastPush &&
    !remoteTextEdited &&
    remoteCleanBody !== cleanBody
  const resultTitle = sendTitle ? issue.title : remote.title
  const resultBody = sendBody ? cleanBody : remoteCleanBody
  const outboundHash = computeBodyHash(`${resultTitle}\n${resultBody}`)
  if (sendTitle) patch.title = issue.title
  if (sendBody) patch.body = appendSyncMarker(cleanBody, outboundHash)

  // State is only ever sent when status mapping is explicitly enabled.
  if (syncConfig.statusMappingEnabled) {
    const desiredState: 'open' | 'closed' =
      issue.status === 'done' || issue.status === 'canceled' ? 'closed' : 'open'
    if (desiredState !== remote.state) patch.state = desiredState
  }

  // Labels: add what is missing; drop remote-only labels only when the remote
  // has not changed since the last sync.
  const remoteLabelKeys = new Set(remote.labels.map((l) => l.toLowerCase()))
  const desiredLabelKeys = new Set(desiredLabels.map((l) => l.toLowerCase()))
  const missing = desiredLabels.filter(
    (l) => !remoteLabelKeys.has(l.toLowerCase())
  )
  const extra = remote.labels.filter(
    (l) => !desiredLabelKeys.has(l.toLowerCase())
  )
  const removable = remoteModified ? [] : extra
  if (missing.length > 0 || removable.length > 0) {
    patch.labels = [
      ...remote.labels.filter((l) => !removable.includes(l)),
      ...missing,
    ]
  }

  if (desiredAssignees !== null) {
    const remoteLogins = (
      remote.assignees ?? (remote.assignee ? [remote.assignee] : [])
    )
      .map((a) => a.login.toLowerCase())
      .sort()
    const wanted = desiredAssignees.map((a) => a.toLowerCase()).sort()
    const differs = remoteLogins.join(',') !== wanted.join(',')
    if (differs && !(remoteModified && remoteLogins.length > 0)) {
      patch.assignees = desiredAssignees
    }
  }

  if (Object.keys(patch).length === 0) {
    return { synced: false, reason: 'No outbound changes' }
  }

  await provider.updateIssue(link.externalNumber, patch)

  await repository.updateSyncState(link.id, tenantId, {
    ...(patch.title !== undefined || patch.body !== undefined
      ? { lastOutboundHash: outboundHash }
      : {}),
    ...(patch.title !== undefined ? { titleSnapshot: patch.title } : {}),
    lastSyncedAt: toDbUnixSeconds(nowUnixSeconds()),
  })

  return { synced: true }
}
