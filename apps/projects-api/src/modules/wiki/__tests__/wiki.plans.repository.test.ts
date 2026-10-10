import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planCreateSchema, plansQuerySchema } from '@876/projects/contracts'

const { tx, prisma } = vi.hoisted(() => {
  const tx = {
    project: { findFirst: vi.fn() },
    milestone: { findFirst: vi.fn() },
    issue: { findFirst: vi.fn() },
    implementationRun: { findFirst: vi.fn() },
    capture: { findFirst: vi.fn(), updateMany: vi.fn() },
    softwareEntity: { findFirst: vi.fn() },
    wikiPage: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    wikiPageAssociation: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
      findMany: vi.fn(),
    },
    wikiRevision: {
      findMany: vi.fn(),
      create: vi.fn(),
      findFirstOrThrow: vi.fn(),
      count: vi.fn(),
    },
    wikiPlanMetadata: { update: vi.fn() },
  }
  return {
    tx,
    prisma: {
      ...tx,
      $transaction: vi.fn(async (callback: (db: typeof tx) => unknown) =>
        callback(tx)
      ),
    },
  }
})
vi.mock('../../../db/index.js', () => ({ prisma }))
const repository = await import('../wiki.plans.repository.js')
const associations = await import('../wiki.associations.repository.js')

function resolved<T extends { body?: string }>(input: T) {
  return {
    ...input,
    body: input.body ?? '',
    contentFormat: 'markdown',
    contentJson: null,
    contentSchemaVersion: null,
  }
}
const page = {
  id: 'wpg_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  kind: 'plan',
  issueId: null,
  implementationRunId: null,
}
beforeEach(() => {
  vi.clearAllMocks()
  tx.wikiPage.findFirst.mockResolvedValue(page)
  tx.issue.findFirst.mockResolvedValue({ id: 'iss_1' })
  tx.milestone.findFirst.mockResolvedValue({ id: 'ms_1' })
  tx.implementationRun.findFirst.mockResolvedValue({ id: 'run_1' })
})

