import {
  resolveSourceTarget,
  softwareCatalogTreeSchema,
  softwareModuleBookSchema,
} from '@876/projects/contracts'
import type {
  SoftwareCatalogTree,
  SoftwareModuleBook,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { listModuleDecisionLinks } from '../delivery/index.js'
import { why as readWhy } from '../docs/docs.why.js'
import { resolveProjectScope, type KnowledgeActor } from './knowledge.actor.js'
import { lifecycleOf, serializeSetting } from './knowledge.parts.js'
import { verifiedStatementIds } from './knowledge.statements.js'
import { entityUnderstanding } from './knowledge.understanding.js'
import * as service from './software.service.js'

const CATALOG_CAP = 500
const CHILD_CAP = 100
const DOES_CAP = 12
const DOES_KINDS = new Set(['rule', 'invariant', 'default', 'permission'])

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** Discovery marks an entity whose source disappeared; people's text stays. */
function sourceIsMissing(attributes: unknown): boolean {
  const discovery = asRecord(asRecord(attributes).catalogDiscovery)
  return discovery.state === 'missing'
}

const toChild = (row: {
  id: string
  key: string
  name: string
  kind: string
  summary: string | null
}) => ({
  id: row.id,
  key: row.key,
  name: row.name,
  kind: row.kind,
  summary: row.summary,
})

/**
 * The project's software as a tree with counts. Counts are derived from the
 * statements, never stored: "8 of 11 rules have a test".
 */
export async function catalog(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<SoftwareCatalogTree>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const { tenantId, projectId } = resolved.scope
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true, key: true, name: true, description: true },
  })
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const rows = await prisma.softwareEntity.findMany({
    where: { tenantId, projectId, archivedAt: null },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: CATALOG_CAP + 1,
  })
  const entities = rows.slice(0, CATALOG_CAP)
  const statements = await prisma.softwareStatement.findMany({
    where: { tenantId, projectId, archivedAt: null },
    select: {
      id: true,
      entityId: true,
      intent: true,
      observed: true,
      updatedAt: true,
      reviewedAt: true,
    },
  })
  const proven = await verifiedStatementIds(tenantId, statements)
  const coverage = new Map<
    string,
    {
      statements: number
      agreed: number
      verified: number
      reviewed: number
      differs: number
      undecided: number
    }
  >()
  for (const row of statements) {
    const current = coverage.get(row.entityId) ?? {
      statements: 0,
      agreed: 0,
      verified: 0,
      reviewed: 0,
      differs: 0,
      undecided: 0,
    }
    current.statements += 1
    if (row.intent === 'agreed') current.agreed += 1
    if (proven.has(row.id)) current.verified += 1
    if (row.reviewedAt !== null) current.reviewed += 1
    if (row.observed === 'differs') current.differs += 1
    if (row.intent === 'undecided') current.undecided += 1
    coverage.set(row.entityId, current)
  }
  const empty = {
    statements: 0,
    agreed: 0,
    verified: 0,
    reviewed: 0,
    differs: 0,
    undecided: 0,
  }
  const entityCoverage = new Map(
    entities.map((row) => [row.id, coverage.get(row.id) ?? empty])
  )
  const parsed = softwareCatalogTreeSchema.safeParse({
    object: 'projects.software-catalog',
    project: {
      id: project.id,
      key: project.key,
      name: project.name,
      description: project.description ?? null,
    },
    entities: entities.map((row) => ({
      entity: service.serializeEntityRow(row),
      coverage: entityCoverage.get(row.id) ?? empty,
      missingSource: sourceIsMissing(row.attributes),
    })),
    truncated: rows.length > CATALOG_CAP,
  })
  return parsed.success
    ? { data: parsed.data, error: null }
    : { data: null, error: getError('projects/internal-error') }
}

