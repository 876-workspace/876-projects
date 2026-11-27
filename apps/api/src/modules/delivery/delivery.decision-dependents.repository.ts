import type { Prisma } from '../../db/generated/prisma/client.js'
import type { DecisionImpact, SoftwareModuleBook } from '@876/projects/contracts'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import { prisma } from '../../db/index.js'
import {
  listReadableDecisionPages,
  markDecisionPagesStale,
} from '../docs/index.js'

type Dependent = NonNullable<DecisionImpact['dependents']>[number]
type Target = { targetType: string; targetId: string; targetBlockId: string }
type ModuleDecisionLink = NonNullable<SoftwareModuleBook['decisionLinks']>[number]

export async function listModuleDecisionLinks(
  scope: { tenantId: string; projectId: string },
  statements: readonly { id: string; decisionId: string | null }[],
  settingIds: string[]
): Promise<ModuleDecisionLink[]> {
  const decisionIds = [...new Set(statements.flatMap(({ decisionId }) => decisionId ?? []))]
  const select = { id: true, number: true, title: true, status: true } as const
  const [decisions, settingReferences] = await Promise.all([
    decisionIds.length ? prisma.decision.findMany({
      where: { ...scope, id: { in: decisionIds } },
      select,
    }) : [],
    settingIds.length ? prisma.decisionReference.findMany({
      where: {
        tenantId: scope.tenantId,
        decision: { projectId: scope.projectId },
        targetType: { in: ['software-setting', 'software-setting-default'] },
        targetId: { in: settingIds },
      },
      select: { targetType: true, targetId: true, decision: { select } },
      orderBy: [{ decision: { number: 'asc' } }, { id: 'asc' }],
      distinct: ['targetType', 'targetId', 'decisionId'],
    }) : [],
  ])
  const byId = new Map(decisions.map((decision) => [decision.id, decision]))
  const link = (
    targetType: ModuleDecisionLink['targetType'],
    targetId: string,
    decision: (typeof decisions)[number]
  ): ModuleDecisionLink => ({
    targetType,
    targetId,
    id: decision.id,
    displayId: decision.number === null ? null : formatProjectDecisionNumber(decision.number),
    title: decision.title,
    status: decision.status,
  })
  return [
    ...statements.flatMap(({ id, decisionId }) => {
      const decision = decisionId ? byId.get(decisionId) : undefined
      return decision ? [link('statement', id, decision)] : []
    }),
    ...settingReferences.map(({ targetType, targetId, decision }) =>
      link(
        targetType === 'software-setting-default' ? 'software-setting-default' : 'software-setting',
        targetId,
        decision
      )
    ),
  ]
}

