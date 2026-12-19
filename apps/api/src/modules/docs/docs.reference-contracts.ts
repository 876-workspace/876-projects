import {
  API_INTRODUCTION_SECTIONS,
  apiIntroduction,
  type ApiIntroductionEvidence,
  type DocsApiIntroductionSection,
  type DocsEndpointContract,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'

type Json = Record<string, unknown>

function record(value: unknown): Json | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : null
}

/** The discovery details stored on a contract entity (Phase 4). */
export function entityDetails(attributes: unknown): Json {
  return record(record(attributes)?.details) ?? {}
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

const LIVE = { archivedAt: null, NOT: { lifecycle: 'removed' } } as const

/**
 * The contract behind an endpoint page (D04): the `api-endpoint` entity whose
 * key is the page's unit key, the codes it `raises` and the SDK methods that
 * `implements` it. Null when discovery has not stored that endpoint.
 */
export async function endpointContract(
  tenantId: string,
  projectId: string,
  unitKey: string
): Promise<DocsEndpointContract | null> {
  const entity = await prisma.softwareEntity.findFirst({
    where: { tenantId, projectId, key: unitKey, kind: 'api-endpoint', ...LIVE },
    select: { id: true, key: true },
  })
  if (!entity) return null
  const relations = await prisma.softwareEntityRelation.findMany({
    where: {
      tenantId,
      OR: [
        { fromEntityId: entity.id, type: 'raises' },
        { toEntityId: entity.id, type: 'implements' },
      ],
    },
    select: {
      type: true,
      fromEntity: {
        select: {
          key: true,
          name: true,
          kind: true,
          attributes: true,
          lifecycle: true,
        },
      },
      toEntity: {
        select: {
          key: true,
          name: true,
          kind: true,
          attributes: true,
          lifecycle: true,
        },
      },
    },
  })
  const raises: DocsEndpointContract['raises'] = []
  const sdkMethods: DocsEndpointContract['sdkMethods'] = []
  for (const relation of relations) {
    if (relation.type === 'raises') {
      const error = relation.toEntity
      if (error.kind !== 'error' || error.lifecycle === 'removed') continue
      const details = entityDetails(error.attributes)
      raises.push({
        code: text(details.code) ?? error.name,
        status: typeof details.status === 'number' ? details.status : null,
        message: text(details.message),
      })
    } else {
      const method = relation.fromEntity
      if (method.kind !== 'sdk-method' || method.lifecycle === 'removed')
        continue
      sdkMethods.push({
        key: method.key,
        name: method.name,
        signature: text(entityDetails(method.attributes).signature),
      })
    }
  }
  raises.sort(
    (a, b) =>
      (a.status ?? 999) - (b.status ?? 999) || a.code.localeCompare(b.code)
  )
  sdkMethods.sort((a, b) => a.name.localeCompare(b.name))
  return { entityKey: entity.key, raises, sdkMethods }
}

const PAGING = new Set([
  'limit',
  'cursor',
  'starting_after',
  'ending_before',
  'page',
  'page_size',
  'pagesize',
  'per_page',
  'offset',
])

function parameters(details: Json): { name: string; in: string }[] {
  const list = details.parameters ?? details.params
  if (!Array.isArray(list)) return []
  return list.flatMap((entry) => {
    const row = record(entry)
    const name = text(row?.name)
    return name ? [{ name, in: text(row?.in) ?? '' }] : []
  })
}

/**
 * What the stored graph says about an API, for its introduction (D04). Only
 * stored facts are read: endpoints, their parameters, error codes, SDK
 * packages and documented events.
 */
export async function apiIntroductionEvidence(
  tenantId: string,
  projectId: string,
  projectName: string
): Promise<ApiIntroductionEvidence> {
  const [entities, eventCount] = await Promise.all([
    prisma.softwareEntity.findMany({
      where: {
        tenantId,
        projectId,
        kind: { in: ['api-endpoint', 'error', 'sdk'] },
        ...LIVE,
      },
      select: { kind: true, name: true, attributes: true },
    }),
    prisma.docsPage.count({
      where: { tenantId, projectId, unitKind: 'event', archivedAt: null },
    }),
  ])
  const resources = new Set<string>()
  const versions = new Set<string>()
  const auth = new Set<string>()
  const paging = new Set<string>()
  const idempotency = new Set<string>()
  const rateLimits = new Set<string>()
  const requestIds = new Set<string>()
  const sdks = new Set<string>()
  let endpointCount = 0
  let errorCount = 0
  let organizationScoped = false
  for (const entity of entities) {
    const details = entityDetails(entity.attributes)
    if (entity.kind === 'api-endpoint') {
      endpointCount += 1
      const resource = text(details.resource)
      if (resource) resources.add(resource)
      const path = text(details.path) ?? ''
      const first = path.split('/').filter(Boolean)[0]
      if (first && /^v\d+(?:\.\d+)?$/i.test(first)) versions.add(first)
      if (/\/(?:organizations|orgs)\/(?::|\{)/i.test(path))
        organizationScoped = true
      const scheme = text(details.auth)
      if (scheme) auth.add(scheme)
      for (const parameter of parameters(details)) {
        const name = parameter.name.toLowerCase()
        if (parameter.in === 'query' && PAGING.has(name))
          paging.add(parameter.name)
        if (parameter.in === 'header' && name.includes('idempotency'))
          idempotency.add(parameter.name)
      }
      const headers = details.responseHeaders
      if (Array.isArray(headers))
        for (const header of headers)
          if (typeof header === 'string' && /request-?id/i.test(header))
            requestIds.add(header)
    } else if (entity.kind === 'error') {
      errorCount += 1
      if (details.status === 429)
        rateLimits.add(text(details.code) ?? entity.name)
    } else {
      sdks.add(text(details.package) ?? entity.name)
    }
  }
  const sorted = (values: Set<string>) => [...values].sort()
  return {
    projectName,
    endpointCount,
    resourceNames: sorted(resources),
    versionPrefixes: sorted(versions),
    baseUrls: [],
    authSchemes: sorted(auth),
    organizationScoped,
    paginationParameters: sorted(paging),
    idempotencyHeaders: sorted(idempotency),
    rateLimitCodes: sorted(rateLimits),
    requestIdHeaders: sorted(requestIds),
    errorCount,
    eventCount,
    sdkNames: sorted(sdks),
  }
}

/**
 * The introduction sections of an API reference publication, each pointing
 * at a written page of the publication when one covers it (same last key
 * segment or same title).
 */
export function introductionWithPages(
  evidence: ApiIntroductionEvidence,
  pages: readonly { key: string; title: string }[]
): DocsApiIntroductionSection[] {
  const byTitle = new Map(
    pages.map((page) => [page.title.trim().toLowerCase(), page.key])
  )
  const bySlug = new Map(
    pages.map((page) => [page.key.split('/').pop()!.toLowerCase(), page.key])
  )
  return apiIntroduction(evidence).map((section) => ({
    ...section,
    pageKey:
      bySlug.get(section.key) ??
      byTitle.get(section.title.toLowerCase()) ??
      null,
  }))
}

export const API_INTRODUCTION_KEYS = API_INTRODUCTION_SECTIONS.map(
  (section) => section.key
)
