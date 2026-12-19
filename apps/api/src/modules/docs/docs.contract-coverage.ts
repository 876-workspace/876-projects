import {
  CONTRACT_KIND_PUBLICATION,
  DOCS_COVERAGE_VIEWS,
  DOCS_COVERED_CONTRACT_KINDS,
  contractCoverageState,
  emptyCoverageCounts,
  type DocsContractCoverage,
  type DocsContractCoverageCounts,
  type DocsContractCoverageEntry,
  type DocsContractCoverageQuery,
  type DocsCoveredContractKind,
  type DocsErrorReferenceEntry,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { entityDetails, keyContainer } from './docs.reference-contracts.js'

/** The container of an error entity: its key less `/<code>` (codes may hold `/`). */
export function errorService(key: string, code: string): string {
  const body = key.slice(key.indexOf(':') + 1)
  return body.endsWith(`/${code}`)
    ? body.slice(0, -code.length - 1) || '.'
    : keyContainer(key)
}

type Json = Record<string, unknown>

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

const LIVE = { archivedAt: null, NOT: { lifecycle: 'removed' } } as const

export interface ContractItem extends DocsContractCoverageEntry {
  id: string
  details: Json
}

function resourceOf(
  kind: DocsCoveredContractKind,
  name: string,
  details: Json
): string | null {
  switch (kind) {
    case 'api-endpoint':
      return text(details.resource)
    case 'sdk-method':
      return name.includes('.') ? name.split('.')[0]! : null
    case 'sdk-resource':
      return name
    case 'type':
      return 'Types'
    case 'error':
      return text(details.domain)
  }
}

function annotationFields(value: unknown): number {
  const row =
    value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return ['meaning', 'trigger', 'recovery'].filter((key) => text(row[key]))
    .length
}

/**
 * Every discovered contract of a project with its coverage state (D11). A
 * page covers an item only when it is bound to the item's key, so a page
 * bound to a container or resource never covers what sits below it.
 */
export async function loadContractItems(
  tenantId: string,
  projectId: string
): Promise<ContractItem[]> {
  const entities = await prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId,
      kind: { in: [...DOCS_COVERED_CONTRACT_KINDS] },
      ...LIVE,
    },
    select: { id: true, key: true, name: true, kind: true, attributes: true },
  })
  if (entities.length === 0) return []
  const [pages, annotations] = await Promise.all([
    prisma.docsPage.findMany({
      where: {
        tenantId,
        projectId,
        unitKey: { in: entities.map((entity) => entity.key) },
      },
      select: {
        key: true,
        unitKey: true,
        unitStatus: true,
        publishedRevisionId: true,
        archivedAt: true,
        sections: {
          where: { possiblyStale: true },
          select: { id: true },
          take: 1,
        },
      },
    }),
    entities.some((entity) => entity.kind === 'error')
      ? prisma.docsErrorAnnotation.findMany({
          where: { tenantId, projectId },
          select: {
            code: true,
            version: true,
            annotation: true,
            draftAnnotation: true,
          },
        })
      : Promise.resolve([]),
  ])
  const pageByKey = new Map<string, (typeof pages)[number]>()
  for (const page of pages) {
    if (!page.unitKey) continue
    const existing = pageByKey.get(page.unitKey)
    // A live page wins over an archived one with the same key.
    if (!existing || (existing.archivedAt && !page.archivedAt))
      pageByKey.set(page.unitKey, page)
  }
  const annotationByCode = new Map(annotations.map((row) => [row.code, row]))
  return entities.map((entity) => {
    const kind = entity.kind as DocsCoveredContractKind
    const details = entityDetails(entity.attributes)
    const attributes =
      entity.attributes && typeof entity.attributes === 'object'
        ? (entity.attributes as Json)
        : {}
    const page = pageByKey.get(entity.key) ?? null
    const code = kind === 'error' ? (text(details.code) ?? entity.name) : null
    const annotation = code ? annotationByCode.get(code) : undefined
    const state = contractCoverageState({
      kind,
      exclusion: text(details.docsExclusion) ?? text(attributes.docsExclusion),
      page: page
        ? {
            archived: page.archivedAt !== null,
            published: page.publishedRevisionId !== null,
            possiblyStale: page.sections.length > 0,
            thin: page.unitStatus === 'stub',
          }
        : null,
      annotation: annotation
        ? {
            published: annotation.version > 0,
            draft: annotation.draftAnnotation !== null,
            fields: annotationFields(annotation.annotation),
          }
        : null,
    })
    return {
      id: entity.id,
      details,
      entityKey: entity.key,
      name: code ?? entity.name,
      kind,
      publication: CONTRACT_KIND_PUBLICATION[kind],
      resource: resourceOf(kind, entity.name, details),
      state,
      pageKey: page && !page.archivedAt ? page.key : null,
    }
  })
}