export async function listDecisionDependents(
  tenantId: string,
  projectId: string,
  decisionId: string,
  references: readonly Target[]
): Promise<Dependent[]> {
  const scope = { tenantId, projectId }
  const settingReferences = references.filter((ref) =>
    ref.targetType === 'software-setting' || ref.targetType === 'software-setting-default'
  )
  const docIds = references.filter((ref) => ref.targetType === 'doc').map((ref) => ref.targetId)
  const [statements, settings, docs] = await Promise.all([
    prisma.softwareStatement.findMany({
      where: { ...scope, decisionId, archivedAt: null },
      select: { id: true, title: true, reviewedAt: true, entity: { select: { key: true } } },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
    }),
    settingReferences.length ? prisma.softwareSetting.findMany({
      where: {
        ...scope,
        id: { in: settingReferences.map((ref) => ref.targetId) },
        entity: { archivedAt: null },
      },
      select: {
        id: true,
        entity: { select: { key: true, name: true, parentEntityId: true, reviewState: true, parent: { select: { key: true } } } },
      },
      orderBy: [{ entity: { name: 'asc' } }, { id: 'asc' }],
    }) : [],
    docIds.length ? listReadableDecisionPages(tenantId, projectId, docIds) : [],
  ])
  const base = `/projects/${encodeURIComponent(projectId)}`
  const statementItems = statements.map((row): Dependent => ({
    type: 'statement',
    id: row.id,
    label: row.title,
    status: row.reviewedAt === null ? 'needs review' : 'reviewed',
    href: `${base}/software/${encodeURIComponent(row.entity.key)}?tab=rules#rule-${encodeURIComponent(row.id)}`,
  }))
  const statementLinks = new Map(statementItems.map((item) => [item.id, item.href]))
  const statementIds = statements.map(({ id }) => id)
  const tests = statementIds.length
    ? await prisma.softwareBindingLink.findMany({
      where: { ...scope, ownerType: 'statement', ownerId: { in: statementIds }, role: { in: ['test', 'tests'] } },
      select: { id: true, ownerId: true, label: true, freshness: true, binding: { select: { locator: true, symbolName: true } } },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    })
    : []
  const settingTypes = new Map<string, Set<Dependent['type']>>()
  for (const ref of settingReferences) {
    const types = settingTypes.get(ref.targetId) ?? new Set()
    types.add(ref.targetType === 'software-setting' ? 'setting' : 'setting-default')
    settingTypes.set(ref.targetId, types)
  }
  return [
    ...statementItems,
    ...settings.flatMap((row) => [...(settingTypes.get(row.id) ?? [])].map((type): Dependent => ({
      type,
      id: row.id,
      label: row.entity.name,
      status: row.entity.reviewState === 'proposed' ? 'needs review' : null,
      href: row.entity.parent
        ? `${base}/software/${encodeURIComponent(row.entity.parent.key)}?tab=settings#setting-${encodeURIComponent(row.id)}`
        : `${base}/software/${encodeURIComponent(row.entity.key)}`,
    }))),
    ...docs.map((row): Dependent => ({
      type: 'doc',
      id: row.id,
      label: row.title,
      status: row.unitStatus === 'stale' ? 'needs review' : null,
      href: `${base}/docs/${row.key.split('/').map(encodeURIComponent).join('/')}`,
    })),
    ...tests.map((row): Dependent => ({
      type: 'test',
      id: row.id,
      label: row.label ?? row.binding.symbolName ?? row.binding.locator,
      status: row.freshness.replaceAll('-', ' '),
      href: statementLinks.get(row.ownerId) ?? null,
    })),
  ]
}

export async function flagDecisionDependentsForReview(
  tx: Prisma.TransactionClient,
  decision: { tenantId: string; projectId: string | null; id: string; updatedAt: bigint }
) {
  const { tenantId, projectId, id: decisionId, updatedAt } = decision
  if (!projectId) return
  const scope = { tenantId, projectId }
  const [statements, references] = await Promise.all([
    tx.softwareStatement.findMany({
      where: { ...scope, decisionId, archivedAt: null },
      select: { id: true },
    }),
    tx.decisionReference.findMany({
      where: { tenantId, decisionId, targetType: { in: ['doc', 'software-setting', 'software-setting-default'] } },
      select: { targetId: true, targetType: true, targetBlockId: true },
    }),
  ])
  const statementIds = statements.map(({ id }) => id)
  if (statementIds.length) {
    await tx.softwareStatement.updateMany({
      where: { ...scope, id: { in: statementIds }, decisionId },
      data: { reviewedAt: null, reviewedByUserId: null, updatedAt },
    })
    await tx.softwareBindingLink.updateMany({
      where: {
        ...scope,
        ownerType: 'statement',
        ownerId: { in: statementIds },
        role: { in: ['test', 'tests'] },
        freshness: { not: 'unavailable' },
      },
      data: { freshness: 'needs-review', freshnessReason: 'decision-superseded', updatedAt },
    })
  }
  const settings = references.filter((ref) => ref.targetType !== 'doc')
  if (settings.length) {
    await tx.softwareEntity.updateMany({
      where: {
        ...scope,
        kind: 'setting',
        archivedAt: null,
        setting: { id: { in: settings.map((ref) => ref.targetId) } },
      },
      data: { reviewState: 'proposed', updatedAt },
    })
  }
  const docs = references.filter((ref) => ref.targetType === 'doc')
  if (docs.length) {
    await markDecisionPagesStale(tx, tenantId, projectId, docs, updatedAt)
  }
}
