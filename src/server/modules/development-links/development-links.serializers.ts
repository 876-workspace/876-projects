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
  runId: string | null
  executionId: string | null
  repositoryId: string | null
  /** Provider PR state in the Code domain; filled by webhooks and reconcile. */
  codePullRequestId?: string | null
  tier?: string | null
  referenceSource?: string | null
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
  runId: string | null
  executionId: string | null
  repositoryId: string | null
  codePullRequestId: string | null
  /** closing | non-closing | relation; null for evidence links. */
  tier: string | null
  referenceSource: string | null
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
    runId: row.runId,
    executionId: row.executionId,
    repositoryId: row.repositoryId,
    codePullRequestId: row.codePullRequestId ?? null,
    tier: row.tier ?? null,
    referenceSource: row.referenceSource ?? null,
    metadata: toMetadata(row.metadata),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
