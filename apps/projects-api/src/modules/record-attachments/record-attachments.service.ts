import { RECORD_ATTACHMENT_MAX_LIST_ENTRIES } from '@876/projects/contracts'

import { getError, type ProjectsError } from '../../http/errors.js'
import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as workStructure from '../work-structure/index.js'
import type {
  ListRecordAttachmentsInput,
  ReadRecordAttachmentContentQuery,
  RecordAttachmentResourceTypeInput,
} from './record-attachments.schemas.js'
import {
  serializeRecordAttachment,
  type SerializedCommentAttachmentGroup,
  type SerializedRecordAttachment,
} from './record-attachments.serializers.js'
import {
  createAttachmentStorage,
  type AttachmentStorage,
} from './record-attachments.storage.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type RecordAttachmentList = {
  attachments: SerializedRecordAttachment[]
  commentAttachments: SerializedCommentAttachmentGroup[]
  truncated: boolean
  unavailableCount: number
}

export type RecordAttachmentContent = {
  fileId: string
  contentType: string
  sizeBytes: number
  bytes: Buffer
}

type ResolvedRecord = {
  resourceType: RecordAttachmentResourceTypeInput
  resourceId: string
  issueId: string | null
}

async function resolveRecord(
  organizationId: string,
  tenantId: string,
  resourceType: RecordAttachmentResourceTypeInput,
  resourceRef: string
): Promise<ServiceResult<ResolvedRecord>> {
  if (resourceType === 'project') {
    const project = await projects.resolveProject(tenantId, resourceRef)
    if (!project)
      return { data: null, error: getError('projects/project-not-found') }
    return {
      data: {
        resourceType,
        resourceId: project.id,
        issueId: null,
      },
      error: null,
    }
  }
  if (resourceType === 'milestone') {
    const milestone = await workStructure.resolveMilestoneById(
      tenantId,
      resourceRef
    )
    if (!milestone)
      return { data: null, error: getError('projects/milestone-not-found') }
    return {
      data: {
        resourceType,
        resourceId: milestone.id,
        issueId: null,
      },
      error: null,
    }
  }
  if (resourceType === 'task-list') {
    const taskList = await workStructure.resolveTaskListById(
      tenantId,
      resourceRef
    )
    if (!taskList)
      return { data: null, error: getError('projects/task-list-not-found') }
    return {
      data: {
        resourceType,
        resourceId: taskList.id,
        issueId: null,
      },
      error: null,
    }
  }
  if (resourceType === 'issue') {
    const issue = await issues.resolveIssue(tenantId, resourceRef)
    if (!issue || issue.deletedAt !== null)
      return { data: null, error: getError('projects/issue-not-found') }
    return {
      data: {
        resourceType,
        resourceId: issue.id,
        issueId: issue.id,
      },
      error: null,
    }
  }
  const comment = await comments.retrieveById(organizationId, resourceRef)
  if (comment.error !== null) return { data: null, error: comment.error }
  return {
    data: {
      resourceType,
      resourceId: comment.data.id,
      issueId: null,
    },
    error: null,
  }
}

async function collectEntries(
  storage: AttachmentStorage,
  organizationId: string,
  actorUserId: string | null,
  resourceType: RecordAttachmentResourceTypeInput,
  resourceId: string,
  budget: number
): Promise<
  | {
      entries: SerializedRecordAttachment[]
      unavailableCount: number
      truncated: boolean
      error: null
    }
  | {
      entries: null
      unavailableCount: 0
      truncated: false
      error: ProjectsError
    }
> {
  const links = await storage.listLinks({
    organizationId,
    actorUserId,
    resourceType,
    resourceId,
  })
  if (links.error !== null)
    return {
      entries: null,
      unavailableCount: 0,
      truncated: false,
      error: getError('projects/record-attachment-unavailable'),
    }
  const entries: SerializedRecordAttachment[] = []
  let unavailableCount = 0
  const scoped = links.data.slice(0, budget + 1)
  for (const link of scoped) {
    if (entries.length >= budget)
      return { entries, unavailableCount, truncated: true, error: null }
    const file = await storage.retrieveFile({
      organizationId,
      actorUserId,
      fileId: link.fileId,
    })
    if (file.error !== null) {
      unavailableCount += 1
      continue
    }
    entries.push(
      serializeRecordAttachment({
        linkId: link.id,
        resourceType,
        resourceId,
        addedByUserId: link.createdBy,
        linkCreatedAt: link.createdAt,
        file: file.data,
      })
    )
  }
  return {
    entries,
    unavailableCount,
    truncated: links.data.length > scoped.length,
    error: null,
  }
}

