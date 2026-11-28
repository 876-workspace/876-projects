import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    softwareExample: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    softwareStatement: { findFirst: vi.fn() },
  }
  return {
    tx,
    prisma: {
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
  }
})

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('./knowledge.actor.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./knowledge.actor.js')>()),
  resolveProjectScope: vi.fn(async () => ({
    error: null,
    scope: { tenantId: 'ten_1', projectId: 'prj_1' },
  })),
  recordKnowledgeEvent: vi.fn(async () => undefined),
}))

const { updateExample } = await import('./knowledge.parts.js')
const { recordKnowledgeEvent } = await import('./knowledge.actor.js')

const person = { kind: 'person', userId: 'usr_1', executionId: null } as never
const service = { kind: 'service', userId: null, executionId: null } as never

const row = {
  id: 'ex_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  entityId: 'ent_1',
  statementId: null,
  title: 'T',
  given: 'G',
  when: 'W',
  then: 'Th',
  inputJson: { a: 1 },
  expectedJson: null,
  confirmedByUserId: 'usr_1',
  confirmedAt: 5n,
  revision: 1,
  createdAt: 1n,
  updatedAt: 1n,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tx.softwareExample.findFirst.mockResolvedValue(row)
  mocks.tx.softwareExample.updateMany.mockResolvedValue({ count: 1 })
  mocks.tx.softwareExample.findUniqueOrThrow.mockResolvedValue(row)
  mocks.tx.softwareStatement.findFirst.mockResolvedValue({ id: 'st_1' })
})

const data = () => mocks.tx.softwareExample.updateMany.mock.calls[0]?.[0].data

describe('updateExample (audit-a #10)', () => {
  it('applies patch.statement after checking it belongs to the entity', async () => {
    const res = await updateExample(person, 'org_1', 'prj_1', 'ex_1', {
      expectedRevision: 1,
      statement: 'st_1',
    })
    expect(res.error).toBeNull()
    expect(
      mocks.tx.softwareStatement.findFirst.mock.calls[0]?.[0].where
    ).toMatchObject({
      id: 'st_1',
      entityId: 'ent_1',
    })
    expect(data().statementId).toBe('st_1')
    expect(data().confirmedAt).toBeNull()
  })

  it('rejects a statement of another entity', async () => {
    mocks.tx.softwareStatement.findFirst.mockResolvedValue(null)
    const res = await updateExample(person, 'org_1', 'prj_1', 'ex_1', {
      expectedRevision: 1,
      statement: 'st_other',
    })
    expect(res.error?.code).toBe('projects/software-statement-not-found')
    expect(mocks.tx.softwareExample.updateMany).not.toHaveBeenCalled()
  })

  it('treats a PATCH that repeats the stored values as no edit', async () => {
    const res = await updateExample(service, 'org_1', 'prj_1', 'ex_1', {
      expectedRevision: 1,
      title: 'T',
      given: 'G',
      input: { a: 1 },
      statement: null,
    })
    // A non-person may send it without the person-only refusal, and the
    // confirmation stays. Nothing is written: no revision bump, no timestamp,
    // no event (S7; the old code still ran updateMany and recorded one).
    expect(res.error).toBeNull()
    expect(res.data?.revision).toBe(1)
    expect(mocks.tx.softwareExample.updateMany).not.toHaveBeenCalled()
    expect(recordKnowledgeEvent).not.toHaveBeenCalled()
  })

  it('refuses to link an archived statement (N3)', async () => {
    mocks.tx.softwareStatement.findFirst.mockResolvedValue(null)
    const res = await updateExample(person, 'org_1', 'prj_1', 'ex_1', {
      expectedRevision: 1,
      statement: 'st_archived',
    })
    expect(res.error?.code).toBe('projects/software-statement-not-found')
    expect(
      mocks.tx.softwareStatement.findFirst.mock.calls[0]?.[0].where
    ).toMatchObject({ archivedAt: null })
  })

  it('still refuses and clears on a real edit of a confirmed example', async () => {
    const refused = await updateExample(service, 'org_1', 'prj_1', 'ex_1', {
      expectedRevision: 1,
      title: 'Changed',
    })
    expect(refused.error?.code).toBe('projects/knowledge-person-required')
  })
})
