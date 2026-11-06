import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolvePlanWriteContent } from './plans.content.js'

const db = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    planAssociation: { findFirst: vi.fn(), createMany: vi.fn() },
    plan: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    planRevision: { findFirst: vi.fn(), create: vi.fn(), count: vi.fn() },
    run: { findFirst: vi.fn(), update: vi.fn() },
  }
  return {
    tx,
    transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  }
})
vi.mock('../../db/index.js', () => ({
  prisma: { $transaction: db.transaction },
}))
import { writeIssuePlan } from './plan.repository.js'
import { createPlan, updatePlan } from './plans.repository.js'

const initial = {
  schema: '876.richdoc',
  version: 1,
  blocks: [{ id: 'a', type: 'divider', data: {} }],
}
beforeEach(() => {
  vi.clearAllMocks()
  db.tx.planAssociation.findFirst.mockResolvedValue(null)
  db.tx.plan.findMany.mockResolvedValue([
    { id: 'plan', status: 'active', currentRevisionId: 'revision' },
  ])
  db.tx.planRevision.findFirst.mockResolvedValue({
    contentFormat: 'richdoc',
    contentJson: initial,
  })
})

describe('issue plan transaction', () => {
  it('validates a patch dry run under the revision lock without writes', async () => {
    const result = await writeIssuePlan({
      tenantId: 'tenant',
      projectId: 'project',
      issueId: 'issue',
      slug: 'plan',
      status: 'active',
      bodyMarkdown: '',
      timestamp: 1n,
      expectedRevisionId: 'revision',
      dryRun: true,
      prepareContent: async (previous) =>
        resolvePlanWriteContent(
          {
            contentPatch: [{ op: 'remove', blockId: 'a' }],
            expectedRevisionId: 'revision',
          },
          previous
            ? {
                contentFormat: previous.contentFormat,
                content: previous.contentJson,
              }
            : null
        ),
    })
    expect(result).toMatchObject({
      status: 'dry-run',
      content: { format: 'richdoc', doc: { blocks: [] } },
    })
    expect(db.tx.plan.create).not.toHaveBeenCalled()
    expect(db.tx.plan.update).not.toHaveBeenCalled()
    expect(db.tx.plan.updateMany).not.toHaveBeenCalled()
    expect(db.tx.planRevision.create).not.toHaveBeenCalled()
    expect(db.tx.planAssociation.createMany).not.toHaveBeenCalled()
    expect(db.tx.run.update).not.toHaveBeenCalled()
  })
  it('reports a stale revision before preparing content', async () => {
    const prepareContent = vi.fn()
    const result = await writeIssuePlan({
      tenantId: 'tenant',
      projectId: 'project',
      issueId: 'issue',
      slug: 'plan',
      status: 'active',
      bodyMarkdown: '',
      timestamp: 1n,
      expectedRevisionId: 'stale',
      dryRun: true,
      prepareContent,
    })
    expect(result).toEqual({
      status: 'conflict',
      currentRevisionId: 'revision',
    })
    expect(prepareContent).not.toHaveBeenCalled()
    expect(db.tx.plan.update).not.toHaveBeenCalled()
  })
})

describe('plan dry-run transactions', () => {
  it('checks creation without inserting a plan or revision', async () => {
    const result = await createPlan(
      'tenant',
      'project',
      {
        title: 'Plan',
        body: 'Plan body',
        kind: 'exploration',
        status: 'draft',
        associations: [],
        contentFormat: 'markdown',
        contentJson: null,
        contentSchemaVersion: null,
        dryRun: true,
      },
      1n
    )
    expect(result).toEqual({ error: null, planId: null })
    expect(db.tx.plan.create).not.toHaveBeenCalled()
    expect(db.tx.planRevision.create).not.toHaveBeenCalled()
  })
  it('checks the update revision before returning without writes', async () => {
    db.tx.$queryRaw.mockResolvedValue([
      { id: 'plan', currentRevisionId: 'revision', status: 'draft' },
    ])
    const input = {
      body: 'Plan body',
      contentFormat: 'markdown',
      contentJson: null,
      contentSchemaVersion: null,
      dryRun: true,
    }
    expect(
      await updatePlan('tenant', 'project', 'plan', input, 1n, 'stale')
    ).toEqual({ status: 'conflict', currentRevisionId: 'revision' })
    expect(
      await updatePlan('tenant', 'project', 'plan', input, 1n, 'revision')
    ).toEqual({ status: 'dry-run' })
    expect(db.tx.plan.update).not.toHaveBeenCalled()
    expect(db.tx.planRevision.create).not.toHaveBeenCalled()
  })
})