export async function list(
  organizationId: string,
  query: ListRecordAttachmentsInput,
  actorUserId: string | null = null,
  storage: AttachmentStorage = createAttachmentStorage()
): Promise<ServiceResult<RecordAttachmentList>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const resolved = await resolveRecord(
    organizationId,
    tenant.id,
    query.resourceType,
    query.resourceId
  )
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const record = resolved.data

  const collected = await collectEntries(
    storage,
    organizationId,
    actorUserId,
    record.resourceType,
    record.resourceId,
    RECORD_ATTACHMENT_MAX_LIST_ENTRIES
  )
  if (collected.error !== null) return { data: null, error: collected.error }

  const commentAttachments: SerializedCommentAttachmentGroup[] = []
  let truncated = collected.truncated
  let unavailableCount = collected.unavailableCount
  let budget = RECORD_ATTACHMENT_MAX_LIST_ENTRIES - collected.entries.length

  if (query.includeComments === true && record.issueId !== null) {
    let startingAfter: string | undefined
    let scanned = 0
    const maxScanned = RECORD_ATTACHMENT_MAX_LIST_ENTRIES * 10
    for (;;) {
      const page = await comments.list(organizationId, record.issueId, {
        limit: 100,
        ...(startingAfter !== undefined
          ? { starting_after: startingAfter }
          : {}),
      })
      if (page.error !== null) return { data: null, error: page.error }
      if (page.data.items.length === 0) break
      for (const item of page.data.items) {
        scanned += 1
        if (scanned > maxScanned || budget <= 0) {
          truncated = true
          break
        }
        const group = await collectEntries(
          storage,
          organizationId,
          actorUserId,
          'comment',
          item.id,
          budget
        )
        if (group.error !== null) return { data: null, error: group.error }
        unavailableCount += group.unavailableCount
        if (group.truncated) truncated = true
        budget -= group.entries.length
        if (group.entries.length > 0)
          commentAttachments.push({
            commentId: item.id,
            attachments: group.entries,
          })
      }
      if (!page.data.hasMore || scanned > maxScanned || budget <= 0) break
      startingAfter = page.data.items[page.data.items.length - 1]?.id
      if (!startingAfter) break
    }
  }

  return {
    data: {
      attachments: collected.entries,
      commentAttachments,
      truncated,
      unavailableCount,
    },
    error: null,
  }
}

export async function readContent(
  organizationId: string,
  fileId: string,
  query: ReadRecordAttachmentContentQuery,
  actorUserId: string | null = null,
  storage: AttachmentStorage = createAttachmentStorage()
): Promise<ServiceResult<RecordAttachmentContent>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const resolved = await resolveRecord(
    organizationId,
    tenant.id,
    query.resourceType,
    query.resourceId
  )
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const record = resolved.data

  const links = await storage.listLinks({
    organizationId,
    actorUserId,
    resourceType: record.resourceType,
    resourceId: record.resourceId,
  })
  if (links.error !== null)
    return {
      data: null,
      error: getError('projects/record-attachment-unavailable'),
    }
  if (!links.data.some((link) => link.fileId === fileId))
    return {
      data: null,
      error: getError('projects/record-attachment-not-found'),
    }

  const file = await storage.retrieveFile({
    organizationId,
    actorUserId,
    fileId,
  })
  if (file.error !== null)
    return {
      data: null,
      error: getError('projects/record-attachment-unavailable'),
    }
  if (file.data.status !== 'ready')
    return {
      data: null,
      error: getError('projects/record-attachment-unavailable'),
    }

  const bytes = await storage.readBytes({
    organizationId,
    actorUserId,
    fileId,
  })
  if (bytes.error !== null)
    return { data: null, error: getError(bytes.error.code) }

  return {
    data: {
      fileId: file.data.id,
      contentType: file.data.contentType,
      sizeBytes: file.data.sizeBytes,
      bytes: bytes.data,
    },
    error: null,
  }
}
