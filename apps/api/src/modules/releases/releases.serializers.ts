import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { ReleaseStatus } from './releases.schemas.js'

export type ReleaseRow = {
  id: string
  tenantId: string
  projectId: string
  name: string
  description: string | null
  status: string
  startDate: bigint | null
  releaseDate: bigint | null
  releasedAt: bigint | null
  createdAt: bigint
  updatedAt: bigint
}

export type SerializedRelease = {
  object: 'projects.release'
  id: string
  tenantId: string
  projectId: string
  name: string
  description: string | null
  status: ReleaseStatus
  startDate: number | null
  releaseDate: number | null
  releasedAt: number | null
  createdAt: number
  updatedAt: number
}

export function serializeRelease(row: ReleaseRow): SerializedRelease {
  return {
    object: 'projects.release',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    status: row.status as ReleaseStatus,
    startDate: nullableFromDbUnixSeconds(row.startDate),
    releaseDate: nullableFromDbUnixSeconds(row.releaseDate),
    releasedAt: nullableFromDbUnixSeconds(row.releasedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
