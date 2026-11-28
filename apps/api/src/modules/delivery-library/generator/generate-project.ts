import { z } from 'zod'

import {
  DELIVERY_LIBRARY_REPOSITORY_ID,
  nonEmptyStringSchema,
  pinnedLibraryResourceSchema,
  type PinnedLibraryResource,
  type PinnedResourceKind,
} from '../types.js'

export const REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS = {
  key: 'requirement',
  name: 'Requirement',
  iconKey: 'file-check',
  color: '#0d9488',
  hierarchyLevel: 1,
  description:
    'Approved client requirement tracked against a customer engagement.',
  isDefault: false,
} as const

export const DELIVERY_LIBRARY_PIN_BASE_URL =
  'https://git.delivery-library.invalid/repo'

const EXTERNAL_PIN_TITLE_RE =
  /^\[delivery-library:(stack|starter|skill|component|quality):([a-z0-9-]+)@([^\]]+)\]/

export type SdkClientError = {
  code: string
  message: string
  description?: string
  param?: string
  details?: unknown
}

export type SdkResult<T> =
  | { data: T; error: null }
  | { data: null; error: SdkClientError }

export type SdkRequestOptions = {
  signal?: AbortSignal
}

export class DeliveryLibraryGenerationError extends Error {
  readonly code: string
  readonly details?: unknown

  constructor(code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'DeliveryLibraryGenerationError'
    this.code = code
    this.details = details
  }
}

/** Projects host clients the catalog generator writes Goals, Issues and pins through. */
export type GenerationClients = {
  workItemTypes: {
    list(
      organizationId: string,
      options?: SdkRequestOptions,
    ): Promise<
      SdkResult<{
        data: Array<{
          id: string
          key: string
          name: string
          archivedAt: number | null
        }>
      }>
    >
    create(
      organizationId: string,
      input: {
        key: string
        name: string
        iconKey: string
        color: string
        hierarchyLevel?: number
        description?: string | null
        isDefault?: boolean
        position?: number
      },
      options?: SdkRequestOptions,
    ): Promise<
      SdkResult<{
        id: string
        key: string
        name: string
      }>
    >
  }
  projects: {
    create(
      organizationId: string,
      input: {
        name: string
        key?: string
        description?: string | null
        customerId?: string | null
        startDate?: number | null
        targetDate?: number | null
      },
      options?: SdkRequestOptions,
    ): Promise<
      SdkResult<{
        id: string
        key: string
        name: string
      }>
    >
  }
  goals: {
    create(
      organizationId: string,
      input: {
        projectId: string
        key: string
        name: string
        summary?: string | null
        description?: string | null
        position?: number
      },
      options?: SdkRequestOptions,
    ): Promise<
      SdkResult<{
        id: string
        key: string
        name: string
        projectId: string
      }>
    >
  }
  issues: {
    create(
      organizationId: string,
      input: {
        title: string
        projectId?: string | null
        typeKey?: string
        goalId?: string | null
        summary?: string | null
        description?: string | null
        priority?: 'none' | 'low' | 'medium' | 'high' | 'urgent'
        position?: number
      },
      options?: SdkRequestOptions,
    ): Promise<
      SdkResult<{
        id: string
        identifier: string
        title: string
        typeKey: string
      }>
    >
  }
  delivery: {
    acceptanceCriteria: {
      create(
        organizationId: string,
        issueRef: string,
        input: {
          description: string
          position?: number
          status?: 'failed' | 'pending' | 'passed' | 'waived'
        },
        options?: SdkRequestOptions,
      ): Promise<
        SdkResult<{
          id: string
          issueId: string
          description: string
          position: number
          status: string
        }>
      >
    }
  }
  resourcePins: {
    create(
      organizationId: string,
      projectId: string,
      input:
        | {
            kind: 'external-link'
            url: string
            title?: string
            position?: number
            authorUserId?: string
          }
        | {
            kind: 'internal'
            targetType: 'issue' | 'goal' | 'project' | 'plan' | 'software-entity'
            targetId: string
            title?: string
            position?: number
            authorUserId?: string
          },
      options?: SdkRequestOptions,
    ): Promise<
      SdkResult<{
        id: string
        kind: 'attachment' | 'external-link' | 'internal'
        title: string
        url: string | null
        target: { type: string; id: string } | null
        position: number
      }>
    >
    list(
      organizationId: string,
      projectId: string,
      options?: SdkRequestOptions,
    ): Promise<
      SdkResult<{
        data: Array<{
          id: string
          kind: 'attachment' | 'external-link' | 'internal'
          title: string
          url: string | null
          target: { type: string; id: string } | null
          position: number
        }>
      }>
    >
  }
  engagements?: {
    linkProject(
      organizationId: string,
      engagementId: string,
      input: {
        projectId: string
        role?: 'primary' | 'affected'
      },
      options?: SdkRequestOptions,
    ): Promise<SdkResult<unknown>>
  }
  extensions?: {
    engagements?: {
      linkProject(
        organizationId: string,
        engagementId: string,
        input: {
          projectId: string
          role?: 'primary' | 'affected'
        },
        options?: SdkRequestOptions,
      ): Promise<SdkResult<unknown>>
    }
  }
}

