import type { DocsUnitKind, SoftwareEntityKind } from '@876/projects/contracts'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import { prisma } from '../../db/index.js'
import { listUndecidedStatements } from '../software/index.js'
import { scopeLiteralPrefix } from './docs.brief.js'
import { parseFieldsMarkdown } from './docs.catalog.js'
import { ownerEntitiesForPaths } from './docs.requirements.repository.js'

export const KNOWN_MAX_ENTITIES = 10
export const KNOWN_MAX_PAGES_PER_ENTITY = 8

export interface KnownEntity {
  entityId: string
  kind: SoftwareEntityKind
  name: string
  pages: Array<{ unitKey: string; kind: DocsUnitKind; status: string }>
  pageCount: number
  decisions: Array<{ id: string; displayId: string | null; title: string }>
  undecided: string[]
}

export interface KnownContext {
  entities: KnownEntity[]
  truncated: boolean
}

const MAX_UNDECIDED_PER_ENTITY = 5
const MAX_UNDECIDED_LENGTH = 200
const STATUS_DISPLAY_ORDER = [
  'verified',
  'draft',
  'stale',
  'stub',
  'deprecated',
] as const

function extractUndecided(
  pages: Array<{
    unitKind: string | null
    sections: Array<{ key?: string; bodyMarkdown: string | null }>
  }>,
  statements: ReadonlyArray<{ question: string | null; statement: string }> = []
): string[] {
  const items: string[] = []
  const seen = new Set<string>()

  const pushItem = (raw: unknown) => {
    if (items.length >= MAX_UNDECIDED_PER_ENTITY) return
    if (typeof raw !== 'string') return
    const trimmed = raw.trim().slice(0, MAX_UNDECIDED_LENGTH)
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    items.push(trimmed)
  }

  for (const stmt of statements) {
    if (items.length >= MAX_UNDECIDED_PER_ENTITY) break
    pushItem(stmt.question?.trim() || stmt.statement)
  }

  for (const page of pages) {
    if (items.length >= MAX_UNDECIDED_PER_ENTITY) break
    const fieldsSection = page.sections.find(
      (section) => (section.key ?? 'fields') === 'fields'
    )
    const fields = parseFieldsMarkdown(fieldsSection?.bodyMarkdown ?? null)
    if (page.unitKind === 'business-rule' && fields.status === 'undefined') {
      pushItem(fields.rule)
    }
    if (Array.isArray(fields.openQuestions)) {
      for (const question of fields.openQuestions) {
        pushItem(question)
      }
    }
  }

  return items
}

function summarizeStates(pages: KnownEntity['pages']): string {
  if (pages.length === 0) return 'none'
  const counts = new Map<string, number>()
  for (const page of pages) {
    counts.set(page.status, (counts.get(page.status) ?? 0) + 1)
  }
  const orderedKeys = [
    ...STATUS_DISPLAY_ORDER.filter((status) => counts.has(status)),
    ...[...counts.keys()].filter(
      (status) =>
        !STATUS_DISPLAY_ORDER.includes(
          status as (typeof STATUS_DISPLAY_ORDER)[number]
        )
    ),
  ]
  return orderedKeys
    .map((status) => `${counts.get(status)!} ${status}`)
    .join(', ')
}

