import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../../db/generated/prisma/client.js'

type StoredEntity = {
  id: string
  tenantId: string
  projectId: string
  docDepth: 'stub' | 'outline' | 'documented'
  docPageId: string | null
  reviewState: 'proposed' | 'accepted'
  revision: number
  archivedAt: bigint | null
  updatedAt: bigint
}

type StoredPage = {
  id: string
  tenantId: string
  projectId: string
  key: string
  unitKey: string | null
  unitKind: string | null
  unitStatus: string | null
  entityId: string | null
  publishedRevisionId: string | null
  title: string
  summary: string | null
  structureVersion: number
  archivedAt: Date | null
  sourceAnchors?: unknown
  sections: Array<{ key: string; version: number }>
}

const state = vi.hoisted(() => ({
  entities: new Map<string, StoredEntity>(),
  pages: new Map<string, StoredPage>(),
  unitEntityMap: new Map<string, string | null>(),
  approvalEnabled: false,
  forcePageUnitStatusAfterUpdate: null as string | null,
  nextPageSeq: 0,
  nextRevisionSeq: 0,
}))

const outerPrisma = vi.hoisted(() => ({
  softwareEntity: {
    findFirst: vi.fn(() => {
      throw new Error(
        'Expected softwareEntity.findFirst to run on tx, not prisma'
      )
    }),
    update: vi.fn(() => {
      throw new Error('Expected softwareEntity.update to run on tx, not prisma')
    }),
  },
}))

