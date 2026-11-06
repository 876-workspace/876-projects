import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  listEffective: vi.fn(),
  coreTeamGet: vi.fn(),
  isWorkspaceMember: vi.fn(),
}))

vi.mock('../../work-structure/index.js', () => ({
  listEffectiveWorkflowStates: h.listEffective,
}))
vi.mock('../../../platform/team-identity.js', async (original) => ({
  ...(await original<object>()),
  coreTeamGet: h.coreTeamGet,
}))
vi.mock('../../../platform/workspace-membership.js', async (original) => ({
  ...(await original<object>()),
  isWorkspaceMember: h.isWorkspaceMember,
}))

const { linearStateCategory, resolveLinearWorkflowState, resolveVerifiedUserByEmail } =
  await import('../linear-resolve.js')

const user = (over: Record<string, unknown> = {}) => ({
  id: 'usr_1',
  email: 'Ann@X.io',
  email_verified: true,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  h.isWorkspaceMember.mockResolvedValue(true)
})

describe('resolveVerifiedUserByEmail', () => {
  it('matches a verified active member case-insensitively', async () => {
    h.coreTeamGet.mockResolvedValueOnce({ data: [user()] })
    expect(await resolveVerifiedUserByEmail('org_1', ' ann@x.io ')).toBe('usr_1')
  })

  it('accepts a bare array response', async () => {
    h.coreTeamGet.mockResolvedValueOnce([user()])
    expect(await resolveVerifiedUserByEmail('org_1', 'ann@x.io')).toBe('usr_1')
  })

  it.each([
    ['unverified', { email_verified: false }],
    ['banned', { banned: true }],
    ['deleted', { deleted_at: 5 }],
    ['a different email', { email: 'other@x.io' }],
  ])('rejects %s users', async (_label, over) => {
    h.coreTeamGet.mockResolvedValueOnce([user(over)])
    expect(await resolveVerifiedUserByEmail('org_1', 'ann@x.io')).toBeNull()
  })

  it('rejects ambiguous matches', async () => {
    h.coreTeamGet.mockResolvedValueOnce([user(), user({ id: 'usr_2' })])
    expect(await resolveVerifiedUserByEmail('org_1', 'ann@x.io')).toBeNull()
  })

  it('rejects a user who is not a workspace member', async () => {
    h.coreTeamGet.mockResolvedValueOnce([user()])
    h.isWorkspaceMember.mockResolvedValueOnce(false)
    expect(await resolveVerifiedUserByEmail('org_1', 'ann@x.io')).toBeNull()
  })

  it('never looks up a display name, and returns null on lookup failure', async () => {
    expect(await resolveVerifiedUserByEmail('org_1', 'Ann Smith')).toBeNull()
    expect(h.coreTeamGet).not.toHaveBeenCalled()
    h.coreTeamGet.mockRejectedValueOnce(new Error('down'))
    expect(await resolveVerifiedUserByEmail('org_1', 'ann@x.io')).toBeNull()
    h.coreTeamGet.mockResolvedValueOnce({ unexpected: true })
    expect(await resolveVerifiedUserByEmail('org_1', 'ann@x.io')).toBeNull()
  })
})

describe('linearStateCategory', () => {
  it.each([
    ['Canceled', 'canceled'],
    ['Duplicate', 'canceled'],
    ['Done', 'completed'],
    ['In Progress', 'started'],
    ['In Review', 'started'],
    ['Backlog', 'backlog'],
    ['Todo', 'unstarted'],
    ['Weird', null],
  ])('%s -> %s', (name, category) => {
    expect(linearStateCategory(name)).toBe(category)
  })
})

describe('resolveLinearWorkflowState', () => {
  const states = [
    { key: 'todo', name: 'To Do', category: 'unstarted' },
    { key: 'doing', name: 'Doing', category: 'started' },
    { key: 'ready-for-qa', name: 'Ready for QA', category: 'started' },
  ]
  beforeEach(() => h.listEffective.mockResolvedValue(states))

  it('matches by name before type', async () => {
    expect(await resolveLinearWorkflowState('ten_1', 'doing')).toEqual({
      key: 'doing',
      matchedBy: 'name',
    })
  })

  it('matches a key written with spaces', async () => {
    expect(await resolveLinearWorkflowState('ten_1', 'Ready For QA')).toEqual({
      key: 'ready-for-qa',
      matchedBy: 'name',
    })
  })

  it('falls back to the state type', async () => {
    expect(await resolveLinearWorkflowState('ten_1', 'In Progress')).toEqual({
      key: 'doing',
      matchedBy: 'type',
    })
  })

  it('returns null when nothing matches', async () => {
    expect(await resolveLinearWorkflowState('ten_1', 'Zzz')).toBeNull()
    expect(await resolveLinearWorkflowState('ten_1', 'Done')).toBeNull()
  })

  it('resolves within the issue Team states via the work-structure rule', async () => {
    h.listEffective.mockResolvedValueOnce([
      { key: 'qa', name: 'QA', category: 'started' },
    ])
    expect(await resolveLinearWorkflowState('ten_1', 'In Review', 'team_1')).toEqual({
      key: 'qa',
      matchedBy: 'type',
    })
    expect(h.listEffective).toHaveBeenCalledWith('ten_1', 'team_1')
  })
})