export type PinnedResourcesReadClients = {
  resourcePins: Pick<GenerationClients['resourcePins'], 'list'>
}

export const projectPinnedResourcesSummarySchema = z.strictObject({
  object: z.literal('projects.delivery-library.project-pins'),
  projectId: nonEmptyStringSchema,
  pinnedResources: z.array(pinnedLibraryResourceSchema),
  pinIds: z.array(nonEmptyStringSchema),
})

export type ProjectPinnedResourcesSummary = z.infer<
  typeof projectPinnedResourcesSummarySchema
>

export function unwrapSdkResult<T>(result: SdkResult<T>, operation: string): T {
  if (result.error !== null) {
    throw new DeliveryLibraryGenerationError(
      result.error.code,
      `Failed to ${operation}: [${result.error.code}] ${result.error.message}`,
      result.error.details,
    )
  }
  return result.data
}

export function clipText(value: string, maxLength: number): string {
  const trimmed = value.trim()
  if (trimmed.length <= maxLength) {
    return trimmed
  }
  if (maxLength <= 3) {
    return trimmed.slice(0, maxLength)
  }
  return `${trimmed.slice(0, maxLength - 3).trimEnd()}...`
}

export async function ensureRequirementWorkItemTypeId(
  clients: GenerationClients,
  organizationId: string,
): Promise<string> {
  const listed = unwrapSdkResult(
    await clients.workItemTypes.list(organizationId),
    'list work item types',
  )
  const existing = listed.data.find(
    (wt) => wt.key === REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS.key && wt.archivedAt === null,
  )
  if (existing) {
    return existing.id
  }

  const created = unwrapSdkResult(
    await clients.workItemTypes.create(organizationId, {
      ...REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS,
    }),
    'create requirement work item type',
  )
  return created.id
}

export function buildExternalPinUrl(pin: PinnedLibraryResource): string {
  const encodedSha = encodeURIComponent(pin.commitSha)
  const url = new URL(`${DELIVERY_LIBRARY_PIN_BASE_URL}/${encodedSha}/${pin.path}`)
  url.searchParams.set('checksum', pin.checksum)
  if (pin.sourceRepositoryId !== DELIVERY_LIBRARY_REPOSITORY_ID) {
    url.searchParams.set('repositoryId', pin.sourceRepositoryId)
  }
  if (pin.upstreamCommitSha) {
    url.searchParams.set('upstreamCommitSha', pin.upstreamCommitSha)
  }
  return url.toString()
}

