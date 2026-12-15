import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { SerializedProjectCustomFieldValue } from '../custom-fields/index.js'
import {
  storedProjectIdentitySchema,
  projectIdentitySchema,
  resolveProjectIdentity,
  type ProjectIdentity,
} from '@876/projects/project-identity'

export type ProjectRow = {
  manualIdentity?: unknown
  detectedIdentity?: unknown
  identityObservation?: unknown
  id: string
  tenantId: string
  name: string
  key: string
  slug: string
  description: string | null
  leadUserId: string | null
  leadMembershipId: string | null
  visibility: string
  status: string
  health: string
  priority: string
  dependencyConflictMode?: string
  defaultDependencySatisfiedWhen?: string
  updateCadence?: string | null
  startDate: bigint | number | null
  targetDate: bigint | number | null
  startDatePrecision: string
  targetDatePrecision: string
  revision: number
  nextIssueNumber: number
  customerId: string | null
  defaultWorkItemTypeId: string | null
  position: number
  archivedAt: bigint | number | null
  createdAt: bigint | number
  updatedAt: bigint | number
  _count?: {
    members?: number
  }
}

export type ProjectMemberRow = {
  id: string
  projectId: string
  userId: string
  role: string
  createdAt: bigint | number
}

export type SerializedProject = {
  identity: ProjectIdentity
  object: 'projects.project'
  id: string
  tenantId: string
  name: string
  key: string
  slug: string
  description: string | null
  leadUserId: string | null
  leadMembershipId: string | null
  visibility: string
  status: string
  health: string
  priority: string
  dependencyConflictMode: 'off' | 'advisory' | 'strict'
  defaultDependencySatisfiedWhen: 'completed' | 'merged' | 'deployed' | 'accepted'
  updateCadence: string
  updateStale: boolean
  nextUpdateDue: number | null
  startDate: number | null
  targetDate: number | null
  startDatePrecision: string
  targetDatePrecision: string
  revision: number
  nextIssueNumber: number
  customerId: string | null
  defaultWorkItemTypeId: string | null
  position: number
  archivedAt: number | null
  createdAt: number
  updatedAt: number
  memberCount: number
  customFields: SerializedProjectCustomFieldValue[]
}

export type SerializedProjectTombstone = {
  object: 'projects.project'
  id: string
  deleted: true
}

export type SerializedProjectMember = {
  object: 'projects.project-member'
  id: string
  projectId: string
  userId: string
  role: string
  createdAt: number
}

export type SerializedProjectMemberTombstone = {
  object: 'projects.project-member'
  id: string
  deleted: true
}

export function serializeProject(
  row: ProjectRow,
  memberCount?: number,
  customFields: SerializedProjectCustomFieldValue[] = [],
  cadenceState?: { updateStale: boolean; nextUpdateDue: number | null }
): SerializedProject {
  const count =
    memberCount !== undefined ? memberCount : (row._count?.members ?? 0)

  return {
    object: 'projects.project',
    identity: resolveProjectIdentity(
      row.manualIdentity == null
        ? null
        : storedProjectIdentitySchema.parse(row.manualIdentity),
      row.detectedIdentity == null
        ? null
        : projectIdentitySchema.parse(row.detectedIdentity),
      row
    ),
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    key: row.key,
    slug: row.slug,
    description: row.description,
    leadUserId: row.leadUserId,
    leadMembershipId: row.leadMembershipId,
    visibility: row.visibility,
    status: row.status,
    health: row.health,
    priority: row.priority,
    dependencyConflictMode:
      row.dependencyConflictMode === 'strict' || row.dependencyConflictMode === 'advisory'
        ? row.dependencyConflictMode
        : 'off',
    defaultDependencySatisfiedWhen:
      row.defaultDependencySatisfiedWhen === 'merged' ||
      row.defaultDependencySatisfiedWhen === 'deployed' ||
      row.defaultDependencySatisfiedWhen === 'accepted'
        ? row.defaultDependencySatisfiedWhen
        : 'completed',
    updateCadence: row.updateCadence ?? 'off',
    updateStale: cadenceState?.updateStale ?? false,
    nextUpdateDue: cadenceState?.nextUpdateDue ?? null,
    startDate: nullableFromDbUnixSeconds(row.startDate),
    targetDate: nullableFromDbUnixSeconds(row.targetDate),
    startDatePrecision: row.startDatePrecision,
    targetDatePrecision: row.targetDatePrecision,
    revision: row.revision,
    nextIssueNumber: row.nextIssueNumber,
    customerId: row.customerId,
    defaultWorkItemTypeId: row.defaultWorkItemTypeId,
    position: row.position,
    archivedAt: nullableFromDbUnixSeconds(row.archivedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
    memberCount: count,
    customFields,
  }
}

export function serializeMember(
  row: ProjectMemberRow
): SerializedProjectMember {
  return {
    object: 'projects.project-member',
    id: row.id,
    projectId: row.projectId,
    userId: row.userId,
    role: row.role,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