describe('Wiki Plan persistence invariants', () => {
  it('stores one body/revision for a Phase and two Issues', async () => {
    const input = resolved(
      planCreateSchema.parse({
        title: 'Outcome',
        body: 'One body',
        authorExecutionId: 'agex_1',
        associations: [
          { targetType: 'phase', targetId: 'ms_1', relation: 'plans' },
          { targetType: 'issue', targetId: 'iss_1', relation: 'plans' },
          { targetType: 'issue', targetId: 'iss_2', relation: 'plans' },
        ],
      })
    )
    const result = await repository.createPlan('ten_1', 'prj_1', input, 1n)
    expect(result.error).toBeNull()
    expect(tx.wikiPage.create).toHaveBeenCalledTimes(1)
    const write = tx.wikiPage.create.mock.calls[0]![0].data
    expect(write.revisions.create).toMatchObject({
      body: 'One body',
      authorUserId: null,
      authorExecutionId: 'agex_1',
      planRevisionNumber: 1,
    })
    expect(
      tx.wikiPageAssociation.createMany.mock.calls[0]![0].data
    ).toHaveLength(3)
    expect(tx.milestone.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'ms_1',
        tenantId: 'ten_1',
        projectId: 'prj_1',
        deletedAt: null,
      },
      select: { id: true },
    })
    expect(tx.issue.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'iss_2',
        tenantId: 'ten_1',
        projectId: 'prj_1',
        deletedAt: null,
      },
      select: { id: true },
    })
  })

  it('rejects missing, deleted or foreign targets before writing content', async () => {
    tx.issue.findFirst.mockResolvedValue(null)
    const result = await repository.createPlan(
      'ten_1',
      'prj_1',
      resolved(
        planCreateSchema.parse({
          title: 'Plan',
          body: 'Intent',
          associations: [
            { targetType: 'issue', targetId: 'foreign', relation: 'plans' },
          ],
        })
      ),
      1n
    )
    expect(result.error).toContain('tenant and Project')
    expect(tx.wikiPage.create).not.toHaveBeenCalled()
  })

  it('rejects unverifiable Software Entity IDs rather than inventing a catalog', async () => {
    tx.softwareEntity.findFirst.mockResolvedValue(null)
    const error = await associations.replaceAssociations(
      page,
      [
        {
          targetType: 'software-entity',
          targetId: 'unknown',
          relation: 'plans',
        },
      ],
      1n
    )
    expect(error).toContain('tenant and Project')
    expect(tx.softwareEntity.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'unknown',
        tenantId: 'ten_1',
        projectId: 'prj_1',
        archivedAt: null,
      },
      select: { id: true },
    })
    expect(tx.wikiPageAssociation.createMany).not.toHaveBeenCalled()
  })

  it('accepts Software Entity targets that resolve in this tenant and Project', async () => {
    tx.softwareEntity.findFirst.mockResolvedValue({ id: 'swent_1' })
    const error = await associations.replaceAssociations(
      page,
      [
        {
          targetType: 'software-entity',
          targetId: 'swent_1',
          relation: 'plans',
        },
      ],
      1n
    )
    expect(error).toBeNull()
    expect(
      tx.wikiPageAssociation.createMany.mock.calls[0]![0].data
    ).toHaveLength(1)
    expect(
      tx.wikiPageAssociation.createMany.mock.calls[0]![0].data[0]
    ).toMatchObject({ targetType: 'software-entity', targetId: 'swent_1' })
  })

  it('does not mutate links on a deleted page', async () => {
    tx.wikiPage.findFirst.mockResolvedValue(null)
    expect(await associations.replaceAssociations(page, [], 1n)).toBe(
      'The document no longer exists.'
    )
    expect(tx.wikiPageAssociation.deleteMany).not.toHaveBeenCalled()
  })

  it('retains the canonical owning Issue and never rewrites a Run pin', async () => {
    tx.wikiPage.findFirst.mockResolvedValue({
      ...page,
      kind: 'implementation-plan',
      issueId: 'iss_1',
    })
    expect(await associations.replaceAssociations(page, [], 1n)).toContain(
      'owning Issue'
    )
    expect(tx.wikiPageAssociation.deleteMany).not.toHaveBeenCalled()
    expect(tx.implementationRun.findFirst).not.toHaveBeenCalled()
  })

  it('merges historical Issue/Run links without duplicates', async () => {
    tx.wikiPageAssociation.findMany.mockResolvedValue([
      { targetType: 'issue', targetId: 'iss_1', relation: 'plans' },
    ])
    expect(
      await associations.readAssociations({
        ...page,
        kind: 'implementation-plan',
        issueId: 'iss_1',
        implementationRunId: 'run_1',
      })
    ).toEqual([
      { targetType: 'issue', targetId: 'iss_1', relation: 'plans' },
      { targetType: 'run', targetId: 'run_1', relation: 'documents' },
    ])
  })

  it('bounds list reads and includes canonical plans with their existing lifecycle', async () => {
    await repository.listPlans(
      'ten_1',
      'prj_1',
      plansQuerySchema.parse({
        limit: 2,
        status: 'active',
        starting_after: 'wpg_0',
      })
    )
    expect(tx.wikiPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_1',
          projectId: 'prj_1',
          deletedAt: null,
        }),
        take: 3,
        cursor: { id: 'wpg_0' },
        skip: 1,
        include: {
          planMetadata: true,
          _count: { select: { revisions: true } },
        },
      })
    )
    expect(tx.wikiPage.findMany.mock.calls[0]![0]).not.toHaveProperty(
      'include.revisions'
    )
  })

  it('filters Phase links in the scoped database query before pagination', async () => {
    await repository.listPlans(
      'ten_1',
      'prj_1',
      plansQuerySchema.parse({ phaseId: 'ms_1', limit: 2 })
    )
    expect(tx.wikiPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          associations: {
            some: {
              tenantId: 'ten_1',
              projectId: 'prj_1',
              targetType: 'phase',
              targetId: 'ms_1',
            },
          },
        }),
        take: 3,
      })
    )
  })

  it('reads bounded revision metadata without historical bodies', async () => {
    await repository.planHistory('ten_1', 'wpg_1', {
      limit: 5,
      starting_after: 'wrv_0',
    })
    expect(tx.wikiRevision.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'ten_1', pageId: 'wpg_1' },
        take: 6,
        cursor: { id: 'wrv_0' },
        skip: 1,
      })
    )
    expect(
      tx.wikiRevision.findMany.mock.calls[0]![0].select
    ).not.toHaveProperty('body')
  })

  it('promotes a Capture atomically without creating an Issue or Run', async () => {
    tx.capture.findFirst.mockResolvedValue({
      id: 'cap_1',
      title: 'Original thought',
      body: 'Original body',
      source: 'mobile',
    })
    tx.capture.updateMany.mockResolvedValue({ count: 1 })
    await repository.createPlan(
      'ten_1',
      'prj_1',
      resolved(
        planCreateSchema.parse({
          title: 'Ignored',
          body: 'Ignored',
          authorUserId: 'user_1',
        })
      ),
      1n,
      'cap_1'
    )
    expect(tx.capture.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'cap_1',
        tenantId: 'ten_1',
        status: 'inbox',
        OR: [{ projectId: 'prj_1' }, { projectId: null }],
      },
      data: { status: 'promoted', projectId: 'prj_1', updatedAt: 1n },
    })
    expect(tx.wikiPage.create.mock.calls[0]![0].data).toMatchObject({
      title: 'Original thought',
      revisions: { create: { body: 'Original body', authorUserId: 'user_1' } },
    })
    expect(
      tx.wikiPageAssociation.createMany.mock.calls[0]![0].data[0]
    ).toMatchObject({
      targetType: 'capture',
      targetId: 'cap_1',
      relation: 'originated-from',
    })
    expect(tx.issue.findFirst).not.toHaveBeenCalled()
    expect(tx.implementationRun.findFirst).not.toHaveBeenCalled()
  })

  it('does not promote a Capture twice under concurrent claims', async () => {
    tx.capture.findFirst.mockResolvedValue({ title: 'Thought', body: null })
    tx.capture.updateMany.mockResolvedValue({ count: 0 })
    const result = await repository.createPlan(
      'ten_1',
      'prj_1',
      resolved(planCreateSchema.parse({ title: 'T', body: 'B' })),
      1n,
      'cap_1'
    )
    expect(result.error).toContain('already been promoted')
    expect(tx.wikiPage.create).not.toHaveBeenCalled()
  })
})