const tx = vi.hoisted(() => ({
  projectSource: {
    upsert: vi.fn(async () => ({ id: 'psrc_1' })),
  },
  docsProjectConfig: {
    findFirst: vi.fn(async () => null),
  },
  docsPage: {
    findFirst: vi.fn(
      async ({
        where,
      }: {
        where: {
          tenantId: string
          projectId: string
          unitKey?: string
        }
      }) => {
        if (!where.unitKey) return null
        return (
          [...state.pages.values()].find(
            (p) =>
              p.tenantId === where.tenantId &&
              p.projectId === where.projectId &&
              p.unitKey === where.unitKey
          ) ?? null
        )
      }
    ),
    create: vi.fn(
      async ({
        data,
      }: {
        data: {
          id: string
          tenantId: string
          projectId: string
          key: string
          title: string
          summary: string | null
          unitKind: string
          unitKey: string
          unitStatus: string
        }
      }) => {
        const created: StoredPage = {
          id: data.id,
          tenantId: data.tenantId,
          projectId: data.projectId,
          key: data.key,
          unitKey: data.unitKey,
          unitKind: data.unitKind,
          unitStatus: data.unitStatus,
          entityId: null,
          publishedRevisionId: null,
          title: data.title,
          summary: data.summary,
          structureVersion: 1,
          archivedAt: null,
          sections: [],
        }
        state.pages.set(created.id, created)
        return created
      }
    ),
    findFirstOrThrow: vi.fn(
      async ({
        where,
      }: {
        where: {
          tenantId: string
          projectId: string
          OR: Array<{ unitKey?: string; key?: string }>
        }
      }) => {
        const found = [...state.pages.values()].find(
          (p) =>
            p.tenantId === where.tenantId &&
            p.projectId === where.projectId &&
            where.OR.some(
              (clause) =>
                (clause.unitKey !== undefined &&
                  p.unitKey === clause.unitKey) ||
                (clause.key !== undefined && p.key === clause.key)
            )
        )
        if (!found) {
          throw new Error(
            `Mock docsPage not found for ${JSON.stringify(where)}`
          )
        }
        return { ...found }
      }
    ),
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string }
        data: Partial<StoredPage>
      }) => {
        const existing = state.pages.get(where.id)
        if (!existing) throw new Error(`Mock docsPage ${where.id} not found`)
        const updated: StoredPage = {
          ...existing,
          ...data,
          ...(state.forcePageUnitStatusAfterUpdate !== null
            ? { unitStatus: state.forcePageUnitStatusAfterUpdate }
            : {}),
        }
        state.pages.set(updated.id, updated)
        return { ...updated }
      }
    ),
  },
  softwareEntity: {
    findFirst: vi.fn(
      async ({
        where,
      }: {
        where: {
          id: string
          tenantId: string
          projectId: string
          archivedAt: null
        }
      }) => {
        const entity = state.entities.get(where.id)
        if (
          !entity ||
          entity.tenantId !== where.tenantId ||
          entity.projectId !== where.projectId ||
          entity.archivedAt !== null
        ) {
          return null
        }
        return { ...entity }
      }
    ),
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string }
        data: {
          docDepth?: 'stub' | 'outline' | 'documented'
          docPageId?: string | null
          revision?: { increment: number }
          updatedAt?: bigint
        }
      }) => {
        const existing = state.entities.get(where.id)
        if (!existing)
          throw new Error(`Mock softwareEntity ${where.id} not found`)
        const updated: StoredEntity = {
          ...existing,
          ...(data.docDepth !== undefined ? { docDepth: data.docDepth } : {}),
          ...(data.docPageId !== undefined
            ? { docPageId: data.docPageId }
            : {}),
          revision: existing.revision + (data.revision?.increment ?? 0),
          ...(data.updatedAt !== undefined
            ? { updatedAt: data.updatedAt }
            : {}),
        }
        state.entities.set(updated.id, updated)
        return { ...updated }
      }
    ),
  },
  execution: { findFirst: vi.fn(async () => null) },
  activityEvent: { count: vi.fn(async () => 0), create: vi.fn() },
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    $transaction: async (fn: (client: unknown) => unknown) => fn(tx),
    softwareEntity: outerPrisma.softwareEntity,
  },
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: vi.fn(async () =>
    state.approvalEnabled ? [{ key: 'docs.approval', value: 'on' }] : []
  ),
}))
vi.mock('../docs.hierarchy.repository.js', () => ({
  lockDocsHierarchy: vi.fn(),
}))
vi.mock('../docs.unit-entity.js', () => ({
  unitContainerPath: () => 'apps/api',
  resolveUnitEntity: vi.fn(
    async (_tx: unknown, input: { unit: { unitKey: string } }) => {
      if (state.unitEntityMap.has(input.unit.unitKey)) {
        const mapped = state.unitEntityMap.get(input.unit.unitKey)
        return mapped ? { id: mapped, owned: true } : null
      }
      return { id: 'sent_1', owned: false }
    }
  ),
}))
vi.mock('../docs.unit-publication.repository.js', () => ({
  publishBatch: vi.fn(
    async (
      _org: string,
      tenantId: string,
      projectId: string,
      _input: unknown,
      _fp: string,
      hooks: {
        approvalEnabled: boolean
        prepare: (client: unknown) => Promise<{
          patches: Array<{
            pageRef?: string
            createPage?: {
              key: string
              title: string
              summary: string
              entityId?: string
            }
          }>
        }>
        finalize: (
          client: unknown,
          drafts: Array<{ pageId: string; revisionId: string }>
        ) => Promise<unknown>
      }
    ) => {
      const prepared = await hooks.prepare(tx)
      const drafts: Array<{ pageId: string; revisionId: string }> = []
      for (const patch of prepared.patches) {
        let page: StoredPage | undefined
        if (patch.createPage) {
          const id = `dpg_${++state.nextPageSeq}`
          page = {
            id,
            tenantId,
            projectId,
            key: patch.createPage.key,
            unitKey: null,
            unitKind: null,
            unitStatus: null,
            entityId: patch.createPage.entityId ?? null,
            publishedRevisionId: null,
            title: patch.createPage.title,
            summary: patch.createPage.summary,
            structureVersion: 1,
            archivedAt: null,
            sections: [],
          }
          state.pages.set(id, page)
        } else if (patch.pageRef) {
          page = state.pages.get(patch.pageRef)
        }
        if (page) {
          const revisionId = `drv_${++state.nextRevisionSeq}`
          drafts.push({ pageId: page.id, revisionId })
          if (!hooks.approvalEnabled) page.publishedRevisionId = revisionId
        }
      }
      return hooks.finalize(tx, drafts)
    }
  ),
}))