export async function knownForPaths(
  tenantId: string,
  projectId: string,
  paths: readonly string[]
): Promise<KnownContext> {
  const normalizedPaths = [
    ...new Set(paths.map(scopeLiteralPrefix).filter(Boolean)),
  ]
  if (normalizedPaths.length === 0) {
    return { entities: [], truncated: false }
  }

  const matches = await ownerEntitiesForPaths(
    prisma,
    tenantId,
    projectId,
    normalizedPaths
  )
  const byEntity = new Map<
    string,
    {
      entityId: string
      entityName: string
      entityKind: SoftwareEntityKind
      count: number
      order: number
    }
  >()
  for (const match of matches) {
    const existing = byEntity.get(match.entityId)
    if (existing) {
      existing.count += 1
    } else {
      byEntity.set(match.entityId, {
        entityId: match.entityId,
        entityName: match.entityName,
        entityKind: match.entityKind as SoftwareEntityKind,
        count: 1,
        order: byEntity.size,
      })
    }
  }

  const sortedOwners = [...byEntity.values()].sort(
    (a, b) => b.count - a.count || a.order - b.order
  )
  const truncated = sortedOwners.length > KNOWN_MAX_ENTITIES
  const selectedOwners = sortedOwners.slice(0, KNOWN_MAX_ENTITIES)
  if (selectedOwners.length === 0) {
    return { entities: [], truncated: false }
  }

  const entityIds = selectedOwners.map((owner) => owner.entityId)
  const [pageRows, decisionRefRows, undecidedStatementRows] = await Promise.all([
    prisma.docsPage.findMany({
      where: {
        tenantId,
        projectId,
        entityId: { in: entityIds },
        lifecycle: 'active',
        archivedAt: null,
        unitKey: { not: null },
        unitKind: { not: null },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        entityId: true,
        unitKey: true,
        unitKind: true,
        unitStatus: true,
        updatedAt: true,
        sections: {
          where: { key: 'fields' },
          select: {
            key: true,
            bodyMarkdown: true,
          },
        },
      },
    }),
    prisma.decisionReference.findMany({
      where: {
        tenantId,
        targetType: 'software-entity',
        targetId: { in: entityIds },
        relation: 'governs',
        decision: { status: 'accepted' },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        targetId: true,
        decision: {
          select: {
            id: true,
            number: true,
            title: true,
            status: true,
          },
        },
      },
    }),
    listUndecidedStatements(tenantId, projectId, {
      entityIds,
      limit: KNOWN_MAX_ENTITIES * MAX_UNDECIDED_PER_ENTITY,
    }),
  ])

  const statementsByEntity = new Map<
    string,
    Array<{ question: string | null; statement: string }>
  >()
  for (const stmt of undecidedStatementRows) {
    const list = statementsByEntity.get(stmt.entityId) ?? []
    list.push(stmt)
    statementsByEntity.set(stmt.entityId, list)
  }

  const pagesByEntity = new Map<string, typeof pageRows>()
  for (const page of pageRows) {
    if (!page.entityId || !page.unitKey || !page.unitKind) continue
    const list = pagesByEntity.get(page.entityId) ?? []
    list.push(page)
    pagesByEntity.set(page.entityId, list)
  }

  const decisionsByEntity = new Map<
    string,
    Array<{ id: string; displayId: string | null; title: string }>
  >()
  for (const ref of decisionRefRows) {
    const decision = ref.decision as {
      id: string
      number?: number | null
      displayId?: string | null
      title: string
      status?: string
    } | null
    if (!decision || (decision.status ?? 'accepted') !== 'accepted') continue
    const list = decisionsByEntity.get(ref.targetId) ?? []
    if (list.some((item) => item.id === decision.id)) continue
    const displayId =
      decision.displayId !== undefined
        ? decision.displayId
        : decision.number === null || decision.number === undefined
          ? null
          : formatProjectDecisionNumber(decision.number)
    list.push({
      id: decision.id,
      displayId,
      title: decision.title,
    })
    decisionsByEntity.set(ref.targetId, list)
  }

  const entities: KnownEntity[] = selectedOwners.map((owner) => {
    const entityPages = pagesByEntity.get(owner.entityId) ?? []
    const pages = entityPages
      .slice(0, KNOWN_MAX_PAGES_PER_ENTITY)
      .map((page) => ({
        unitKey: page.unitKey!,
        kind: page.unitKind as DocsUnitKind,
        status: page.unitStatus ?? 'draft',
      }))

    return {
      entityId: owner.entityId,
      kind: owner.entityKind,
      name: owner.entityName,
      pages,
      pageCount: entityPages.length,
      decisions: decisionsByEntity.get(owner.entityId) ?? [],
      undecided: extractUndecided(
        entityPages,
        statementsByEntity.get(owner.entityId) ?? []
      ),
    }
  })

  return {
    entities,
    truncated,
  }
}

export function formatKnown(known: KnownContext): string {
  if (known.entities.length === 0) {
    return [
      '## What is known',
      '',
      'Nothing is documented for these paths yet. The pages you write will be the first.',
    ].join('\n')
  }

  const blocks = known.entities.map((entity) => {
    const states = summarizeStates(entity.pages)
    const readableKeys = entity.pages
      .filter((page) => page.status === 'verified' || page.status === 'draft')
      .slice(0, KNOWN_MAX_PAGES_PER_ENTITY)
      .map((page) => page.unitKey)
    const unitKeys = readableKeys.length > 0 ? readableKeys.join(', ') : 'none'

    const lines = [
      `${entity.kind} ${entity.name}: ${entity.pageCount} pages (${states}). Read: ${unitKeys}.`,
    ]
    if (entity.decisions.length > 0) {
      const decisionIds = entity.decisions
        .map((decision) => decision.displayId ?? decision.id)
        .join(', ')
      lines.push(`Governed by: ${decisionIds}.`)
    }
    if (entity.undecided.length > 0) {
      lines.push(`Undecided here: ${entity.undecided.join('; ')}.`)
    }
    return lines.join('\n')
  })

  return ['## What is known', '', blocks.join('\n\n')].join('\n')
}
