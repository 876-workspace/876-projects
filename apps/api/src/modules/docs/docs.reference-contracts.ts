import {
  API_INTRODUCTION_SECTIONS,
  apiIntroduction,
  sdkQualifiedName,
  sdkResultDelivery,
  sdkSetup,
  type ApiIntroductionEvidence,
  type DocsApiIntroductionSection,
  type DocsEndpointContract,
  type DocsPublicationDetail,
  type DocsSdkContract,
  type DocsSdkSetupSection,
  type SdkResultDelivery,
  type SdkSetupEvidence,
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

/** `<prefix>:<container>/<name>` → container (Phase 4 keys). */
export function keyContainer(key: string): string {
  const body = key.slice(key.indexOf(':') + 1)
  const slash = body.lastIndexOf('/')
  return slash < 0 ? '.' : body.slice(0, slash) || '.'
}

const TYPE_NAME = /\b[A-Z][A-Za-z0-9_]*\b/g
const BUILT_IN = new Set([
  'Promise',
  'Array',
  'Record',
  'Partial',
  'Readonly',
  'Pick',
  'Omit',
  'Required',
  'Date',
  'Map',
  'Set',
  'ReadonlyArray',
  'AbortSignal',
])

/** The first exported type a type string names, among the known ones. */
export function namedType(
  type: string | null | undefined,
  known: ReadonlyMap<string, string>
): string | null {
  for (const match of (type ?? '').matchAll(TYPE_NAME)) {
    const name = match[0]
    if (!BUILT_IN.has(name) && known.has(name)) return known.get(name)!
  }
  return null
}

/** Page keys of the pages bound to these unit keys. */
async function pageKeysByUnitKey(
  tenantId: string,
  projectId: string,
  unitKeys: readonly string[]
): Promise<Map<string, string>> {
  if (unitKeys.length === 0) return new Map()
  const rows = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      unitKey: { in: [...unitKeys] },
      archivedAt: null,
    },
    select: { key: true, unitKey: true },
  })
  return new Map(
    rows.flatMap((row) => (row.unitKey ? [[row.unitKey, row.key]] : []))
  )
}

/** Type name → type page key, for the types of one SDK container. */
async function typePages(
  tenantId: string,
  projectId: string,
  container: string
): Promise<Map<string, string>> {
  const types = await prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId,
      kind: 'type',
      key: { startsWith: `type:${container}/` },
      ...LIVE,
    },
    select: { key: true, name: true },
  })
  const pages = await pageKeysByUnitKey(
    tenantId,
    projectId,
    types.map((type) => type.key)
  )
  return new Map(
    types.flatMap((type) => {
      const page = pages.get(type.key)
      return page ? [[type.name, page]] : []
    })
  )
}

function parameterList(details: Json) {
  const list = details.parameters
  if (!Array.isArray(list)) return []
  return list.flatMap((entry) => {
    const row = record(entry)
    const name = text(row?.name)
    if (!name) return []
    return [
      {
        name,
        type: text(row?.type) ?? 'unknown',
        required: row?.required !== false,
        default: text(row?.default),
      },
    ]
  })
}

/**
 * The contract behind an SDK method page (D05): signature, parameters and
 * return type linked to written type pages, how the result arrives, the
 * endpoint it `implements` and the codes that endpoint raises.
 */
