import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenantsMod, projectsMod, portalMod, repository } = vi.hoisted(() => ({
  tenantsMod: { resolveTenant: vi.fn() },
  projectsMod: { resolveProject: vi.fn(), setHealth: vi.fn() },
  portalMod: { listProjectLevelAttachmentLinks: vi.fn() },
  repository: {
    listResourcePins: vi.fn(),
    createResourcePin: vi.fn(),
    retrieveSavedView: vi.fn(),
    createSavedView: vi.fn(),
    nextSavedViewPosition: vi.fn(async () => 0),
    moveSavedView: vi.fn(),
    updateSavedView: vi.fn(),
    deleteSavedView: vi.fn(),
    listSavedViews: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../../projects/index.js', () => projectsMod)
vi.mock('../../portal/index.js', () => portalMod)
vi.mock('../../initiatives/index.js', () => ({
  resolveInitiative: vi.fn(async (_tenantId: string, ref: string) =>
    ref === 'ini_1' ? { id: 'ini_1' } : null
  ),
  setHealth: vi.fn(),
  recordUpdatePublished: vi.fn(),
  getInitiativeRollup: vi.fn(),
  isProjectAttached: vi.fn(),
}))
vi.mock('../../plans/index.js', () => ({
  resolvePlanById: vi.fn(async (_tenantId: string, id: string) =>
    id === 'pln_a'
      ? { id: 'pln_a', projectId: 'prj_a', title: 'Rollout plan' }
      : id === 'pln_other'
        ? { id: 'pln_other', projectId: 'prj_b', title: 'Other' }
        : null
  ),
}))
vi.mock('../../issues/index.js', () => ({ resolveIssue: vi.fn() }))
vi.mock('../../work-structure/index.js', () => ({ resolveGoalById: vi.fn() }))
vi.mock('../../discussions/index.js', () => ({
  resolveActor: async () => ({
    data: { kind: 'human', userId: null },
    error: null,
  }),
}))
vi.mock('../../collaboration/index.js', () => ({}))
vi.mock('../coordination.repository.js', () => repository)

const pins = await import('../resource-pins.service.js')
const views = await import('../saved-views.service.js')
const { resolveSubject } = await import('../coordination.subject.js')

const tenant = { id: 'ten_a' }
const project = { id: 'prj_a' }
const alice = { userId: 'usr_alice', permissions: ['projects.view'] }
const editor = { userId: 'usr_editor', permissions: ['projects.edit'] }

beforeEach(() => {
  tenantsMod.resolveTenant.mockResolvedValue(tenant)
  projectsMod.resolveProject.mockResolvedValue(project)
  portalMod.listProjectLevelAttachmentLinks.mockResolvedValue([])
})

describe('validateExternalUrl', () => {
  it.each([
    ['https://example.com/a?b=1#c', true],
    ['http://example.com', true],
    ['javascript:alert(1)', false],
    ['data:text/html,<script>', false],
    ['file:///etc/passwd', false],
    ['ftp://example.com/x', false],
    ['//example.com', false],
    ['not a url', false],
    ['https://user:pass@example.com', false],
  ])('%s -> %s', (raw, ok) => {
    expect(pins.validateExternalUrl(raw).error === null).toBe(ok)
  })

  it('rejects unsafe URLs before anything is stored', async () => {
    const result = await pins.createResource(
      'org_a',
      'prj_a',
      { kind: 'external-link', url: 'javascript:alert(1)' },
      'usr_alice'
    )
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.createResourcePin).not.toHaveBeenCalled()
  })
})

describe('plan pins', () => {
  it('pins a Plan that belongs to the Project', async () => {
    repository.createResourcePin.mockImplementation(async (row) => ({
      ...row,
      createdAt: row.createdAt,
      updatedAt: row.createdAt,
    }))
    const result = await pins.createResource(
      'org_a',
      'prj_a',
      { kind: 'internal', targetType: 'plan', targetId: 'pln_a' },
      'usr_alice'
    )
    expect(result.error).toBeNull()
    expect(repository.createResourcePin).toHaveBeenCalledWith(
      expect.objectContaining({
        targetType: 'plan',
        targetId: 'pln_a',
        title: 'Rollout plan',
      })
    )
  })

  it.each(['pln_other', 'pln_missing'])(
    'rejects %s: other Project or unknown',
    async (targetId) => {
      repository.createResourcePin.mockClear()
      const result = await pins.createResource(
        'org_a',
        'prj_a',
        { kind: 'internal', targetType: 'plan', targetId },
        'usr_alice'
      )
      expect(result.error?.code).toBe('projects/plan-not-found')
      expect(repository.createResourcePin).not.toHaveBeenCalled()
    }
  )
})

describe('resolveSubject', () => {
  it('resolves a project within the tenant', async () => {
    const result = await resolveSubject('ten_a', 'project', 'prj_a')
    expect(result.subject).toEqual({
      type: 'project',
      id: 'prj_a',
      projectId: 'prj_a',
    })
    expect(projectsMod.resolveProject).toHaveBeenCalledWith('ten_a', 'prj_a')
  })

  it('resolves an Initiative subject without a Project id', async () => {
    const result = await resolveSubject('ten_a', 'initiative', 'ini_1')
    expect(result.subject).toEqual({
      type: 'initiative',
      id: 'ini_1',
      projectId: null,
    })
    const missing = await resolveSubject('ten_a', 'initiative', 'ini_x')
    expect(missing.error?.code).toBe('projects/initiative-not-found')
  })
})

describe('saved view validation', () => {
  const base = { scopeType: 'tenant' as const, name: 'V' }

  beforeEach(() => {
    repository.createSavedView.mockImplementation(async (row) => ({
      ...row,
      updatedAt: row.createdAt,
    }))
  })

  it('validates issue views with the Issue filter schema', async () => {
    const bad = await views.createView(
      'org_a',
      { ...base, subjectType: 'issue', filters: { v: 1, status: ['open'] } },
      alice
    )
    expect(bad.error?.code).toBe('projects/invalid-request')
    expect(bad.error?.param).toBe('filters')
    const good = await views.createView(
      'org_a',
      {
        ...base,
        subjectType: 'issue',
        filters: { v: 1, root: { kind: 'group', op: 'and', children: [] } },
      },
      alice
    )
    expect(good.error).toBeNull()
  })

  it('validates project filters strictly', async () => {
    const bad = await views.createView(
      'org_a',
      { ...base, subjectType: 'project', filters: { v: 1, bogus: 1 } },
      alice
    )
    expect(bad.error?.code).toBe('projects/invalid-request')
  })

  it('accepts initiative views with the extended filters', async () => {
    const ok = await views.createView(
      'org_a',
      {
        ...base,
        subjectType: 'initiative',
        filters: {
          v: 1,
          status: ['active'],
          priority: ['high'],
          labelId: ['l'],
        },
      },
      alice
    )
    expect(ok.error).toBeNull()
    const bad = await views.createView(
      'org_a',
      { ...base, subjectType: 'initiative', filters: { v: 1, bogus: 1 } },
      alice
    )
    expect(bad.error?.code).toBe('projects/invalid-request')
  })

  it('scopes a view to an existing Initiative only', async () => {
    const scoped = (scopeId: string) =>
      views.createView(
        'org_a',
        {
          subjectType: 'project',
          scopeType: 'initiative',
          scopeId,
          name: 'V',
          filters: { v: 1 },
        },
        alice
      )
    expect((await scoped('ini_1')).error).toBeNull()
    expect((await scoped('ini_x')).error?.code).toBe(
      'projects/initiative-not-found'
    )
  })

  it('requires projects.edit to create a shared view', async () => {
    const result = await views.createView(
      'org_a',
      {
        ...base,
        subjectType: 'project',
        filters: { v: 1 },
        visibility: 'shared',
      },
      alice
    )
    expect(result.error?.code).toBe('projects/forbidden')
    expect(repository.createSavedView).not.toHaveBeenCalled()
  })

  it('treats another user’s personal view as missing', async () => {
    repository.retrieveSavedView.mockResolvedValue({
      id: 'view_1',
      tenantId: 'ten_a',
      visibility: 'personal',
      ownerUserId: 'usr_alice',
      subjectType: 'project',
    })
    const result = await views.updateView(
      'org_a',
      'view_1',
      { name: 'x' },
      editor
    )
    expect(result.error?.code).toBe('projects/saved-view-not-found')
    expect(repository.updateSavedView).not.toHaveBeenCalled()
  })

  it('lists only shared views and the viewer’s own personal views', async () => {
    repository.listSavedViews.mockResolvedValue([])
    await views.listViews('org_a', {}, alice)
    expect(repository.listSavedViews).toHaveBeenCalledWith(
      'ten_a',
      'usr_alice',
      {}
    )
  })
})
