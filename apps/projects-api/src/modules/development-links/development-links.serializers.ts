import { fromDbUnixSeconds } from '../../platform/timestamps.js'

function toMetadata(value: unknown): Record<string, unknown> | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>
  return null
}

export type DevelopmentLinkRow = {
  id: string
  tenantId: string
  workItemId: string
  kind: string
  url: string
  label: string | null
  externalId: string
  state: string | null
  implementationRunId: string | null
  agentExecutionId: string | null
  repositoryId: string | null
  metadata: Record<string, unknown> | null
  createdAt: bigint | number
  updatedAt: bigint | number
}

export type SerializedDevelopmentLink = {
  object: 'development-link'
  id: string
  tenantId: string
  workItemId: string
  kind: string
  url: string
  label: string | null
  externalId: string
  state: string | null
  implementationRunId: string | null
  agentExecutionId: string | null
  repositoryId: string | null
  metadata: Record<string, unknown> | null
  createdAt: number
  updatedAt: number
}

export function serializeDevelopmentLink(
  row: DevelopmentLinkRow
): SerializedDevelopmentLink {
  return {
    object: 'development-link',
    id: row.id,
    tenantId: row.tenantId,
    workItemId: row.workItemId,
    kind: row.kind,
    url: row.url,
    label: row.label,
    externalId: row.externalId,
    state: row.state,
    implementationRunId: row.implementationRunId,
    agentExecutionId: row.agentExecutionId,
    repositoryId: row.repositoryId,
    metadata: toMetadata(row.metadata),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