function add(counts: DocsContractCoverageCounts, item: ContractItem) {
  counts[item.state] += 1
}

/** Counts by state per publication, kind and resource, and the filtered entries. */
export function summarizeContractCoverage(
  items: readonly ContractItem[],
  query: DocsContractCoverageQuery = {}
): DocsContractCoverage {
  const totals = emptyCoverageCounts()
  const byPublication = new Map<string, DocsContractCoverageCounts>()
  const byKind = new Map<DocsCoveredContractKind, DocsContractCoverageCounts>()
  const byResource = new Map<string, DocsContractCoverageCounts>()
  for (const item of items) {
    add(totals, item)
    const publication =
      byPublication.get(item.publication) ?? emptyCoverageCounts()
    add(publication, item)
    byPublication.set(item.publication, publication)
    const kind = byKind.get(item.kind) ?? emptyCoverageCounts()
    add(kind, item)
    byKind.set(item.kind, kind)
    if (item.resource) {
      const key = `${item.publication}\u0000${item.resource}`
      const resource = byResource.get(key) ?? emptyCoverageCounts()
      add(resource, item)
      byResource.set(key, resource)
    }
  }
  const view = query.view
    ? DOCS_COVERAGE_VIEWS.find((entry) => entry.key === query.view)
    : undefined
  const filtered = items.filter(
    (item) =>
      (!view ||
        (((view.kinds as readonly string[]).length === 0 ||
          (view.kinds as readonly string[]).includes(item.kind)) &&
          (view.states as readonly string[]).includes(item.state))) &&
      (!query.publication || item.publication === query.publication) &&
      (!query.kind || item.kind === query.kind) &&
      (!query.state || item.state === query.state)
  )
  const limit = query.limit ?? 200
  const sorted = [...filtered].sort(
    (a, b) =>
      a.publication.localeCompare(b.publication) ||
      (a.resource ?? '').localeCompare(b.resource ?? '') ||
      a.name.localeCompare(b.name)
  )
  return {
    object: 'projects.docs-contract-coverage',
    totals,
    byPublication: [...byPublication]
      .map(([publication, counts]) => ({ publication, counts }))
      .sort((a, b) => a.publication.localeCompare(b.publication)),
    byKind: DOCS_COVERED_CONTRACT_KINDS.flatMap((kind) => {
      const counts = byKind.get(kind)
      return counts ? [{ kind, counts }] : []
    }),
    byResource: [...byResource]
      .map(([key, counts]) => {
        const [publication, resource] = key.split('\u0000') as [string, string]
        return { publication, resource, counts }
      })
      .sort(
        (a, b) =>
          a.publication.localeCompare(b.publication) ||
          a.resource.localeCompare(b.resource)
      ),
    entries: sorted.slice(0, limit).map((item) => ({
      entityKey: item.entityKey,
      name: item.name,
      kind: item.kind,
      publication: item.publication,
      resource: item.resource,
      state: item.state,
      pageKey: item.pageKey,
    })),
    hasMore: sorted.length > limit,
  }
}