// Real modules under test: docs.units.repository, docs.unit-doc-depth, software.service, software.repository.
const { writeBatch } = await import('../docs.units.repository.js')
const { advanceUnitEntityDocDepth } = await import('../docs.unit-doc-depth.js')

const ORG_ID = 'org_1'
const TENANT_ID = 'ten_1'
const PROJECT_ID = 'prj_1'

function seedEntity(overrides: Partial<StoredEntity> = {}): StoredEntity {
  const entity: StoredEntity = {
    id: 'sent_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    docDepth: 'stub',
    docPageId: null,
    reviewState: 'accepted',
    revision: 1,
    archivedAt: null,
    updatedAt: 1700000000n,
    ...overrides,
  }
  state.entities.set(entity.id, entity)
  return entity
}

const validUnit = {
  unitKey: 'concept:apps/api/reminders',
  kind: 'concept' as const,
  title: 'How invoice reminders work',
  summary: 'Explains when a customer receives an invoice reminder.',
  fields: {},
  sections: [
    {
      heading: 'Definition',
      markdown:
        'A reminder is an email that tells a customer an invoice is overdue.',
    },
  ],
  sources: [{ path: 'apps/api/src/reminders.ts', hash: 'abc123' }],
  confidence: 'observed' as const,
}

const secondValidUnit = {
  ...validUnit,
  unitKey: 'concept:apps/api/escalations',
  title: 'How invoice escalations work',
  summary: 'Explains when an unpaid invoice escalates.',
}

const refusedLintUnit = {
  ...validUnit,
  unitKey: 'endpoint:apps/api/fleet',
  kind: 'endpoint' as const,
  title: 'GET /api/delivery/fleet',
  summary: 'Returns fleet status.',
  fields: { method: 'GET', path: '/api/delivery/fleet' },
  sections: [{ heading: 'Returns', markdown: 'The status of each machine.' }],
}

beforeEach(() => {
  vi.clearAllMocks()
  state.entities.clear()
  state.pages.clear()
  state.unitEntityMap.clear()
  state.approvalEnabled = false
  state.forcePageUnitStatusAfterUpdate = null
  state.nextPageSeq = 0
  state.nextRevisionSeq = 0
})