/** One module's page: the understanding plus the records a person reads and corrects. */
export async function book(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  entityRef: string,
  access: { canReadPlans: boolean }
): Promise<ServiceResult<SoftwareModuleBook>> {
  const understanding = await entityUnderstanding(
    actor,
    organizationId,
    projectRef,
    entityRef
  )
  if (understanding.error) return { data: null, error: understanding.error }
  const detail = await service.detail(
    organizationId,
    projectRef,
    understanding.data.entityId,
    actor
  )
  if (detail.error) return { data: null, error: detail.error }
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const { tenantId, projectId } = resolved.scope
  const entity = detail.data.entity
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    select: { id: true, key: true, name: true },
  })
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const [parentRow, childRows] = await Promise.all([
    entity.parentEntityId
      ? prisma.softwareEntity.findFirst({
          where: { tenantId, projectId, id: entity.parentEntityId },
        })
      : null,
    prisma.softwareEntity.findMany({
      where: {
        tenantId,
        projectId,
        parentEntityId: entity.id,
        archivedAt: null,
      },
      orderBy: [{ key: 'asc' }, { id: 'asc' }],
      take: CHILD_CAP,
    }),
  ])
  const settingEntities = [entity, ...childRows].filter((row) => row.kind === 'setting')
  const lifecycleChildren = childRows.filter((row) => row.kind === 'lifecycle')
  const statementIds = understanding.data.statements.map((item) => item.id)
  const [settingRows, lifecycles, statementLinks, proofRows, why] =
    await Promise.all([
      settingEntities.length === 0
        ? []
        : prisma.softwareSetting.findMany({
            where: {
              tenantId,
              projectId,
              entityId: { in: settingEntities.map((row) => row.id) },
            },
          }),
      Promise.all(
        lifecycleChildren.map((row) => lifecycleOf(tenantId, projectId, row.id))
      ),
      statementIds.length === 0
        ? []
        : prisma.softwareBindingLink.findMany({
            where: {
              tenantId,
              projectId,
              ownerType: 'statement',
              ownerId: { in: statementIds },
            },
            include: { binding: { include: { repository: true } } },
            orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
            take: 200,
          }),
      statementIds.length === 0
        ? []
        : prisma.verification.findMany({
            where: {
              tenantId,
              subjectType: 'statement',
              subjectId: { in: statementIds },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 200,
          }),
      readWhy(organizationId, projectRef, entity.id, {
        canReadPlans: access.canReadPlans,
        actor,
      }),
    ])

  const settingByEntity = new Map(settingRows.map((row) => [row.entityId, row]))
  const statements = understanding.data.statements
  const decisionLinks = await listModuleDecisionLinks(
    { tenantId, projectId }, statements, settingRows.map((row) => row.id)
  )
  const parsed = softwareModuleBookSchema.safeParse({
    object: 'projects.software-module-book',
    project,
    entity,
    parent: parentRow ? toChild(parentRow) : null,
    children: childRows.map(toChild),
    overview: {
      purpose: entity.summary,
      whatItDoes: statements
        .filter(
          (item) => DOES_KINDS.has(item.kind) && item.intent !== 'rejected'
        )
        .slice(0, DOES_CAP)
        .map((item) => item.title),
      doesNotDo: statements
        .filter(
          (item) => item.kind === 'limitation' && item.intent !== 'rejected'
        )
        .map((item) => item.title),
    },
    understanding: understanding.data,
    why: why.data ?? null,
    relations: detail.data.relations,
    bindings: detail.data.bindings,
    statementBindings: statementLinks.map((link) => ({
      statementId: link.ownerId,
      linkId: link.id,
      role: link.role,
      label: link.label,
      locator: link.binding.locator,
      symbolName: link.binding.symbolName,
      freshness: link.freshness,
      source:
        link.binding.repository &&
        (link.binding.kind === 'path' || link.binding.kind === 'symbol')
          ? resolveSourceTarget({
              repositoryUrl: link.binding.repository.url,
              providerKey: link.binding.repository.providerKey,
              defaultBranch: link.binding.repository.defaultBranch,
              path: link.binding.locator,
              observedRevision: link.observedRevision,
              startLine: link.rangeStart,
              endLine: link.rangeEnd,
            })
          : null,
    })),
    statementProofs: proofRows.flatMap((row) =>
      row.subjectId
        ? [
            {
              statementId: row.subjectId,
              verificationId: row.id,
              name: row.name,
              status: row.status,
              summary: row.summary || null,
              verifiedAt:
                row.verifiedAt === null ? null : Number(row.verifiedAt),
            },
          ]
        : []
    ),
    decisionLinks,
    settings: settingEntities.flatMap((row) => {
      const setting = settingByEntity.get(row.id)
      return setting
        ? [{ entity: toChild(row), setting: serializeSetting(setting), needsReview: row.reviewState === 'proposed' }]
        : []
    }),
    lifecycles: lifecycleChildren.flatMap((row, index) => {
      const lifecycle = lifecycles[index]
      return lifecycle ? [{ entity: toChild(row), lifecycle }] : []
    }),
    docsPages: understanding.data.pages.map((page) => ({
      id: page.id,
      key: page.unitKey ?? page.id,
      title: page.title,
      unitKey: page.unitKey,
    })),
    workLinks: detail.data.links,
    missingSource: sourceIsMissing(entity.attributes),
  })
  return parsed.success
    ? { data: parsed.data, error: null }
    : { data: null, error: getError('projects/internal-error') }
}
