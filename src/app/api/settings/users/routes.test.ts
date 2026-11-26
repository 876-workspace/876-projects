import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getContext: vi.fn(),
  requireInviteAccess: vi.fn(),
  requireManageAccess: vi.fn(),
  getWorkspace: vi.fn(),
  addProjectCollaborator: vi.fn(),
  membersList: vi.fn(),
  membersUpdate: vi.fn(),
  membersDelete: vi.fn(),
  invitesList: vi.fn(),
  invitesCreate: vi.fn(),
  invitesRevoke: vi.fn(),
  invitesLink: vi.fn(),
}))

vi.mock('@/lib/auth/api-context', () => ({
  getProjectsApiContext: mocks.getContext,
}))
vi.mock('@/lib/auth/app-access', () => ({
  requireMembersInviteAccess: mocks.requireInviteAccess,
  requireMembersManageAccess: mocks.requireManageAccess,
}))
vi.mock('@/lib/clients/workspace', () => ({
  getWorkspace: mocks.getWorkspace,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    teams: {
      addProjectCollaborator: mocks.addProjectCollaborator,
    },
  },
}))

import { GET as listInvites, POST as createInvite } from './invites/route.js'
import { DELETE as cancelInvite } from './invites/[inviteId]/route.js'
import { POST as resendInvite } from './invites/[inviteId]/resend/route.js'
import { POST as copyInviteLink } from './invites/[inviteId]/link/route.js'
import {
  DELETE as removeMember,
  PATCH as changeMemberRole,
} from './[membershipId]/route.js'

const context = { orgId: 'org_1', userId: 'usr_admin' }

