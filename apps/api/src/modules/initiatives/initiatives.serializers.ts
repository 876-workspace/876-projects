import type { Initiative as InitiativeRow } from '../../db/generated/prisma/client.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'

export type { InitiativeRow }

export function serializeInitiative(
  row: InitiativeRow,
  cadenceState?: { updateStale: boolean; nextUpdateDue: number | null }
) {
  return {
    object: 'projects.initiative' as const,
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    slug: row.slug,
    summary: row.summary,
    description: row.description,
    status: row.status,
    health: row.health,
    priority: row.priority,
    updateCadence: (row as any).updateCadence ?? 'off',
    updateStale: cadenceState?.updateStale ?? false,
    nextUpdateDue: cadenceState?.nextUpdateDue ?? null,
    ownerUserId: row.ownerUserId,
    leadTeamId: row.leadTeamId,
    startDate: nullableFromDbUnixSeconds(row.startDate),
    targetDate: nullableFromDbUnixSeconds(row.targetDate),
    startDatePrecision: row.startDatePrecision,
    targetDatePrecision: row.targetDatePrecision,
    parentInitiativeId: row.parentInitiativeId,
    position: row.position,
    revision: row.revision,
    archivedAt: nullableFromDbUnixSeconds(row.archivedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export type SerializedInitiative = ReturnType<typeof serializeInitiative>

export function serializeInitiativeSummary(row: InitiativeRow) {
  return {
    object: 'projects.initiative-summary' as const,
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    health: row.health,
    parentInitiativeId: row.parentInitiativeId,
  }
}

export type InitiativeProjectRow = {
  id: string
  initiativeId: string
  projectId: string
  position: number
  createdAt: bigint
  project: {
    id: string
    name: string
    key: string
    slug: string
    status: string
    health: string
    priority: string
    targetDate: bigint | null
    archivedAt: bigint | null
  }
}

export function serializeInitiativeProject(row: InitiativeProjectRow) {
  return {
    object: 'projects.initiative-project' as const,
    id: row.id,
    initiativeId: row.initiativeId,
    projectId: row.projectId,
    position: row.position,
    createdAt: fromDbUnixSeconds(row.createdAt),
    project: {
      id: row.project.id,
      name: row.project.name,
      key: row.project.key,
      slug: row.project.slug,
      status: row.project.status,
      health: row.project.health,
      priority: row.project.priority,
      targetDate: nullableFromDbUnixSeconds(row.project.targetDate),
      archivedAt: nullableFromDbUnixSeconds(row.project.archivedAt),
    },
  }
}
