import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  retrieveJob: vi.fn(),
  updateJobPreview: vi.fn(),
  resolveTenant: vi.fn(),
  isWorkspaceMember: vi.fn(),
  resolveVerifiedUserByEmail: vi.fn(),
}))
vi.mock('../imports.repository.js', () => ({
  retrieveJob: h.retrieveJob,
  updateJobPreview: h.updateJobPreview,
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: h.resolveTenant }))
vi.mock('../../../platform/workspace-membership.js', () => ({
  isWorkspaceMember: h.isWorkspaceMember,
}))
vi.mock('../linear-resolve.js', () => ({
  resolveVerifiedUserByEmail: h.resolveVerifiedUserByEmail,
}))

const { buildPeople, listLinearPeople, setLinearPersonMapping } = await import('../linear-people.js')

const people = [
  { linearId: 'u1', name: 'Ann', email: 'ann@x.io', userId: 'user_ann', matchedBy: 'email' },
  { linearId: 'u2', name: 'Bob', email: null, userId: null, matchedBy: null },
]
const job = (over: Record<string, unknown> = {}) => ({
  id: 'impj_1', source: 'linear-api', status: 'preview', fetchStatus: 'complete',
  preview: { rows: [], notes: [], people }, ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  h.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  h.retrieveJob.mockResolvedValue(job())
  h.isWorkspaceMember.mockResolvedValue(true)
})

describe('buildPeople', () => {
  it('matches by verified email only; people without an email stay unmatched', async () => {
    h.resolveVerifiedUserByEmail.mockImplementation(async (_org: string, email: string) =>
      email === 'ann@x.io' ? 'user_ann' : null
    )
    const result = await buildPeople('org_1', [
      { id: 'u1', name: 'Ann', email: 'ann@x.io' },
      { id: 'u2', name: 'Bob', email: null },
      { id: 'u3', name: 'Cy', email: 'cy@x.io' },
    ])
    expect(result.map((person) => [person.linearId, person.userId, person.matchedBy])).toEqual([
      ['u1', 'user_ann', 'email'],
      ['u2', null, null],
      ['u3', null, null],
    ])
    expect(h.resolveVerifiedUserByEmail).toHaveBeenCalledTimes(2)
  })
})

describe('listLinearPeople', () => {
  it('lists the stored mapping and hides non-Linear jobs', async () => {
    expect((await listLinearPeople('org_1', 'impj_1')).data).toEqual(people)
    h.retrieveJob.mockResolvedValue(job({ source: 'csv' }))
    expect((await listLinearPeople('org_1', 'impj_1')).error?.code).toBe('projects/import-job-not-found')
  })
})

describe('setLinearPersonMapping', () => {
  it('saves a manual match for an active member', async () => {
    const result = await setLinearPersonMapping('org_1', 'impj_1', 'u2', 'user_bob')
    expect(result.data?.[1]).toMatchObject({ userId: 'user_bob', matchedBy: 'manual' })
    expect(h.isWorkspaceMember).toHaveBeenCalledWith('org_1', 'user_bob')
    const saved = h.updateJobPreview.mock.calls[0]![2] as { people: unknown[]; rows: unknown[] }
    expect(saved.people[1]).toMatchObject({ userId: 'user_bob' })
    expect(saved.rows).toEqual([])
  })

  it('clears a match so the person is historical attribution only', async () => {
    const result = await setLinearPersonMapping('org_1', 'impj_1', 'u1', null)
    expect(result.data?.[0]).toMatchObject({ userId: null, matchedBy: null })
    expect(h.isWorkspaceMember).not.toHaveBeenCalled()
  })

  it('rejects a user who is not an active member, an unknown person and a committed job', async () => {
    h.isWorkspaceMember.mockResolvedValue(false)
    expect((await setLinearPersonMapping('org_1', 'impj_1', 'u2', 'user_x')).error?.code).toBe('projects/invalid-request')
    h.isWorkspaceMember.mockResolvedValue(true)
    expect((await setLinearPersonMapping('org_1', 'impj_1', 'nope', 'user_x')).error?.code).toBe('projects/invalid-request')
    h.retrieveJob.mockResolvedValue(job({ status: 'committed' }))
    expect((await setLinearPersonMapping('org_1', 'impj_1', 'u2', 'user_x')).error?.code).toBe('projects/import-job-not-ready')
    h.retrieveJob.mockResolvedValue(job({ fetchStatus: 'fetching' }))
    expect((await setLinearPersonMapping('org_1', 'impj_1', 'u2', 'user_x')).error?.code).toBe('projects/import-job-not-ready')
    expect(h.updateJobPreview).not.toHaveBeenCalled()
  })
})