export async function sdkMethodContract(
  tenantId: string,
  projectId: string,
  unitKey: string
): Promise<DocsSdkContract | null> {
  const entity = await prisma.softwareEntity.findFirst({
    where: { tenantId, projectId, key: unitKey, kind: 'sdk-method', ...LIVE },
    select: { id: true, key: true, name: true, attributes: true },
  })
  if (!entity) return null
  const container = keyContainer(entity.key)
  const details = entityDetails(entity.attributes)
  const [sdk, types, relations] = await Promise.all([
    prisma.softwareEntity.findFirst({
      where: {
        tenantId,
        projectId,
        kind: 'sdk',
        key: { startsWith: `sdk:${container}/` },
        ...LIVE,
      },
      select: { attributes: true },
    }),
    typePages(tenantId, projectId, container),
    prisma.softwareEntityRelation.findMany({
      where: { tenantId, fromEntityId: entity.id, type: 'implements' },
      select: {
        toEntity: {
          select: {
            id: true,
            key: true,
            kind: true,
            attributes: true,
            lifecycle: true,
          },
        },
      },
    }),
  ])
  const target = relations
    .map((relation) => relation.toEntity)
    .find((to) => to.kind === 'api-endpoint' && to.lifecycle !== 'removed')
  const endpointDetails = target ? entityDetails(target.attributes) : {}
  const [endpointContractRow, endpointPages] = target
    ? await Promise.all([
        endpointContract(tenantId, projectId, target.key),
        pageKeysByUnitKey(tenantId, projectId, [target.key]),
      ])
    : [null, new Map<string, string>()]
  const returns = text(details.returns)
  const client = sdk ? text(entityDetails(sdk.attributes).client) : null
  return {
    kind: 'sdk-method',
    entityKey: entity.key,
    qualifiedName: sdkQualifiedName(client, entity.name),
    signature: text(details.signature),
    parameters: parameterList(details).map((parameter) => ({
      ...parameter,
      typePageKey: namedType(parameter.type, types),
    })),
    returns: {
      type: returns,
      typePageKey: namedType(returns, types),
      delivery: sdkResultDelivery(returns),
    },
    endpoint: target
      ? {
          entityKey: target.key,
          method: text(endpointDetails.method),
          path: text(endpointDetails.path),
          pageKey: endpointPages.get(target.key) ?? null,
        }
      : null,
    raises: endpointContractRow?.raises ?? [],
  }
}

const LITERAL = /^\s*(?:'[^']*'|"[^"]*"|true|false|\d+)\s*$/

/**
 * The contract behind a type page (D05): properties with optionality and
 * nullability, enum or union members, and the discriminator when every
 * variant of a union sets the same property to a literal.
 */
export async function typeContract(
  tenantId: string,
  projectId: string,
  unitKey: string
): Promise<DocsSdkContract | null> {
  const entity = await prisma.softwareEntity.findFirst({
    where: { tenantId, projectId, key: unitKey, kind: 'type', ...LIVE },
    select: { key: true, name: true, attributes: true },
  })
  if (!entity) return null
  const details = entityDetails(entity.attributes)
  const types = await typePages(tenantId, projectId, keyContainer(entity.key))
  const properties = Array.isArray(details.properties)
    ? details.properties.flatMap((entry) => {
        const row = record(entry)
        const name = text(row?.name)
        if (!name) return []
        const type = text(row?.type) ?? 'unknown'
        return [
          {
            name,
            type,
            required: row?.required !== false,
            nullable: /\bnull\b/.test(type),
            typePageKey: namedType(type, types),
          },
        ]
      })
    : []
  const members = Array.isArray(details.members)
    ? details.members.flatMap((value) =>
        typeof value === 'string' && value.trim()
          ? [{ value: value.trim(), typePageKey: namedType(value, types) }]
          : []
      )
    : []
  return {
    kind: 'type',
    entityKey: entity.key,
    name: entity.name,
    typeKind: text(details.kind),
    properties,
    members,
    discriminator: unionDiscriminator(members.map((member) => member.value)),
  }
}

/**
 * The property every object variant of a union sets to its own literal,
 * such as `status` in `{ status: 'ok'; … } | { status: 'error'; … }`.
 */
export function unionDiscriminator(variants: readonly string[]): string | null {
  if (variants.length < 2) return null
  const literalKeys = variants.map((variant) => {
    const keys = new Set<string>()
    const body = variant.trim().replace(/^\{|\}$/g, '')
    for (const part of body.split(/[;,](?![^{]*\})/)) {
      const [name, ...rest] = part.split(':')
      const key = name?.trim().replace(/\?$/, '')
      if (key && LITERAL.test(rest.join(':'))) keys.add(key)
    }
    return keys
  })
  const [first, ...others] = literalKeys
  for (const key of first ?? [])
    if (others.every((keys) => keys.has(key))) return key
  return null
}

const PAGE_PARAMETER =
  /^(?:cursor|limit|page|pageSize|startingAfter|after|before)$/i