describe('docs.write advances owner entity docDepth', () => {
  it('raises a stub entity to documented on first publish, sets docPageId, and keeps reviewState unchanged in the same transaction', async () => {
    seedEntity({
      id: 'sent_1',
      docDepth: 'stub',
      docPageId: null,
      reviewState: 'accepted',
      revision: 1,
    })

    const result = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-first-publish',
      units: [validUnit],
    })

    expect(result.errors).toEqual([])
    expect(result.published).toHaveLength(1)
    const publishedPageId = result.published[0]!.pageId

    expect(state.entities.get('sent_1')).toMatchObject({
      docDepth: 'documented',
      docPageId: publishedPageId,
      reviewState: 'accepted',
      revision: 2,
    })
    expect(tx.softwareEntity.findFirst).toHaveBeenCalledTimes(1)
    expect(tx.softwareEntity.update).toHaveBeenCalledTimes(1)
    expect(tx.softwareEntity.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sent_1' },
        data: expect.objectContaining({
          docDepth: 'documented',
          docPageId: publishedPageId,
          revision: { increment: 1 },
        }),
      })
    )
    expect(tx.softwareEntity.update.mock.calls[0]?.[0].data).not.toHaveProperty(
      'reviewState'
    )
    expect(outerPrisma.softwareEntity.findFirst).not.toHaveBeenCalled()
    expect(outerPrisma.softwareEntity.update).not.toHaveBeenCalled()
  })

  it('preserves reviewState proposed on docs.init entities while raising docDepth to documented', async () => {
    seedEntity({
      id: 'sent_init',
      docDepth: 'stub',
      docPageId: null,
      reviewState: 'proposed',
      revision: 1,
    })
    state.unitEntityMap.set(validUnit.unitKey, 'sent_init')

    const result = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-init-entity',
      units: [validUnit],
    })

    expect(result.published).toHaveLength(1)
    expect(state.entities.get('sent_init')).toMatchObject({
      docDepth: 'documented',
      docPageId: result.published[0]!.pageId,
      reviewState: 'proposed',
      revision: 2,
    })
  })

  it('does not raise docDepth for a stub page (unitStatus stub) or an unpublished approval-pending page', async () => {
    seedEntity({
      id: 'sent_stub_direct',
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })

    // Direct guard: unitStatus 'stub' never raises even if publishedRevisionId is present.
    await advanceUnitEntityDocDepth(tx as unknown as Prisma.TransactionClient, {
      tenantId: TENANT_ID,
      projectId: PROJECT_ID,
      page: {
        id: 'dpg_stub_1',
        entityId: 'sent_stub_direct',
        publishedRevisionId: 'drv_1',
        unitStatus: 'stub',
      },
    })
    expect(state.entities.get('sent_stub_direct')).toMatchObject({
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    expect(tx.softwareEntity.findFirst).not.toHaveBeenCalled()
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()

    // Verified status with a published revision DOES raise stub -> documented.
    await advanceUnitEntityDocDepth(tx as unknown as Prisma.TransactionClient, {
      tenantId: TENANT_ID,
      projectId: PROJECT_ID,
      page: {
        id: 'dpg_verified',
        entityId: 'sent_stub_direct',
        publishedRevisionId: 'drv_2',
        unitStatus: 'verified',
      },
    })
    expect(state.entities.get('sent_stub_direct')).toMatchObject({
      docDepth: 'documented',
      docPageId: 'dpg_verified',
      revision: 2,
    })

    vi.clearAllMocks()

    // Through writeBatch: a page remaining at unitStatus 'stub' does not raise.
    seedEntity({
      id: 'sent_write_stub',
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    state.unitEntityMap.set(validUnit.unitKey, 'sent_write_stub')
    state.forcePageUnitStatusAfterUpdate = 'stub'

    await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-stub-status',
      units: [validUnit],
    })
    expect(state.entities.get('sent_write_stub')).toMatchObject({
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()

    // Through writeBatch with docs.approval = on (no publishedRevisionId yet): does not raise.
    state.forcePageUnitStatusAfterUpdate = null
    state.approvalEnabled = true
    seedEntity({
      id: 'sent_approval_pending',
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    state.unitEntityMap.set(secondValidUnit.unitKey, 'sent_approval_pending')

    const pending = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-approval-pending',
      units: [secondValidUnit],
    })
    expect(pending.published[0]?.status).toBe('awaiting-approval')
    expect(state.entities.get('sent_approval_pending')).toMatchObject({
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()
  })

  it('leaves an existing documented entity untouched (no update, no revision increment)', async () => {
    seedEntity({
      id: 'sent_1',
      docDepth: 'documented',
      docPageId: 'dpg_existing',
      reviewState: 'accepted',
      revision: 4,
    })

    const result = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-already-documented',
      units: [validUnit],
    })

    expect(result.published).toHaveLength(1)
    expect(tx.softwareEntity.findFirst).toHaveBeenCalledTimes(1)
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()
    expect(state.entities.get('sent_1')).toMatchObject({
      docDepth: 'documented',
      docPageId: 'dpg_existing',
      reviewState: 'accepted',
      revision: 4,
    })
  })

  it('raises stub to documented without overwriting an existing docPageId', async () => {
    seedEntity({
      id: 'sent_bound',
      docDepth: 'stub',
      docPageId: 'dpg_original',
      revision: 2,
    })
    state.unitEntityMap.set(validUnit.unitKey, 'sent_bound')

    await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-keep-docpageid',
      units: [validUnit],
    })

    expect(state.entities.get('sent_bound')).toMatchObject({
      docDepth: 'documented',
      docPageId: 'dpg_original',
      revision: 3,
    })
    expect(tx.softwareEntity.update).toHaveBeenCalledTimes(1)
    expect(tx.softwareEntity.update.mock.calls[0]?.[0].data).not.toHaveProperty(
      'docPageId'
    )
  })

  it('keeps the first published page as docPageId when multiple units in one batch share a stub entity', async () => {
    seedEntity({
      id: 'sent_shared',
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    state.unitEntityMap.set(validUnit.unitKey, 'sent_shared')
    state.unitEntityMap.set(secondValidUnit.unitKey, 'sent_shared')

    const multi = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-shared-entity',
      units: [validUnit, secondValidUnit],
    })

    expect(multi.published).toHaveLength(2)
    expect(state.entities.get('sent_shared')).toMatchObject({
      docDepth: 'documented',
      docPageId: multi.published[0]!.pageId,
      revision: 2,
    })
    expect(tx.softwareEntity.update).toHaveBeenCalledTimes(1)
  })

  it('raises nothing for a refused unit (lint error, invalid Markdoc, archived page, or missing owner)', async () => {
    seedEntity({
      id: 'sent_refused',
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    seedEntity({
      id: 'sent_valid',
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    state.unitEntityMap.set(refusedLintUnit.unitKey, 'sent_refused')
    state.unitEntityMap.set(validUnit.unitKey, 'sent_valid')

    // 1. Refused-only batch (lint failure) raises nothing.
    const lintOnly = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-refused-lint',
      units: [refusedLintUnit],
    })
    expect(lintOnly.published).toEqual([])
    expect(lintOnly.errors).toHaveLength(1)
    expect(tx.softwareEntity.findFirst).not.toHaveBeenCalled()
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()
    expect(state.entities.get('sent_refused')).toMatchObject({
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })

    // 2. Invalid Markdoc refusal raises nothing.
    const invalidMarkdocUnit = {
      ...validUnit,
      unitKey: 'concept:apps/api/bad-markdoc',
      sections: [
        {
          heading: 'Definition',
          markdown: '{% bogus %}Not allowed{% /bogus %}',
        },
      ],
    }
    state.unitEntityMap.set(invalidMarkdocUnit.unitKey, 'sent_refused')
    const markdocRefused = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-refused-markdoc',
      units: [invalidMarkdocUnit],
    })
    expect(markdocRefused.published).toEqual([])
    expect(markdocRefused.errors[0]?.code).toBe('docs/invalid-markdoc')
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()

    // 3. Missing owner refusal raises nothing.
    const unownedUnit = {
      ...validUnit,
      unitKey: 'concept:apps/api/unowned',
    }
    state.unitEntityMap.set(unownedUnit.unitKey, null)
    const unowned = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-refused-unowned',
      units: [unownedUnit],
    })
    expect(unowned.published).toEqual([])
    expect(unowned.errors[0]?.code).toBe('projects/docs-unit-owner-not-found')
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()

    // 4. Archived page refusal raises nothing.
    const archivedUnit = {
      ...validUnit,
      unitKey: 'concept:apps/api/archived',
    }
    state.pages.set('dpg_archived', {
      id: 'dpg_archived',
      tenantId: TENANT_ID,
      projectId: PROJECT_ID,
      key: 'unit-archived',
      unitKey: archivedUnit.unitKey,
      unitKind: 'concept',
      unitStatus: 'draft',
      entityId: 'sent_refused',
      publishedRevisionId: 'drv_old',
      title: 'Archived',
      summary: 'Archived',
      structureVersion: 1,
      archivedAt: new Date('2026-11-18T18:20:00.000Z'),
      sections: [],
    })
    const archivedResult = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-refused-archived',
      units: [archivedUnit],
    })
    expect(archivedResult.published).toEqual([])
    expect(archivedResult.errors).toHaveLength(1)
    expect(tx.softwareEntity.update).not.toHaveBeenCalled()

    // 5. Mixed batch: refused unit stays stub while valid sibling raises its entity.
    const mixed = await writeBatch(ORG_ID, TENANT_ID, PROJECT_ID, {
      batchId: 'batch-mixed-refused-and-valid',
      units: [refusedLintUnit, validUnit],
    })
    expect(mixed.errors).toHaveLength(1)
    expect(mixed.published).toHaveLength(1)
    expect(state.entities.get('sent_refused')).toMatchObject({
      docDepth: 'stub',
      docPageId: null,
      revision: 1,
    })
    expect(state.entities.get('sent_valid')).toMatchObject({
      docDepth: 'documented',
      docPageId: mixed.published[0]!.pageId,
      revision: 2,
    })
  })
})
