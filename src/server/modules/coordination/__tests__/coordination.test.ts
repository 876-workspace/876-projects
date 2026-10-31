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
    updateSavedView: vi.fn(),
    deleteSavedView: vi.fn(),
    listSavedViews: vi.fn(),
  },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../../projects/index.js', () => projectsMod)
vi.mock('../../portal/index.js', () => portalMod)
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

  it('returns a typed not-supported error for initiatives', async () => {
    const result = await resolveSubject('ten_a', 'initiative', 'ini_1')
    expect(result.error?.code).toBe('projects/subject-not-supported')
    expect(result.error?.httpStatus).toBe(422)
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

  it('does not support initiative views yet', async () => {
    const bySubject = await views.createView(
      'org_a',
      { ...base, subjectType: 'initiative', filters: { v: 1 } },
      alice
    )
    expect(bySubject.error?.code).toBe('projects/subject-not-supported')
    const byScope = await views.createView(
      'org_a',
      {
        subjectType: 'project',
        scopeType: 'initiative',
        scopeId: 'ini_1',
        name: 'V',
        filters: { v: 1 },
      },
      alice
    )
    expect(byScope.error?.code).toBe('projects/subject-not-supported')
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