/** What discovery stored about the SDKs of a project, for set-up pages. */
export async function sdkSetupEvidence(
  tenantId: string,
  projectId: string,
  subjectContainer: string | null
): Promise<SdkSetupEvidence> {
  const scoped = (kind: string) => ({
    tenantId,
    projectId,
    kind,
    ...(subjectContainer
      ? { key: { startsWith: `${kind}:${subjectContainer}/` } }
      : {}),
    ...LIVE,
  })
  const [sdk, resources, methods, typeCount, errorCount] = await Promise.all([
    prisma.softwareEntity.findFirst({
      where: scoped('sdk'),
      select: { name: true, attributes: true },
    }),
    prisma.softwareEntity.findMany({
      where: scoped('sdk-resource'),
      select: { name: true },
    }),
    prisma.softwareEntity.findMany({
      where: scoped('sdk-method'),
      select: { name: true, attributes: true },
    }),
    prisma.softwareEntity.count({ where: scoped('type') }),
    prisma.softwareEntity.count({
      where: { tenantId, projectId, kind: 'error', ...LIVE },
    }),
  ])
  const sdkDetails = sdk ? entityDetails(sdk.attributes) : {}
  const deliveries: Partial<Record<SdkResultDelivery, number>> = {}
  const paging: string[] = []
  for (const method of methods) {
    const details = entityDetails(method.attributes)
    const delivery = sdkResultDelivery(text(details.returns))
    if (delivery) deliveries[delivery] = (deliveries[delivery] ?? 0) + 1
    if (parameterList(details).some((p) => PAGE_PARAMETER.test(p.name)))
      paging.push(method.name)
  }
  return {
    packageName: text(sdkDetails.package) ?? sdk?.name ?? null,
    packageVersion: text(sdkDetails.version),
    client: text(sdkDetails.client),
    entries: Array.isArray(sdkDetails.entries)
      ? sdkDetails.entries.filter((e): e is string => typeof e === 'string')
      : [],
    methodCount: methods.length,
    resourceNames: resources.map((resource) => resource.name).sort(),
    typeCount,
    deliveries,
    pagingMethods: paging.sort(),
    errorCount,
  }
}

/** SDK set-up sections, each pointing at a written page that covers it. */
export function setupWithPages(
  evidence: SdkSetupEvidence,
  pages: readonly { key: string; title: string }[]
): DocsSdkSetupSection[] {
  const byTitle = new Map(
    pages.map((page) => [page.title.trim().toLowerCase(), page.key])
  )
  const bySlug = new Map(
    pages.map((page) => [page.key.split('/').pop()!.toLowerCase(), page.key])
  )
  return sdkSetup(evidence).map((section) => ({
    ...section,
    pageKey:
      bySlug.get(section.key) ??
      byTitle.get(section.title.toLowerCase()) ??
      null,
  }))
}

/**
 * Endpoints no SDK method `implements` (D05), less those whose discovery
 * details record an SDK exclusion reason (`sdkExclusion`).
 */
export async function uncoveredEndpoints(
  tenantId: string,
  projectId: string
): Promise<NonNullable<DocsPublicationDetail['uncoveredEndpoints']>> {
  const endpoints = await prisma.softwareEntity.findMany({
    where: { tenantId, projectId, kind: 'api-endpoint', ...LIVE },
    select: { id: true, key: true, attributes: true },
  })
  if (endpoints.length === 0) return []
  const implemented = new Set(
    (
      await prisma.softwareEntityRelation.findMany({
        where: {
          tenantId,
          type: 'implements',
          toEntityId: { in: endpoints.map((endpoint) => endpoint.id) },
        },
        select: { toEntityId: true },
      })
    ).map((relation) => relation.toEntityId)
  )
  const open = endpoints.filter((endpoint) => {
    if (implemented.has(endpoint.id)) return false
    const details = entityDetails(endpoint.attributes)
    return !text(details.sdkExclusion)
  })
  const pages = await pageKeysByUnitKey(
    tenantId,
    projectId,
    open.map((endpoint) => endpoint.key)
  )
  return open
    .map((endpoint) => {
      const details = entityDetails(endpoint.attributes)
      return {
        entityKey: endpoint.key,
        method: text(details.method),
        path: text(details.path),
        pageKey: pages.get(endpoint.key) ?? null,
      }
    })
    .sort(
      (a, b) =>
        (a.path ?? '').localeCompare(b.path ?? '') ||
        (a.method ?? '').localeCompare(b.method ?? '')
    )
}
