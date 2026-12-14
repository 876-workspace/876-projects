import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  scope: vi.fn(),
  projectMembers: vi.fn(),
  directory: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', () => ({
  requireInternalKeyOrSession:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
  getSessionPrincipal: () => null,
}))
vi.mock('../../software/project-access.js', () => ({
  resolveProjectActor: mocks.actor,
  resolveProjectScope: mocks.scope,
  canReadSharedScope: (actor: { memberType: string }) =>
    actor.memberType === 'member',
}))
vi.mock('../projects.service.js', () => ({ listMembers: mocks.projectMembers }))
vi.mock('../../../providers/index.js', () => ({
  setProvidersForTest: vi.fn(),
  providers: {
    identity: {
      createHostWorkspaceClient: () => ({ members: { list: mocks.directory } }),
    },
  },
}))

import { createMemberDirectoryRouter } from '../member-directory.routes.js'
import { getError } from '../../../http/errors.js'

const app = express()
app.use(
  '/v1/organizations/:organizationId/members',
  createMemberDirectoryRouter()
)
const url = '/v1/organizations/org_1/members'
const member = (id: string, position: string, status = 'active') => ({
  id: `mem_${id}`,
  user_id: `user_${id}`,
  first_name: 'Dana',
  last_name: 'Lee',
  position,
  role: 'member',
  status,
  email: `private-${id}@example.test`,
})
beforeEach(() => {
  vi.clearAllMocks()
  mocks.actor.mockResolvedValue({ kind: 'person', memberType: 'member' })
  mocks.scope.mockResolvedValue({ scope: { projectId: 'prj_1' }, error: null })
  mocks.projectMembers.mockResolvedValue({
    data: [{ userId: 'user_b', role: 'editor' }],
    error: null,
  })
  mocks.directory.mockResolvedValue({
    data: {
      data: [
        member('a', 'Design'),
        member('b', 'Engineering'),
        member('c', 'Former', 'inactive'),
      ],
      has_more: false,
    },
    error: null,
  })
})

describe('Projects member directory', () => {
  it('finds duplicate names without exposing email and can page them', async () => {
    const first = await request(app)
      .get(url)
      .query({ q: 'DANA', limit: 1 })
      .expect(200)
    expect(first.body.data).toEqual({
      members: [
        {
          userId: 'user_a',
          membershipId: 'mem_a',
          name: 'Dana Lee',
          position: 'Design',
          organizationRole: 'member',
          projectRole: null,
        },
      ],
      nextStartingAfter: 'mem_a',
      directoryIncomplete: false,
    })
    const next = await request(app)
      .get(url)
      .query({ q: 'dana', startingAfter: 'mem_a' })
      .expect(200)
    expect(next.body.data.members).toEqual([
      expect.objectContaining({ userId: 'user_b', position: 'Engineering' }),
    ])
    expect(next.body.data.nextStartingAfter).toBeNull()
  })

  it('uses canonical project scope and includes only explicit project members', async () => {
    const response = await request(app)
      .get(url)
      .query({ project: 'SITE', q: 'dana' })
      .expect(200)
    expect(mocks.scope).toHaveBeenCalledWith(
      'org_1',
      'SITE',
      { kind: 'person', memberType: 'member' },
      'read'
    )
    expect(mocks.projectMembers).toHaveBeenCalledWith('org_1', 'prj_1')
    expect(response.body.data.members).toEqual([
      expect.objectContaining({ userId: 'user_b', projectRole: 'editor' }),
    ])
  })

  it('denies a guest organization roster before calling the identity provider', async () => {
    mocks.actor.mockResolvedValue({ kind: 'person', memberType: 'guest' })
    await request(app).get(url).expect(403)
    expect(mocks.directory).not.toHaveBeenCalled()
  })

  it('does not fetch a roster for an inaccessible project', async () => {
    mocks.scope.mockResolvedValue({
      scope: null,
      error: getError('projects/project-not-found'),
    })
    await request(app).get(url).query({ project: 'PRIVATE' }).expect(404)
    expect(mocks.directory).not.toHaveBeenCalled()
  })
})
