import { createHash, randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../db/generated/prisma/client.js'
import type { PlanDocumentKind } from '@876/projects'
import { upsertPlanDocument } from './plan-documents.repository.js'

describe('upsertPlanDocument', () => {
  it('does not write unchanged content and metadata', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'pdoc_1',
      contentHash: createHash('sha256').update('body').digest('hex'),
      kind: 'runbook',
      title: 'Title',
    })
    const update = vi.fn()
    const create = vi.fn()
    const tx = {
      plan: { findFirst: vi.fn().mockResolvedValue({ status: 'active' }) },
      run: { findFirst: vi.fn().mockResolvedValue(null) },
      planDocument: { findFirst, update, create },
    } as unknown as Prisma.TransactionClient
    expect(
      await upsertPlanDocument(tx, {
        tenantId: 'ten_1',
        planId: 'wpg_1',
        path: 'runbook.md',
        kind: 'runbook',
        title: 'Title',
        body: 'body',
        now: 2,
      })
    ).toBe('unchanged')
    expect(update).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it.each([
    { title: 'New title', kind: 'runbook' as const },
    { title: 'Title', kind: 'guidance' as const },
  ])(
    'updates changed metadata even when the body is unchanged',
    async (metadata) => {
      const update = vi.fn().mockResolvedValue({})
      const tx = {
        plan: { findFirst: vi.fn().mockResolvedValue({ status: 'active' }) },
        run: { findFirst: vi.fn().mockResolvedValue(null) },
        planDocument: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'pdoc_1',
            contentHash: createHash('sha256').update('body').digest('hex'),
            kind: 'runbook',
            title: 'Title',
          }),
          update,
        },
      } as unknown as Prisma.TransactionClient
      expect(
        await upsertPlanDocument(tx, {
          tenantId: 'ten_1',
          planId: 'wpg_1',
          path: 'runbook.md',
          ...metadata,
          body: 'body',
          now: 3,
        })
      ).toBe('updated')
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pdoc_1' },
          data: expect.objectContaining({ ...metadata, updatedAt: 3n }),
        })
      )
    }
  )

  it('refuses document writes when the plan is completed or pinned to a completed Run', async () => {
    const create = vi.fn()
    const update = vi.fn()

    const txCompletedPlan = {
      plan: { findFirst: vi.fn().mockResolvedValue({ status: 'completed' }) },
      run: { findFirst: vi.fn().mockResolvedValue(null) },
      planDocument: { findFirst: vi.fn(), create, update },
    } as unknown as Prisma.TransactionClient

    expect(
      await upsertPlanDocument(txCompletedPlan, {
        tenantId: 'ten_1',
        planId: 'wpg_1',
        path: 'runbook.md',
        kind: 'runbook',
        title: 'Runbook',
        body: 'body',
        now: 4,
      })
    ).toBe('completed-run')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()

    const txCompletedRun = {
      plan: { findFirst: vi.fn().mockResolvedValue({ status: 'active' }) },
      run: { findFirst: vi.fn().mockResolvedValue({ id: 'imprun_done' }) },
      planDocument: { findFirst: vi.fn(), create, update },
    } as unknown as Prisma.TransactionClient

    expect(
      await upsertPlanDocument(txCompletedRun, {
        tenantId: 'ten_1',
        planId: 'wpg_1',
        path: 'runbook.md',
        kind: 'runbook',
        title: 'Runbook',
        body: 'body',
        now: 5,
      })
    ).toBe('completed-run')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })
})

describe.runIf(process.env.PROJECTS_PLANS_DB_TESTS === '1')(
  'plan documents persistence',
  () => {
    it('persists, updates, scopes, lists and cascades documents', async () => {
      const { prisma } = await import('../../db/index.js')
      const { listPlanDocuments, getPlanDocument, countPlanDocuments } =
        await import('./plan-documents.repository.js')
      const suffix = randomUUID()
      const tenantId = `ten_${suffix}`
      const projectId = `prj_${suffix}`
      const planId = `wpg_${suffix}`
      const otherPlanId = `wpg_other_${suffix}`
      const stamp = 1700000000n
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: `org_${suffix}`,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      try {
        await prisma.project.create({
          data: {
            id: projectId,
            tenantId,
            key: 'PD',
            slug: suffix,
            name: 'Documents',
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
        for (const [id, key] of [
          [planId, 'one'],
          [otherPlanId, 'two'],
        ]) {
          await prisma.plan.create({
            data: {
              id,
              tenantId,
              projectId,
              key,
              title: key,
              kind: 'implementation',
              createdAt: stamp,
              updatedAt: stamp,
            },
          })
        }
        const input = {
          tenantId,
          planId,
          kind: 'runbook' as PlanDocumentKind,
          path: 'runbook.md',
          title: 'Runbook',
          body: 'hello',
          now: Number(stamp),
        }
        const write = (value: typeof input) =>
          prisma.$transaction((tx) => upsertPlanDocument(tx, value))
        expect(await write(input)).toBe('created')
        expect(await write({ ...input, now: input.now + 1 })).toBe('unchanged')
        expect(
          (await getPlanDocument(tenantId, planId, input.path))?.updatedAt
        ).toBe(stamp)
        expect(
          await write({ ...input, body: 'héllo 🌍', now: input.now + 2 })
        ).toBe('updated')
        expect(
          await getPlanDocument(tenantId, planId, input.path)
        ).toMatchObject({
          contentHash: createHash('sha256').update('héllo 🌍').digest('hex'),
          byteSize: Buffer.byteLength('héllo 🌍'),
          updatedAt: stamp + 2n,
        })
        expect(await write({ ...input, planId: otherPlanId })).toBe('created')
        await write({ ...input, kind: 'guidance', path: 'z.md' })
        await write({ ...input, kind: 'guidance', path: 'a.md' })
        const rows = await listPlanDocuments(tenantId, planId)
        expect(rows.map((row) => row.path)).toEqual([
          'runbook.md',
          'a.md',
          'z.md',
        ])
        expect(rows.every((row) => !('body' in row))).toBe(true)
        expect(
          await listPlanDocuments(tenantId, planId, 'guidance')
        ).toHaveLength(2)
        expect(await countPlanDocuments(tenantId, planId)).toBe(3)
        expect(
          await getPlanDocument('wrong-tenant', planId, input.path)
        ).toBeNull()
        await prisma.plan.delete({ where: { id: planId } })
        expect(await countPlanDocuments(tenantId, planId)).toBe(0)
        expect(await countPlanDocuments(tenantId, otherPlanId)).toBe(1)
      } finally {
        await prisma.tenant.delete({ where: { id: tenantId } })
      }
    })
    afterAll(async () => {
      const { disconnectDb } = await import('../../db/index.js')
      await disconnectDb()
    })
  }
)
