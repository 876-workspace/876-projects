import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  tenantsMod,
  projectsMod,
  issuesMod,
  workStructureMod,
  automationMod,
  repository,
} = vi.hoisted(() => ({
  tenantsMod: { resolveTenant: vi.fn() },
  projectsMod: { resolveProject: vi.fn() },
  issuesMod: { resolveIssue: vi.fn() },
  workStructureMod: { resolveGoalById: vi.fn() },
  automationMod: {
    createNotificationRecord: vi.fn(),
    filterEnabledRecipients: vi.fn(),
  },
  repository: {
    upsertFollows: vi.fn(),
    upsertTenantFollows: vi.fn(),
    followOne: vi.fn(),
    removeFollow: vi.fn(),
    listForSubject: vi.fn(),
    findFollow: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../../projects/index.js', () => projectsMod)
vi.mock('../../issues/index.js', () => issuesMod)
vi.mock('../../work-structure/index.js', () => workStructureMod)
vi.mock('../../automation/index.js', () => automationMod)
vi.mock('../followers.repository.js', () => repository)

const service = await import('../followers.service.js')

const tenant = { id: 'ten_alpha' }
const project = { id: 'prj_alpha' }

const followerRow = {
  id: 'flw_1',
  tenantId: tenant.id,
  subjectType: 'project',
  subjectId: project.id,
  userId: 'usr_ada',
  createdAt: 1787767200n,
}

beforeEach(() => {
  vi.clearAllMocks()
  tenantsMod.resolveTenant.mockResolvedValue(tenant)
  projectsMod.resolveProject.mockResolvedValue(project)
  automationMod.filterEnabledRecipients.mockImplementation(
    async (_t: string, _k: string, ids: string[]) => ids
  )
})

describe('followers service', () => {
  it('follows a project and serializes the follower', async () => {
    repository.followOne.mockResolvedValue(followerRow)

    const result = await service.follow('org_1', {
      subjectType: 'project',
      subjectId: project.id,
      userId: 'usr_ada',
    })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.follower',
      userId: 'usr_ada',
      createdAt: 1787767200,
    })
    expect(repository.followOne).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({
        subjectType: 'project',
        subjectId: project.id,
        userId: 'usr_ada',
      })
    )
  })

  it('rejects follows for unknown work items', async () => {
    issuesMod.resolveIssue.mockResolvedValue(null)

    const result = await service.follow('org_1', {
      subjectType: 'work-item',
      subjectId: 'iss_missing',
      userId: 'usr_ada',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/issue-not-found')
  })

  it('stores the canonical issue id when following by identifier', async () => {
    issuesMod.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
    repository.followOne.mockResolvedValue({ ...followerRow, subjectType: 'work-item', subjectId: 'iss_1' })

    const result = await service.follow('org_1', {
      subjectType: 'work-item', subjectId: 'PROJ-162', userId: 'usr_ada',
    })

    expect(result.error).toBeNull()
    expect(repository.followOne).toHaveBeenCalledWith(tenant.id, expect.objectContaining({ subjectId: 'iss_1' }))
  })

  it('uses the canonical issue id and user filter when listing followers', async () => {
    issuesMod.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
    repository.listForSubject.mockResolvedValue([])

    const result = await service.list('org_1', {
      subjectType: 'work-item', subjectId: 'PROJ-162', userId: 'usr_ada', limit: 1,
    })

    expect(result).toEqual({ data: { items: [], hasMore: false, totalCount: null }, error: null })
    expect(repository.listForSubject).toHaveBeenCalledWith(tenant.id, 'work-item', 'iss_1', {
      limit: 1, startingAfter: undefined, userId: 'usr_ada',
    })
  })

  it('unfollows and reports whether a row was removed', async () => {
    repository.removeFollow.mockResolvedValue(true)

    const result = await service.unfollow(
      'org_1',
      'project',
      project.id,
      'usr_ada'
    )

    expect(result.error).toBeNull()
    expect(result.data).toEqual({ unfollowed: true })
    expect(repository.removeFollow).toHaveBeenCalledWith(
      tenant.id,
      'project',
      project.id,
      'usr_ada',
      expect.any(String),
      expect.any(BigInt)
    )
  })

  it('lists followers with limit+1 pagination', async () => {
    const rows = [
      followerRow,
      { ...followerRow, id: 'flw_2' },
      { ...followerRow, id: 'flw_3' },
    ]
    repository.listForSubject.mockResolvedValue(rows)

    const result = await service.list('org_1', {
      subjectType: 'project',
      subjectId: project.id,
      limit: 2,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(2)
    expect(result.data?.hasMore).toBe(true)
  })

  it('notifies mentioned users with mention-kind records', async () => {
    await service.notifyMentionedUsers({
      tenantId: tenant.id,
      userIds: ['usr_ada', 'usr_grace'],
      subjectType: 'discussion',
      subjectId: 'dsc_1',
      title: 'You were mentioned',
    })

    expect(automationMod.createNotificationRecord).toHaveBeenCalledTimes(2)
    expect(automationMod.createNotificationRecord).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ userId: 'usr_ada', kind: 'mention' })
    )
  })

  it('mentionedUserIds excludes the author self mention', () => {
    expect(
      service.mentionedUserIds(
        '@[Me](user:usr_me) plus @[Ada](user:usr_ada)',
        'usr_me'
      )
    ).toEqual(['usr_ada'])
  })

  describe('subscriptions', () => {
    const issueSubject = { subjectType: 'work-item', subjectId: 'PROJ-1' } as const

    it('answers not-found for an Issue the viewer cannot read', async () => {
      issuesMod.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
      const canRead = vi.fn().mockResolvedValue(false)

      for (const run of [
        service.subscriptionStatus,
        service.subscribe,
        service.unsubscribe,
      ]) {
        const result = await run('org_1', issueSubject, 'usr_ada', canRead)
        expect(result.data).toBeNull()
        expect(result.error?.code).toBe('projects/issue-not-found')
      }
      expect(canRead).toHaveBeenCalledWith('iss_1')
      expect(repository.followOne).not.toHaveBeenCalled()
      expect(repository.removeFollow).not.toHaveBeenCalled()
    })

    it('subscribes and unsubscribes a readable Issue by canonical id', async () => {
      issuesMod.resolveIssue.mockResolvedValue({ id: 'iss_1', deletedAt: null })
      const canRead = vi.fn().mockResolvedValue(true)

      const on = await service.subscribe('org_1', issueSubject, 'usr_ada', canRead)
      expect(on.data).toMatchObject({ subjectId: 'iss_1', subscribed: true, optedOut: false })
      expect(repository.followOne).toHaveBeenCalledWith(
        tenant.id,
        expect.objectContaining({ subjectId: 'iss_1', userId: 'usr_ada' })
      )

      const off = await service.unsubscribe('org_1', issueSubject, 'usr_ada', canRead)
      expect(off.data).toMatchObject({ subscribed: false, optedOut: true })
    })

    it('reports status including an explicit opt-out for a Project', async () => {
      const canRead = vi.fn()
      repository.findFollow.mockResolvedValue({ unsubscribed: true })
      const result = await service.subscriptionStatus(
        'org_1',
        { subjectType: 'project', subjectId: project.id },
        'usr_ada',
        canRead
      )
      expect(result.data).toMatchObject({ subscribed: false, optedOut: true })
      expect(canRead).not.toHaveBeenCalled()

      repository.findFollow.mockResolvedValue(null)
      const none = await service.subscriptionStatus(
        'org_1',
        { subjectType: 'project', subjectId: project.id },
        'usr_ada',
        canRead
      )
      expect(none.data).toMatchObject({ subscribed: false, optedOut: false })
    })
  })

  it('skips mention notifications for users who disabled them', async () => {
    automationMod.filterEnabledRecipients.mockResolvedValue(['usr_bob'])
    await service.notifyMentionedUsers({
      tenantId: tenant.id,
      userIds: ['usr_ada', 'usr_bob'],
      subjectType: 'work-item',
      subjectId: 'iss_1',
      title: 'Mentioned',
    })
    expect(automationMod.filterEnabledRecipients).toHaveBeenCalledTimes(1)
    expect(automationMod.createNotificationRecord).toHaveBeenCalledTimes(1)
    expect(automationMod.createNotificationRecord).toHaveBeenCalledWith(
      tenant.id,
      expect.objectContaining({ userId: 'usr_bob', preferenceChecked: true })
    )
  })
})