/**
 * The error reference (D05): every error code with its status, category,
 * retryability, owner, annotation and coverage state, and the endpoints
 * that raise it with the SDK methods that implement those endpoints.
 */
export async function errorReference(
  tenantId: string,
  projectId: string,
  items?: readonly ContractItem[]
): Promise<DocsErrorReferenceEntry[]> {
  const all = items ?? (await loadContractItems(tenantId, projectId))
  const errors = all.filter((item) => item.kind === 'error')
  if (errors.length === 0) return []
  const endpoints = new Map(
    all
      .filter((item) => item.kind === 'api-endpoint')
      .map((item) => [item.id, item])
  )
  const methods = new Map(
    all
      .filter((item) => item.kind === 'sdk-method')
      .map((item) => [item.id, item])
  )
  const [raises, implementsRows, annotations] = await Promise.all([
    prisma.softwareEntityRelation.findMany({
      where: {
        tenantId,
        type: 'raises',
        toEntityId: { in: errors.map((error) => error.id) },
      },
      select: { fromEntityId: true, toEntityId: true },
    }),
    prisma.softwareEntityRelation.findMany({
      where: {
        tenantId,
        type: 'implements',
        toEntityId: { in: [...endpoints.keys()] },
      },
      select: { fromEntityId: true, toEntityId: true },
    }),
    prisma.docsErrorAnnotation.findMany({
      where: { tenantId, projectId },
      select: { code: true, version: true, annotation: true },
    }),
  ])
  const raisedBy = new Map<string, string[]>()
  for (const row of raises)
    raisedBy.set(row.toEntityId, [
      ...(raisedBy.get(row.toEntityId) ?? []),
      row.fromEntityId,
    ])
  const implementedBy = new Map<string, string[]>()
  for (const row of implementsRows)
    implementedBy.set(row.toEntityId, [
      ...(implementedBy.get(row.toEntityId) ?? []),
      row.fromEntityId,
    ])
  const annotationByCode = new Map(
    annotations
      .filter((row) => row.version > 0)
      .map((row) => [row.code, row.annotation as Json])
  )
  return errors
    .map((error) => {
      const details = error.details
      const endpointRows = (raisedBy.get(error.id) ?? [])
        .map((id) => endpoints.get(id))
        .filter((item): item is ContractItem => Boolean(item))
      const methodRows = [
        ...new Set(
          endpointRows.flatMap(
            (endpoint) => implementedBy.get(endpoint.id) ?? []
          )
        ),
      ]
        .map((id) => methods.get(id))
        .filter((item): item is ContractItem => Boolean(item))
      const annotation = annotationByCode.get(error.name)
      return {
        code: error.name,
        domain: text(details.domain),
        service: errorService(error.entityKey, error.name),
        status: typeof details.status === 'number' ? details.status : null,
        category: text(details.category),
        retryable:
          typeof details.retryable === 'boolean' ? details.retryable : null,
        message: text(details.message),
        sdkName: details.source === 'class' ? text(details.symbol) : null,
        annotation: annotation
          ? {
              meaning: text(annotation.meaning),
              trigger: text(annotation.trigger),
              recovery: text(annotation.recovery),
              notes: text(annotation.notes),
            }
          : null,
        state: error.state,
        endpoints: endpointRows
          .map((endpoint) => ({
            entityKey: endpoint.entityKey,
            method: text(endpoint.details.method),
            path: text(endpoint.details.path),
            pageKey: endpoint.pageKey,
          }))
          .sort((a, b) => (a.path ?? '').localeCompare(b.path ?? '')),
        sdkMethods: methodRows
          .map((method) => ({
            entityKey: method.entityKey,
            name: method.name,
            pageKey: method.pageKey,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }
    })
    .sort((a, b) => a.code.localeCompare(b.code))
}
