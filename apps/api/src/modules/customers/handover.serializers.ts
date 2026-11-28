import type { Approval, HandoverChecklistItem } from '../../db/generated/prisma/client.js'
import { hashHandoverSubject } from './kernel/hash.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from './kernel/timestamps.js'
import { type ApprovalDto, serializeApproval } from './approvals.serializers.js'
import type {
  HandoverChecklistCategory,
  HandoverChecklistStatus,
} from './handover.schemas.js'

export interface HandoverChecklistItemDto {
  object: 'projects.handover-checklist-item'
  id: string
  tenantId: string
  engagementId: string
  category: HandoverChecklistCategory
  title: string
  status: HandoverChecklistStatus
  required: boolean
  vaultPointer: string | null
  documentationUrl: string | null
  projectsDocId: string | null
  storageFileId: string | null
  notes: string | null
  completedByUserId: string | null
  completedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface HandoverChecklistSummaryDto {
  total: number
  completed: number
  pending: number
  notApplicable: number
  requiredIncomplete: number
}

export interface HandoverChecklistDto {
  object: 'projects.handover-checklist'
  engagementId: string
  items: HandoverChecklistItemDto[]
  handoverHash: string
  handoverApproval: ApprovalDto | null
  summary: HandoverChecklistSummaryDto
}

export interface DeleteHandoverItemResult {
  object: 'projects.handover-checklist-item'
  id: string
  deleted: true
}

export function serializeHandoverChecklistItem(
  row: HandoverChecklistItem
): HandoverChecklistItemDto {
  return {
    object: 'projects.handover-checklist-item',
    id: row.id,
    tenantId: row.tenantId,
    engagementId: row.engagementId,
    category: row.category as HandoverChecklistCategory,
    title: row.title,
    status: row.status as HandoverChecklistStatus,
    required: row.required,
    vaultPointer: row.vaultPointer ?? null,
    documentationUrl: row.documentationUrl ?? null,
    projectsDocId: row.projectsDocId ?? null,
    storageFileId: row.storageFileId ?? null,
    notes: row.notes ?? null,
    completedByUserId: row.completedByUserId ?? null,
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function summarizeHandoverItems(
  items: readonly Pick<HandoverChecklistItem, 'status' | 'required'>[]
): HandoverChecklistSummaryDto {
  let completed = 0
  let pending = 0
  let notApplicable = 0
  let requiredIncomplete = 0

  for (const item of items) {
    if (item.status === 'completed') {
      completed += 1
    } else if (item.status === 'not_applicable') {
      notApplicable += 1
    } else {
      pending += 1
      if (item.required) {
        requiredIncomplete += 1
      }
    }
  }

  return {
    total: items.length,
    completed,
    pending,
    notApplicable,
    requiredIncomplete,
  }
}

export function serializeHandoverChecklist(params: {
  engagementId: string
  items: readonly HandoverChecklistItem[]
  handoverApproval: Approval | null
}): HandoverChecklistDto {
  const handoverHash = hashHandoverSubject({
    engagementId: params.engagementId,
    items: params.items,
  })

  return {
    object: 'projects.handover-checklist',
    engagementId: params.engagementId,
    items: params.items.map(serializeHandoverChecklistItem),
    handoverHash,
    handoverApproval: params.handoverApproval
      ? serializeApproval(params.handoverApproval, {
          engagementId: params.engagementId,
        })
      : null,
    summary: summarizeHandoverItems(params.items),
  }
}
