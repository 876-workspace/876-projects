import { beforeEach, describe, expect, it, vi } from 'vitest'

type L = {
  id: string
  tenantId: string
  parentId: string | null
  isGroup: boolean
}

const state = vi.hoisted(() => ({
  labels: [] as L[],
  issueLabels: [] as { issueId: string; labelId: string }[],
  entityLabels: [] as {
    tenantId: string
    subjectType: string
    subjectId: string
    labelId: string
    createdAt: bigint
  }[],
  events: [] as Record<string, unknown>[],
  labeled: [] as {
    issueId: string
    toValue: string
    createdAt: bigint
  }[],
}))

const fakeDb = vi.hoisted(() => {
  const inList = (v: unknown, w?: { in?: unknown[] }) =>
    !w?.in || w.in.includes(v)
  const db: Record<string, unknown> = {
    label: {
      findMany: async ({ where }: { where: Record<string, any> }) =>
        state.labels.filter(
          (l) =>
            l.tenantId === where.tenantId &&
            inList(l.id, where.id) &&
            (where.parentId === undefined || l.parentId === where.parentId) &&
            (where.id?.not === undefined || l.id !== where.id.not)
        ),
      findFirst: async ({ where }: { where: Record<string, any> }) =>
        state.labels.find(
          (l) => l.tenantId === where.tenantId && l.id === where.id
        ) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: any }) => {
        const row = state.labels.find((l) => l.id === where.id)!
        Object.assign(row, data)
        return row
      },
    },
    issueLabel: {
      findMany: async ({ where }: { where: Record<string, any> }) =>
        state.issueLabels.filter(
          (r) =>
            (where.labelId === undefined ||
              (typeof where.labelId === 'string'
                ? r.labelId === where.labelId
                : inList(r.labelId, where.labelId))) &&
            inList(r.issueId, where.issueId)
        ),
      deleteMany: async ({ where }: { where: Record<string, any> }) => {
        state.issueLabels = state.issueLabels.filter(
          (r) =>
            !(r.issueId === where.issueId && inList(r.labelId, where.labelId))
        )
      },
    },
    entityLabel: {
      findMany: async ({ where }: { where: Record<string, any> }) =>
        state.entityLabels.filter(
          (r) =>
            (where.subjectType === undefined ||
              r.subjectType === where.subjectType) &&
            (typeof where.labelId === 'string'
              ? r.labelId === where.labelId
              : inList(r.labelId, where.labelId)) &&
            inList(r.subjectId, where.subjectId)
        ),
      deleteMany: async ({ where }: { where: Record<string, any> }) => {
        state.entityLabels = state.entityLabels.filter(
          (r) =>
            !(
              r.subjectType === where.subjectType &&
              r.subjectId === where.subjectId &&
              inList(r.labelId, where.labelId)
            )
        )
      },
    },
    issueEvent: {
      findMany: async () => state.labeled,
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        state.events.push(...data)
      },
    },
  }
  return db
})

vi.mock('../../../db/index.js', () => ({
  prisma: {
    ...fakeDb,
    $transaction: (fn: (tx: unknown) => unknown) => fn(fakeDb),
  },
}))

const { collapseGroupSelection, moveIntoGroup, validateGroupParent } =
  await import('../label-groups.js')

const T = 't1'
const label = (id: string, parentId: string | null = null, isGroup = false) =>
  state.labels.push({ id, tenantId: T, parentId, isGroup })

beforeEach(() => {
  state.labels = []
  state.issueLabels = []
  state.entityLabels = []
  state.events = []
  state.labeled = []
  label('grp', null, true)
  label('a', 'grp')
  label('b', 'grp')
  label('c', 'grp')
  label('solo')
})

