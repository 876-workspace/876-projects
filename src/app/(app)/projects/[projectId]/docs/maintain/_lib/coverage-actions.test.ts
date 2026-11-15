import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  membership: vi.fn(),
  gaps: vi.fn(),
  retrieve: vi.fn(),
  create: vi.fn(),
  link: vi.fn(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.membership,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: { gaps: mocks.gaps },
    software: { retrieve: mocks.retrieve, link: mocks.link },
    issues: { create: mocks.create },
  },
}))

import { createDocumentationIssue, loadCoverageGaps } from './coverage-actions'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.context.mockResolvedValue({ orgId: 'org', userId: 'user' })
  mocks.membership.mockResolvedValue('member')
  mocks.retrieve.mockResolvedValue({
    data: { entity: { id: 'area', name: 'Billing' } },
    error: null,
  })
  mocks.create.mockResolvedValue({
    data: { id: 'issue', identifier: 'DOC-7' },
    error: null,
  })
  mocks.link.mockResolvedValue({ data: { id: 'link' }, error: null })
})

describe('Coverage server adapters', () => {
  it('authorizes each gaps read and forwards the cursor to the SDK', async () => {
    mocks.gaps.mockResolvedValue({ data: { gaps: [] }, error: null })
    await loadCoverageGaps('project', 'area', 'cursor')
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'docs.maintain',
    })
    expect(mocks.gaps).toHaveBeenCalledExactlyOnceWith('org', 'project', {
      entity: 'area',
      limit: 50,
      startingAfter: 'cursor',
    })
  })

  it('creates one Issue with the canonical name, documentation work kind and a documents entity link', async () => {
    expect(
      await createDocumentationIssue({ projectId: 'project', entityId: 'area' })
    ).toEqual({ data: { id: 'issue', identifier: 'DOC-7' }, error: null })
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'issues',
      permission: 'issues.create',
    })
    expect(mocks.retrieve).toHaveBeenCalledExactlyOnceWith(
      'org',
      'project',
      'area'
    )
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(
      'org',
      {
        projectId: 'project',
        title: 'Document Billing',
        workKind: 'documentation',
        creatorUserId: 'user',
      },
      { actorMembershipId: 'member' }
    )
    expect(mocks.link).toHaveBeenCalledExactlyOnceWith(
      'org',
      'project',
      'area',
      { subjectType: 'issue', subjectId: 'issue', relation: 'documents' }
    )
  })

  it('does not create an Issue when the entity is not in the Project', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { message: 'Entity not found' },
    })
    expect(
      await createDocumentationIssue({ projectId: 'project', entityId: 'area' })
    ).toEqual({ data: null, error: { message: 'Entity not found' } })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.link).not.toHaveBeenCalled()
  })

  it('does not link when creation fails, and returns the created Issue when linking fails', async () => {
    mocks.create.mockResolvedValueOnce({
      data: null,
      error: { message: 'Create failed' },
    })
    await createDocumentationIssue({ projectId: 'project', entityId: 'area' })
    expect(mocks.link).not.toHaveBeenCalled()
    mocks.link.mockResolvedValueOnce({
      data: null,
      error: { message: 'Link failed' },
    })
    expect(
      await createDocumentationIssue({ projectId: 'project', entityId: 'area' })
    ).toEqual({
      data: { id: 'issue', identifier: 'DOC-7' },
      error: { message: 'Link failed' },
    })
  })

  it('does no service work if authorization fails', async () => {
    mocks.access.mockRejectedValueOnce(new Error('Forbidden'))
    await expect(
      createDocumentationIssue({ projectId: 'project', entityId: 'area' })
    ).rejects.toThrow('Forbidden')
    expect(mocks.retrieve).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