export function buildExternalPinTitle(pin: PinnedLibraryResource, label: string): string {
  return clipText(`[delivery-library:${pin.kind}:${pin.key}@${pin.commitSha}] ${label}`, 200)
}

function parsePinUrlMetadata(rawUrl: string | null): {
  commitSha: string | null
  path: string | null
  checksum: string | null
  sourceRepositoryId: string | null
  upstreamCommitSha: string | null
} {
  if (!rawUrl) {
    return {
      commitSha: null,
      path: null,
      checksum: null,
      sourceRepositoryId: null,
      upstreamCommitSha: null,
    }
  }

  try {
    const parsed = new URL(rawUrl)
    const sourceRepositoryId = parsed.searchParams.get('repositoryId')
    if (!parsed.pathname.startsWith('/repo/')) {
      return {
        commitSha: null,
        path: null,
        checksum: parsed.searchParams.get('checksum'),
        sourceRepositoryId,
        upstreamCommitSha: parsed.searchParams.get('upstreamCommitSha'),
      }
    }

    const rest = parsed.pathname.slice('/repo/'.length)
    const slashIdx = rest.indexOf('/')
    if (slashIdx <= 0) {
      return {
        commitSha: null,
        path: null,
        checksum: parsed.searchParams.get('checksum'),
        sourceRepositoryId,
        upstreamCommitSha: parsed.searchParams.get('upstreamCommitSha'),
      }
    }

    return {
      commitSha: decodeURIComponent(rest.slice(0, slashIdx)),
      path: rest.slice(slashIdx + 1) || null,
      checksum: parsed.searchParams.get('checksum'),
      sourceRepositoryId,
      upstreamCommitSha: parsed.searchParams.get('upstreamCommitSha'),
    }
  } catch {
    return {
      commitSha: null,
      path: null,
      checksum: null,
      sourceRepositoryId: null,
      upstreamCommitSha: null,
    }
  }
}

/**
 * Reads persisted `ResourcePin` entries for a generated project and recovers
 * the exact pinned Delivery Library commit SHAs.
 */
export async function listProjectPinnedResources(
  clients: PinnedResourcesReadClients,
  organizationId: string,
  projectId: string,
): Promise<ProjectPinnedResourcesSummary> {
  const pinsResponse = unwrapSdkResult(
    await clients.resourcePins.list(organizationId, projectId),
    'list project resource pins',
  )

  const pinIds: string[] = []
  const pinnedByKindKey = new Map<string, PinnedLibraryResource>()

  for (const pin of pinsResponse.data) {
    if (pin.kind !== 'external-link') continue
    const titleMatch = pin.title.match(EXTERNAL_PIN_TITLE_RE)
    const urlMeta = parsePinUrlMetadata(pin.url)
    const isDeliveryUrl = Boolean(pin.url?.startsWith(`${DELIVERY_LIBRARY_PIN_BASE_URL}/`))
    if (!titleMatch && !isDeliveryUrl) continue
    pinIds.push(pin.id)
    if (!titleMatch || !urlMeta.path || !urlMeta.checksum) continue

    const kind = titleMatch[1] as PinnedResourceKind
    const key = titleMatch[2]
    const candidate = pinnedLibraryResourceSchema.safeParse({
      kind,
      key,
      path: urlMeta.path,
      commitSha: urlMeta.commitSha ?? titleMatch[3],
      checksum: urlMeta.checksum,
      sourceRepositoryId: urlMeta.sourceRepositoryId ?? DELIVERY_LIBRARY_REPOSITORY_ID,
      ...(urlMeta.upstreamCommitSha ? { upstreamCommitSha: urlMeta.upstreamCommitSha } : {}),
    })
    if (candidate.success) pinnedByKindKey.set(`${kind}:${key}`, candidate.data)
  }

  return projectPinnedResourcesSummarySchema.parse({
    object: 'projects.delivery-library.project-pins',
    projectId,
    pinnedResources: [...pinnedByKindKey.values()],
    pinIds,
  })
}