function req(url: string, method: string, body?: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers:
      body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const sampleInvite = {
  object: 'invite_token' as const,
  id: 'inv_1',
  organization_id: 'org_1',
  email: 'new@example.com',
  role: 'member',
  token: 'tok_abc',
  url: 'https://enterprise.876.test/invite/tok_abc',
  status: 'pending',
  expires_at: 1_700_600_000,
  source_app_id: 'app_projects',
  created_at: 1_700_000_000,
}

describe('Settings > Users API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getContext.mockResolvedValue(context)
    mocks.requireInviteAccess.mockResolvedValue({
      viewer: {
        membershipId: 'mem_admin',
        userId: 'usr_admin',
        permissions: ['members:invite', 'members:manage'],
        canReadMembers: true,
        canManageAppAccess: true,
        canInviteMembers: true,
        canManageMembers: true,
      },
      response: null,
    })
    mocks.requireManageAccess.mockResolvedValue({
      viewer: {
        membershipId: 'mem_admin',
        userId: 'usr_admin',
        permissions: ['members:invite', 'members:manage'],
        canReadMembers: true,
        canManageAppAccess: true,
        canInviteMembers: true,
        canManageMembers: true,
      },
      response: null,
    })
    mocks.getWorkspace.mockResolvedValue({
      members: {
        list: mocks.membersList,
        update: mocks.membersUpdate,
        delete: mocks.membersDelete,
      },
      invites: {
        list: mocks.invitesList,
        create: mocks.invitesCreate,
        revoke: mocks.invitesRevoke,
        link: mocks.invitesLink,
      },
    })
    mocks.membersList.mockResolvedValue({ data: { data: [] }, error: null })
    mocks.invitesList.mockResolvedValue({
      data: {
        object: 'list',
        data: [sampleInvite],
        has_more: false,
        url: '/organizations/org_1/invites',
      },
      error: null,
    })
    mocks.invitesCreate.mockResolvedValue({ data: sampleInvite, error: null })
    mocks.invitesRevoke.mockResolvedValue({
      data: { ...sampleInvite, status: 'revoked' },
      error: null,
    })
    mocks.invitesLink.mockResolvedValue({
      data: {
        object: 'invite_link',
        invite_id: 'inv_1',
        email: 'new@example.com',
        url: 'https://enterprise.876.test/invite/tok_fresh',
        expires_at: 1_700_600_000,
      },
      error: null,
    })
    mocks.membersUpdate.mockResolvedValue({
      data: { object: 'organization_member', id: 'mem_2', role: 'guest' },
      error: null,
    })
    mocks.membersDelete.mockResolvedValue({
      data: { object: 'organization_member', id: 'mem_2', deleted: true },
      error: null,
    })
    mocks.addProjectCollaborator.mockResolvedValue({
      data: { id: 'prjmem_1' },
      error: null,
    })
  })

  it('lists pending invites for authorized callers', async () => {
    const res = await listInvites()
    expect(res.status).toBe(200)
    expect(mocks.invitesList).toHaveBeenCalledWith('org_1')
  })

  it('creates an invite with role, Projects source slug, and tracks pending projects', async () => {
    const res = await createInvite(
      req('/api/settings/users/invites', 'POST', {
        email: 'Guest@Example.com',
        role: 'guest',
        projectIds: ['prj_1', 'prj_2'],
      })
    )
    expect(res.status).toBe(201)
    expect(mocks.invitesCreate).toHaveBeenCalledWith('org_1', {
      email: 'guest@example.com',
      role: 'guest',
      source_app_slug: '876-projects',
    })
    const body = (await res.json()) as {
      data: { url: string; pendingProjectIds: string[] }
    }
    expect(body.data.url).toBe('https://enterprise.876.test/invite/tok_abc')
    expect(body.data.pendingProjectIds).toEqual(['prj_1', 'prj_2'])
  })

  it('attaches selected projects immediately if the email already belongs to an active member', async () => {
    mocks.membersList.mockResolvedValue({
      data: {
        data: [
          {
            id: 'mem_existing',
            status: 'active',
            email: 'existing@example.com',
          },
        ],
      },
      error: null,
    })
    const res = await createInvite(
      req('/api/settings/users/invites', 'POST', {
        email: 'existing@example.com',
        role: 'member',
        projectIds: ['prj_1'],
      })
    )
    expect(res.status).toBe(201)
    expect(mocks.addProjectCollaborator).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      { membershipId: 'mem_existing', role: 'editor' },
      { actorMembershipId: 'mem_admin' }
    )
  })

  it('cancels a pending invite via Core revoke', async () => {
    const res = await cancelInvite(
      req('/api/settings/users/invites/inv_1', 'DELETE'),
      { params: Promise.resolve({ inviteId: 'inv_1' }) }
    )
    expect(res.status).toBe(200)
    expect(mocks.invitesRevoke).toHaveBeenCalledWith('org_1', 'inv_1')
  })

  it('resends a pending invite by revoking and re-issuing a fresh token', async () => {
    mocks.invitesCreate.mockResolvedValue({
      data: {
        ...sampleInvite,
        id: 'inv_2',
        token: 'tok_new',
        url: 'https://enterprise.876.test/invite/tok_new',
      },
      error: null,
    })
    const res = await resendInvite(
      req('/api/settings/users/invites/inv_1/resend', 'POST'),
      { params: Promise.resolve({ inviteId: 'inv_1' }) }
    )
    expect(res.status).toBe(201)
    expect(mocks.invitesRevoke).toHaveBeenCalledWith('org_1', 'inv_1')
    expect(mocks.invitesCreate).toHaveBeenCalledWith('org_1', {
      email: 'new@example.com',
      role: 'member',
      source_app_id: 'app_projects',
    })
  })

  it('rotates an invite link directly when supported and falls back to revoke+create when unavailable', async () => {
    const directRes = await copyInviteLink(
      req('/api/settings/users/invites/inv_1/link', 'POST'),
      { params: Promise.resolve({ inviteId: 'inv_1' }) }
    )
    expect(directRes.status).toBe(200)
    expect(mocks.invitesLink).toHaveBeenCalledWith('org_1', 'inv_1')

    mocks.invitesLink.mockResolvedValueOnce({
      data: null,
      error: { code: 'invite/link-unavailable', message: 'Unavailable' },
    })
    mocks.invitesCreate.mockResolvedValueOnce({
      data: {
        ...sampleInvite,
        id: 'inv_rotated',
        token: 'tok_rot',
        url: 'https://enterprise.876.test/invite/tok_rot',
      },
      error: null,
    })
    const fallbackRes = await copyInviteLink(
      req('/api/settings/users/invites/inv_1/link', 'POST'),
      { params: Promise.resolve({ inviteId: 'inv_1' }) }
    )
    expect(fallbackRes.status).toBe(200)
    const body = (await fallbackRes.json()) as {
      data: { url: string; invite_id: string }
    }
    expect(body.data.invite_id).toBe('inv_rotated')
    expect(body.data.url).toBe('https://enterprise.876.test/invite/tok_rot')
  })

  it('changes a member role and blocks self-role changes', async () => {
    const selfRes = await changeMemberRole(
      req('/api/settings/users/mem_admin', 'PATCH', { role: 'guest' }),
      { params: Promise.resolve({ membershipId: 'mem_admin' }) }
    )
    expect(selfRes.status).toBe(403)
    expect(mocks.membersUpdate).not.toHaveBeenCalled()

    const okRes = await changeMemberRole(
      req('/api/settings/users/mem_2', 'PATCH', { role: 'guest' }),
      { params: Promise.resolve({ membershipId: 'mem_2' }) }
    )
    expect(okRes.status).toBe(200)
    expect(mocks.membersUpdate).toHaveBeenCalledWith('org_1', 'mem_2', {
      role: 'guest',
    })
  })

  it('removes a member and blocks self-removal', async () => {
    const selfRes = await removeMember(
      req('/api/settings/users/mem_admin', 'DELETE'),
      { params: Promise.resolve({ membershipId: 'mem_admin' }) }
    )
    expect(selfRes.status).toBe(403)
    expect(mocks.membersDelete).not.toHaveBeenCalled()

    const okRes = await removeMember(
      req('/api/settings/users/mem_2', 'DELETE'),
      { params: Promise.resolve({ membershipId: 'mem_2' }) }
    )
    expect(okRes.status).toBe(200)
    expect(mocks.membersDelete).toHaveBeenCalledWith('org_1', 'mem_2')
  })
})
