import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { ReleaseChannel, ReleaseStatus } from './release-versions.js'

export type ReleaseRow = {
  id: string
  tenantId: string
  projectId: string
  releaseUnitId: string
  name: string
  description: string | null
  version: string
  channel: string
  status: string
  commitSha: string | null
  tag: string | null
  buildNumber: number | null
  artifact: unknown
  billOfMaterials: unknown
  standardsSnapshot: unknown
  notes: unknown
  approvedByUserId: string | null
  approvedAt: bigint | null
  publishedAt: bigint | null
  startDate: bigint | null
  releaseDate: bigint | null
  releasedAt: bigint | null
  revision: number
  createdAt: bigint
  updatedAt: bigint
}

export type SerializedRelease = {
  object: 'projects.release'
  id: string
  tenantId: string
  projectId: string
  releaseUnitId: string
  name: string
  description: string | null
  version: string
  channel: ReleaseChannel
  status: ReleaseStatus
  commitSha: string | null
  tag: string | null
  buildNumber: number | null
  artifact: unknown
  billOfMaterials: unknown
  standardsSnapshot: unknown
  notes: unknown
  approvedByUserId: string | null
  approvedAt: number | null
  publishedAt: number | null
  startDate: number | null
  releaseDate: number | null
  releasedAt: number | null
  revision: number
  createdAt: number
  updatedAt: number
}

export function serializeRelease(row: ReleaseRow): SerializedRelease {
  return {
    object: 'projects.release',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    releaseUnitId: row.releaseUnitId,
    name: row.name,
    description: row.description,
    version: row.version,
    channel: row.channel as ReleaseChannel,
    status: row.status as ReleaseStatus,
    commitSha: row.commitSha,
    tag: row.tag,
    buildNumber: row.buildNumber,
    artifact: row.artifact ?? null,
    billOfMaterials: row.billOfMaterials ?? null,
    standardsSnapshot: row.standardsSnapshot ?? null,
    notes: row.notes ?? null,
    approvedByUserId: row.approvedByUserId,
    approvedAt: nullableFromDbUnixSeconds(row.approvedAt),
    publishedAt: nullableFromDbUnixSeconds(row.publishedAt),
    startDate: nullableFromDbUnixSeconds(row.startDate),
    releaseDate: nullableFromDbUnixSeconds(row.releaseDate),
    releasedAt: nullableFromDbUnixSeconds(row.releasedAt),
    revision: row.revision,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export type ReleaseUnitRow = {
  id: string
  tenantId: string
  projectId: string
  softwareEntityId: string
  packageName: string | null
  repositoryId: string | null
  sourcePath: string | null
  distribution: string
  tagPrefix: string
  releasePolicy: string
  deployConfig: unknown
  notesTemplate: string | null
  publicChangelog?: boolean
  createdAt: bigint
  updatedAt: bigint
}

export function serializeReleaseUnit(row: ReleaseUnitRow) {
  return {
    object: 'projects.release_unit' as const,
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    softwareEntityId: row.softwareEntityId,
    packageName: row.packageName,
    repositoryId: row.repositoryId,
    sourcePath: row.sourcePath,
    distribution: row.distribution,
    tagPrefix: row.tagPrefix,
    releasePolicy: row.releasePolicy,
    deployConfig: row.deployConfig ?? null,
    notesTemplate: row.notesTemplate,
    publicChangelog: Boolean(row.publicChangelog),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export type SerializedReleaseUnit = ReturnType<typeof serializeReleaseUnit>

export type WhatsNewItem = {
  id: string
  version: string
  date: number
  headline: string
  body: string
}

export type PublicChangelogEntry = {
  version: string
  date: number
  headline: string
  body: string
}

export type PublicChangelogPayload = {
  object: 'projects.public_changelog'
  organizationSlug: string
  unitKey: string
  projectName: string
  items: PublicChangelogEntry[]
}

/**
 * Extracts approved public release notes (`notes.public.state === 'approved'`).
 * Returns null for draft, unapproved, missing, or non-object notes; never
 * leaks internal notes, Issue keys, BOM, or standards snapshots.
 */
export function extractApprovedPublicNotes(
  notes: unknown
): { headline: string; body: string } | null {
  if (!notes || typeof notes !== 'object') return null
  const pub = (notes as Record<string, unknown>).public
  if (!pub || typeof pub !== 'object') return null
  const record = pub as Record<string, unknown>
  if (record.state !== 'approved') return null

  const rawBody =
    typeof record.body === 'string'
      ? record.body
      : typeof record.markdown === 'string'
        ? record.markdown
        : typeof record.text === 'string'
          ? record.text
          : ''
  const rawHeadline =
    typeof record.headline === 'string' ? record.headline.trim() : ''
  const headingMatch = rawHeadline ? null : rawBody.match(/^\s*#\s+(.+)$/m)
  const headline = rawHeadline || headingMatch?.[1]?.trim() || ''

  return { headline, body: rawBody }
}

export type ChangeEntryRow = {
  id: string
  tenantId: string
  releaseUnitId: string
  releaseId: string | null
  bump: string
  category: string
  summary: string
  userVisible: boolean
  breaking: boolean
  migration: string | null
  source: string
  commitSha: string | null
  pullRequestUrl: string | null
  issueId: string | null
  executionId: string | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: bigint
}

export function serializeChangeEntry(row: ChangeEntryRow) {
  return {
    object: 'projects.change_entry' as const,
    id: row.id,
    releaseUnitId: row.releaseUnitId,
    releaseId: row.releaseId,
    bump: row.bump,
    category: row.category,
    summary: row.summary,
    userVisible: row.userVisible,
    breaking: row.breaking,
    migration: row.migration,
    source: row.source,
    commitSha: row.commitSha,
    pullRequestUrl: row.pullRequestUrl,
    issueId: row.issueId,
    executionId: row.executionId,
    createdByUserId: row.createdByUserId,
    createdByExecutionId: row.createdByExecutionId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
export type SerializedChangeEntry = ReturnType<typeof serializeChangeEntry>

export type DeploymentRow = {
  id: string
  tenantId: string
  releaseId: string
  environment: string
  edition: string
  provider: string
  providerDeployId: string | null
  url: string | null
  status: string
  actorUserId: string | null
  actorExecutionId: string | null
  replacesDeploymentId: string | null
  startedAt: bigint
  finishedAt: bigint | null
  verificationId: string | null
  createdAt: bigint
  updatedAt: bigint
}

export function serializeDeployment(row: DeploymentRow) {
  return {
    object: 'projects.deployment' as const,
    id: row.id,
    releaseId: row.releaseId,
    environment: row.environment,
    edition: row.edition,
    provider: row.provider,
    providerDeployId: row.providerDeployId,
    url: row.url,
    status: row.status,
    actorUserId: row.actorUserId,
    actorExecutionId: row.actorExecutionId,
    replacesDeploymentId: row.replacesDeploymentId,
    startedAt: fromDbUnixSeconds(row.startedAt),
    finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
    verificationId: row.verificationId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
export type SerializedDeployment = ReturnType<typeof serializeDeployment>
