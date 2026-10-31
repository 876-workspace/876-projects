import {
  externalWorkItemLinkSchema,
  githubProjectConfigSchema,
} from '@876/projects/external-work-items'
import type { ExternalWorkItemLink } from '@876/projects/external-work-items'

export function serializeLink(row: {
  id: string
  tenantId: string
  workItemId: string
  provider: string
  kind: string
  repositoryId: string | null
  repositoryName: string | null
  externalId: string
  externalNumber: number | null
  externalNodeId: string | null
  url: string
  titleSnapshot: string
  externalType: string | null
  externalState: string
  publicationToken: string | null
  renderedBodyHash: string | null
  formalDocument: unknown
  origin: string
  availability: string
  externalUpdatedAt: bigint
  lastSyncedAt: bigint
  createdAt: bigint
  updatedAt: bigint
}): ExternalWorkItemLink {
  return externalWorkItemLinkSchema.parse({
    ...row,
    object: 'external-work-item-link',
    repository: row.repositoryName,
    externalUpdatedAt: Number(row.externalUpdatedAt),
    lastSyncedAt: Number(row.lastSyncedAt),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  })
}
export function serializeConfig(
  projectId: string,
  row: null | {
    publicationPolicy: string
    primaryRepositoryId: string | null
    typeMappings: unknown
    labelMappings: unknown
    branchFormat?: string
    linkbacksEnabled?: boolean
    cancelClosesPullRequests?: boolean
    allowMergeFromProjects: boolean
    requireVerificationForMerge: boolean
    smartCommitsEnabled?: boolean
    teamNewEnabled?: boolean
  }
) {
  return githubProjectConfigSchema.parse({
    object: 'github-project-config',
    projectId,
    publicationPolicy: row?.publicationPolicy ?? 'suggest',
    primaryRepositoryId: row?.primaryRepositoryId ?? null,
    typeMappings: row?.typeMappings ?? {},
    labelMappings: row?.labelMappings ?? {},
    branchFormat: row?.branchFormat ?? '{identifier}-{slug}',
    linkbacksEnabled: row?.linkbacksEnabled ?? false,
    cancelClosesPullRequests: row?.cancelClosesPullRequests ?? false,
    allowMergeFromProjects: row?.allowMergeFromProjects ?? false,
    requireVerificationForMerge: row?.requireVerificationForMerge ?? false,
    smartCommitsEnabled: row?.smartCommitsEnabled ?? false,
    teamNewEnabled: row?.teamNewEnabled ?? false,
  })
}