describe('collapseGroupSelection', () => {
  it('keeps the last child of a group and every ungrouped label', async () => {
    const r = await collapseGroupSelection(
      T,
      ['a', 'solo', 'b'],
      fakeDb as never
    )
    expect(r.data).toEqual(['solo', 'b'])
  })

  it('retains archived labels already on the record but refuses adding them', async () => {
    Object.assign(state.labels.find((entry) => entry.id === 'solo')!, { archivedAt: 1n })
    expect((await collapseGroupSelection(T, ['solo'], fakeDb as never)).error?.code)
      .toBe('projects/label-archived')
    expect((await collapseGroupSelection(T, ['solo'], fakeDb as never, ['solo'])).data)
      .toEqual(['solo'])
  })

  it('rejects applying a group itself', async () => {
    const r = await collapseGroupSelection(T, ['grp'], fakeDb as never)
    expect(r.error?.code).toBe('projects/label-group-invalid')
  })
})

describe('depth limit', () => {
  it('rejects a parent that is not a group', async () => {
    const r = await validateGroupParent(T, 'solo', 'a')
    expect(r.error?.code).toBe('projects/label-group-invalid')
  })

  it('rejects a label as its own group', async () => {
    const r = await validateGroupParent(T, 'grp', 'grp')
    expect(r.error?.code).toBe('projects/label-group-invalid')
  })

  it('accepts a group', async () => {
    const r = await validateGroupParent(T, 'solo', 'grp')
    expect(r.error).toBeNull()
  })
})

describe('moveIntoGroup conflicts', () => {
  beforeEach(() => {
    state.issueLabels = [
      { issueId: 'i1', labelId: 'solo' },
      { issueId: 'i1', labelId: 'a' },
      { issueId: 'i2', labelId: 'solo' },
    ]
    state.entityLabels = [
      {
        tenantId: T,
        subjectType: 'project',
        subjectId: 'p1',
        labelId: 'solo',
        createdAt: BigInt(5),
      },
      {
        tenantId: T,
        subjectType: 'project',
        subjectId: 'p1',
        labelId: 'b',
        createdAt: BigInt(9),
      },
    ]
  })

  it('returns 409 counts and changes nothing without resolve', async () => {
    const r = await moveIntoGroup(
      T,
      'solo',
      'grp',
      { parentId: 'grp' },
      undefined
    )
    expect(r.error?.code).toBe('projects/label-group-conflict')
    expect(r.error?.httpStatus).toBe(409)
    expect(r.error?.details).toEqual({ issues: 1, projects: 1, initiatives: 0 })
    expect(state.labels.find((l) => l.id === 'solo')?.parentId).toBeNull()
    expect(state.issueLabels).toHaveLength(3)
  })

  it('keep-latest removes older duplicates with events', async () => {
    state.labeled = [
      { issueId: 'i1', toValue: 'a', createdAt: BigInt(20) },
      { issueId: 'i1', toValue: 'solo', createdAt: BigInt(10) },
    ]
    const r = await moveIntoGroup(
      T,
      'solo',
      'grp',
      { parentId: 'grp' },
      'keep-latest'
    )
    expect(r.error).toBeNull()
    expect(state.labels.find((l) => l.id === 'solo')?.parentId).toBe('grp')
    expect(state.issueLabels.filter((x) => x.issueId === 'i1')).toEqual([
      { issueId: 'i1', labelId: 'a' },
    ])
    expect(state.events).toEqual([
      {
        id: expect.any(String),
        tenantId: T,
        issueId: 'i1',
        actorType: 'system',
        type: 'unlabeled',
        fromValue: 'solo',
        toValue: null,
        metadata: { reason: 'label-group-keep-latest' },
        createdAt: expect.any(BigInt),
      },
    ])
    expect(state.issueLabels).toContainEqual({ issueId: 'i2', labelId: 'solo' })
    // project: b is newer than solo, so solo is removed
    expect(state.entityLabels.map((e) => e.labelId)).toEqual(['b'])
  })

  it('moves freely when there are no duplicates', async () => {
    state.issueLabels = [{ issueId: 'i2', labelId: 'solo' }]
    state.entityLabels = []
    const r = await moveIntoGroup(
      T,
      'solo',
      'grp',
      { parentId: 'grp' },
      undefined
    )
    expect(r.error).toBeNull()
  })
})
