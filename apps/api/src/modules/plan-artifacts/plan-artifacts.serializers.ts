import {
  planArtifactSchema,
  planArtifactVersionSchema,
  type PlanArtifact,
  type PlanArtifactVersion,
} from '@876/projects/contracts'

type ArtifactRow = {
  id: string
  projectId: string
  title: string
  description: string
  status: string
  currentVersion: number
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number | bigint
  updatedAt: number | bigint
  _count?: { versions: number }
  versionCount?: number
}

type VersionRow = {
  artifactId: string
  version: number
  contentHash: string
  byteSize: number
  fileId: string
  fallbackText: string
  searchableSummary: string
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number | bigint
}

export function serializeArtifact(
  row: ArtifactRow,
  organizationId: string
): PlanArtifact {
  return planArtifactSchema.parse({
    object: 'projects.plan-artifact',
    id: row.id,
    organizationId,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    status: row.status,
    currentVersion: row.currentVersion,
    versionCount: row.versionCount ?? row._count?.versions ?? 0,
    authorUserId: row.authorUserId,
    authorExecutionId: row.authorExecutionId,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  })
}

export function serializeVersion(row: VersionRow): PlanArtifactVersion {
  return planArtifactVersionSchema.parse({
    object: 'projects.plan-artifact-version',
    artifactId: row.artifactId,
    version: row.version,
    contentHash: row.contentHash,
    byteSize: row.byteSize,
    fileId: row.fileId,
    fallbackText: row.fallbackText,
    searchableSummary: row.searchableSummary,
    authorUserId: row.authorUserId,
    authorExecutionId: row.authorExecutionId,
    createdAt: Number(row.createdAt),
  })
}
