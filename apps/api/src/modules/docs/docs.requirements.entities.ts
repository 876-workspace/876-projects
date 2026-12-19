import {
  CONTRACT_ENTITY_UNIT_KIND,
  CONTRACT_KIND_PUBLICATION,
  compactDocsTemplate,
  missingDocsFields,
  type ContractEntityKind,
  type DocsCheckUnitsResult,
  type DocsDepth,
  type DocsGate,
  type DocsSetKey,
  type DocsUnitKind,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { loadContractItems } from './docs.contract-coverage.js'
import { candidateSlug } from './docs.publications.repository.js'
import { keyContainer } from './docs.reference-contracts.js'

type RequiredChange = DocsCheckUnitsResult['requiredChanges'][number]

/** A discovered contract entity, as the planner reads it. */
export interface PlannedEntity {
  id: string
  key: string
  kind: string
  name: string
  updatedAt: number
}

export interface PlannedPage {
  key: string
  unitKind: string | null
  fields: Record<string, unknown>
  updatedAt: number
  hasDraft: boolean
}

export interface PlanInput {
  /** Entities bound to the changed paths, with the paths each one matched. */
  affected: readonly (PlannedEntity & { paths: readonly string[] })[]
  /** `uses-type`, `implements` and `raises` targets by source entity id. */
  related: ReadonlyMap<
    string,
    readonly {
      type: 'uses-type' | 'implements' | 'raises'
      entity: PlannedEntity
    }[]
  >
  pages: ReadonlyMap<string, PlannedPage>
  /** Coverage state by entity key (Phase 10). */
  states: ReadonlyMap<string, string>
  publications: readonly {
    kind: string
    slug: string
    subjectKey: string | null
  }[]
  depth: DocsDepth
  gate: DocsGate
}

function unitKindOf(kind: string): DocsUnitKind | null {
  return kind in CONTRACT_ENTITY_UNIT_KIND
    ? CONTRACT_ENTITY_UNIT_KIND[kind as ContractEntityKind]
    : null
}

function publicationFor(
  entity: PlannedEntity,
  publications: PlanInput['publications']
): RequiredChange['publication'] | null {
  if (!(entity.kind in CONTRACT_KIND_PUBLICATION)) return null
  const kind =
    CONTRACT_KIND_PUBLICATION[
      entity.kind as keyof typeof CONTRACT_KIND_PUBLICATION
    ]
  const container = keyContainer(entity.key)
  const found =
    publications.find(
      (publication) =>
        publication.kind === kind && publication.subjectKey === container
    ) ??
    publications.find(
      (publication) =>
        publication.kind === kind && publication.subjectKey === null
    ) ??
    publications.find((publication) => publication.kind === kind)
  return found
    ? { kind, slug: found.slug, exists: true }
    : { kind, slug: candidateSlug(kind as DocsSetKey, null, 1), exists: false }
}

/**
 * The exact documentation work for a change (D05, D09). Each affected entity
 * is created when it has no page, updated when it changed after its page,
 * otherwise verified. An affected SDK method also needs the parameter and
 * return types it uses that have no page, the endpoint it implements when
 * that endpoint is undocumented, and the new error codes that endpoint
 * raises; an affected endpoint needs its new error codes. Nothing else.
 */
export function planRequiredChanges(input: PlanInput): {
  requiredChanges: RequiredChange[]
  completionBlocked: boolean
} {
  const changes = new Map<string, RequiredChange>()
  const add = (entity: PlannedEntity, reason: string, direct: boolean) => {
    if (changes.has(entity.key)) return
    const unitKind = unitKindOf(entity.kind)
    const publication = publicationFor(entity, input.publications)
    if (!unitKind || !publication) return
    const page = input.pages.get(entity.key) ?? null
    const action: RequiredChange['action'] = !page
      ? 'create'
      : direct && entity.updatedAt > page.updatedAt
        ? 'update'
        : 'verify'
    const missingFields = page
      ? missingDocsFields(unitKind, page.fields, input.depth)
      : missingDocsFields(unitKind, {}, input.depth)
    changes.set(entity.key, {
      entityKey: entity.key,
      kind: entity.kind,
      unitKind,
      action,
      publication,
      pageKey: page?.key ?? null,
      missingFields,
      template: compactDocsTemplate(unitKind, input.depth),
      reason,
      satisfied:
        Boolean(page?.hasDraft) ||
        (action === 'verify' && missingFields.length === 0),
    })
  }
  const undocumented = (entity: PlannedEntity) =>
    (input.states.get(entity.key) ?? 'missing') === 'missing'
  const newErrors = (endpoint: PlannedEntity, because: string) => {
    for (const relation of input.related.get(endpoint.id) ?? [])
      if (relation.type === 'raises' && undocumented(relation.entity))
        add(
          relation.entity,
          `${because} raises ${relation.entity.name}, which has no reference entry.`,
          false
        )
  }
  for (const entity of input.affected)
    add(entity, `${entity.name} changed in ${entity.paths.join(', ')}.`, true)
  for (const entity of input.affected) {
    if (entity.kind === 'sdk-method') {
      for (const relation of input.related.get(entity.id) ?? []) {
        if (relation.type === 'uses-type' && undocumented(relation.entity))
          add(
            relation.entity,
            `${entity.name} uses ${relation.entity.name}, which has no page.`,
            false
          )
        if (relation.type === 'implements') {
          if (undocumented(relation.entity))
            add(
              relation.entity,
              `${entity.name} calls ${relation.entity.name}, which is undocumented.`,
              false
            )
          newErrors(relation.entity, relation.entity.name)
        }
      }
    }
    if (entity.kind === 'api-endpoint') newErrors(entity, entity.name)
  }
  const requiredChanges = [...changes.values()]
  return {
    requiredChanges,
    completionBlocked:
      input.gate !== 'off' &&
      requiredChanges.some((change) => !change.satisfied),
  }
}

const LIVE = { archivedAt: null, NOT: { lifecycle: 'removed' } } as const
const PLANNED_KINDS = [
  'api-endpoint',
  'sdk-resource',
  'sdk-method',
  'type',
  'error',
]

function planned(row: {
  id: string
  key: string
  kind: string
  name: string
  updatedAt: bigint
}): PlannedEntity {
  return {
    id: row.id,
    key: row.key,
    kind: row.kind,
    name: row.name,
    updatedAt: Number(row.updatedAt),
  }
}

/** Contract entities whose discovery bindings point at the changed paths. */
export async function entitiesForPaths(
  tenantId: string,
  projectId: string,
  paths: readonly string[]
): Promise<(PlannedEntity & { paths: string[] })[]> {
  if (paths.length === 0) return []
  const bindings = await prisma.softwareBinding.findMany({
    where: { tenantId, locator: { in: [...paths] } },
    select: { id: true, locator: true },
  })
  if (bindings.length === 0) return []
  const links = await prisma.softwareBindingLink.findMany({
    where: {
      tenantId,
      projectId,
      ownerType: 'software-entity',
      bindingId: { in: bindings.map((binding) => binding.id) },
    },
    select: { ownerId: true, bindingId: true },
  })
  const locatorById = new Map(
    bindings.map((binding) => [binding.id, binding.locator])
  )
  const pathsByEntity = new Map<string, Set<string>>()
  for (const link of links) {
    const set = pathsByEntity.get(link.ownerId) ?? new Set<string>()
    set.add(locatorById.get(link.bindingId)!)
    pathsByEntity.set(link.ownerId, set)
  }
  if (pathsByEntity.size === 0) return []
  const entities = await prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId,
      id: { in: [...pathsByEntity.keys()] },
      kind: { in: PLANNED_KINDS },
      ...LIVE,
    },
    select: { id: true, key: true, kind: true, name: true, updatedAt: true },
  })
  return entities
    .map((entity) => ({
      ...planned(entity),
      paths: [...(pathsByEntity.get(entity.id) ?? [])].sort(),
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
}

/** `uses-type`, `implements` and `raises` targets of the given entities, one hop. */
async function relatedEntities(
  tenantId: string,
  ids: readonly string[]
): Promise<PlanInput['related']> {
  const related = new Map<
    string,
    { type: 'uses-type' | 'implements' | 'raises'; entity: PlannedEntity }[]
  >()
  let frontier = [...ids]
  // Two hops: method → endpoint, then endpoint → error codes.
  for (let hop = 0; hop < 2 && frontier.length > 0; hop++) {
    const rows = await prisma.softwareEntityRelation.findMany({
      where: {
        tenantId,
        fromEntityId: { in: frontier },
        type: { in: ['uses-type', 'implements', 'raises'] },
      },
      select: {
        fromEntityId: true,
        type: true,
        toEntity: {
          select: {
            id: true,
            key: true,
            kind: true,
            name: true,
            updatedAt: true,
            lifecycle: true,
          },
        },
      },
    })
    const next: string[] = []
    for (const row of rows) {
      if (row.toEntity.lifecycle === 'removed') continue
      const list = related.get(row.fromEntityId) ?? []
      list.push({
        type: row.type as 'uses-type' | 'implements' | 'raises',
        entity: planned(row.toEntity),
      })
      related.set(row.fromEntityId, list)
      if (row.type === 'implements') next.push(row.toEntity.id)
    }
    frontier = next
  }
  return related
}

/**
 * The entity part of docs.check (D05, D09, D10): affected entities, the
 * required changes with their publications, unrelated gaps (never
 * blocking) and whether completion is blocked.
 */
export async function entityCheck(input: {
  tenantId: string
  projectId: string
  paths: readonly string[]
  depth: DocsDepth
  gate: DocsGate
  pages: readonly {
    id: string
    unitKey: string | null
    unitKind: string | null
    fields?: unknown
  }[]
}): Promise<
  Pick<
    DocsCheckUnitsResult,
    | 'affectedEntities'
    | 'requiredChanges'
    | 'unrelatedGaps'
    | 'completionBlocked'
  > & { boundPaths: Set<string> }
> {
  const { tenantId, projectId } = input
  const affected = await entitiesForPaths(tenantId, projectId, input.paths)
  const [related, items, publications, pageRows] = await Promise.all([
    relatedEntities(
      tenantId,
      affected.map((entity) => entity.id)
    ),
    loadContractItems(tenantId, projectId),
    prisma.docsPublication.findMany({
      where: { tenantId, projectId },
      select: {
        kind: true,
        slug: true,
        subjectEntity: { select: { key: true } },
      },
    }),
    prisma.docsPage.findMany({
      where: {
        tenantId,
        projectId,
        unitKey: { not: null },
        archivedAt: null,
      },
      select: {
        id: true,
        key: true,
        unitKey: true,
        updatedAt: true,
        revisions: {
          where: { state: 'draft' },
          select: { id: true },
          take: 1,
        },
      },
    }),
  ])
  const fieldsByPageId = new Map(
    input.pages.map((page) => [
      page.id,
      page.fields && typeof page.fields === 'object'
        ? (page.fields as Record<string, unknown>)
        : {},
    ])
  )
  const pages = new Map<string, PlannedPage>()
  for (const row of pageRows)
    if (row.unitKey)
      pages.set(row.unitKey, {
        key: row.key,
        unitKind: null,
        fields: fieldsByPageId.get(row.id) ?? {},
        updatedAt: Number(row.updatedAt),
        hasDraft: row.revisions.length > 0,
      })
  const plan = planRequiredChanges({
    affected,
    related,
    pages,
    states: new Map(items.map((item) => [item.entityKey, item.state])),
    publications: publications.map((publication) => ({
      kind: publication.kind,
      slug: publication.slug,
      subjectKey: publication.subjectEntity?.key ?? null,
    })),
    depth: input.depth,
    gate: input.gate,
  })
  const required = new Set(
    plan.requiredChanges.map((change) => change.entityKey)
  )
  const gaps = items.filter(
    (item) =>
      !required.has(item.entityKey) &&
      (item.state === 'missing' || item.state === 'outdated')
  )
  return {
    affectedEntities: affected.map((entity) => ({
      entityKey: entity.key,
      kind: entity.kind,
      name: entity.name,
      paths: entity.paths,
    })),
    requiredChanges: plan.requiredChanges,
    unrelatedGaps: {
      count: gaps.length,
      items: gaps.slice(0, 20).map((item) => ({
        entityKey: item.entityKey,
        kind: item.kind,
        state: item.state,
      })),
    },
    completionBlocked: plan.completionBlocked,
    boundPaths: new Set(affected.flatMap((entity) => entity.paths)),
  }
}

/**
 * Run drafts whose contract entity changed after the draft was written
 * (D05): the entity was rediscovered with a new shape between the branch
 * and the merge, so the draft describes an older contract.
 */
export async function outdatedDrafts(
  tenantId: string,
  projectId: string,
  drafts: readonly {
    id: string
    createdAt: bigint
    page: { unitKey: string | null }
  }[]
): Promise<Set<string>> {
  const keys = [
    ...new Set(
      drafts.flatMap((draft) =>
        draft.page.unitKey ? [draft.page.unitKey] : []
      )
    ),
  ]
  if (keys.length === 0) return new Set()
  const entities = await prisma.softwareEntity.findMany({
    where: {
      tenantId,
      projectId,
      key: { in: keys },
      kind: { in: PLANNED_KINDS },
    },
    select: { key: true, updatedAt: true },
  })
  const changedAt = new Map(
    entities.map((entity) => [entity.key, entity.updatedAt])
  )
  return new Set(
    drafts
      .filter((draft) => {
        const at = draft.page.unitKey
          ? changedAt.get(draft.page.unitKey)
          : undefined
        return at !== undefined && at > draft.createdAt
      })
      .map((draft) => draft.id)
  )
}
