import {
  harnessSessionSchema,
  type HarnessSession,
} from '@876/projects/contracts'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'

type DbTime = bigint | number
type NullableDbTime = bigint | number | null

export type HarnessSessionRow = {
  id: string
  tenantId: string
  projectId: string | null
  repositoryId: string | null
  userId: string | null
  harnessKey: string | null
  harnessVersion: string | null
  clientName: string | null
  clientVersion: string | null
  externalSessionId: string | null
  sourceRef: string | null
  parentSessionId: string | null
  status: string
  startedAt: DbTime
  endedAt: NullableDbTime
  lastSeenAt: DbTime
  metadata: Record<string, unknown> | null
  createdAt: DbTime
  updatedAt: DbTime
}

export type SerializedHarnessSession = HarnessSession

export function serializeHarnessSession(
  row: HarnessSessionRow
): SerializedHarnessSession {
  return harnessSessionSchema.parse({
    ...row,
    object: 'projects.harness-session',
    startedAt: fromDbUnixSeconds(row.startedAt),
    endedAt: nullableFromDbUnixSeconds(row.endedAt),
    lastSeenAt: fromDbUnixSeconds(row.lastSeenAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}
