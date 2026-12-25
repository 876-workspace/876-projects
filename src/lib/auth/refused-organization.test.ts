import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * Readers of organization data outside the signed-in frame, with the real page
 * guard, for an organization whose subscription is blocked.
 */

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  retrieve: vi.fn(),
  views: vi.fn(),
  membership: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
}))
vi.mock('./context.js', () => ({
  getProjectsContextResult: async () => ({
    status: 'ok',
    context: {
      userId: 'usr_1',
      orgId: 'org_1',
      role: 'admin',
      accessStatus: 'blocked',
    },
  }),
}))
vi.mock('./access-context.js', async () => ({
  ...(await vi.importActual<typeof import('./access-context.js')>(
    './access-context.js'
  )),
  resolveAccessContext: mocks.access,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projects: { retrieve: mocks.retrieve } },
}))
vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: mocks.views,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.membership,
}))

import { resolveActionClient as resolveCustomersClient } from '@/features/customers/data/action-client'
import { resolveActionClient as resolveDeliveryLibraryClient } from '@/features/delivery-library/data/action-client'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { resolveListView } from '@/lib/personalization/list-view'

beforeEach(() => {
  mocks.access.mockResolvedValue({
    status: 'ok',
    context: {
      subject: { userId: 'usr_1' },
      modules: ['customers', 'delivery-library'],
      permissions: ['projects.view', 'projects.edit'],
      features: [],
      experiments: {},
    },
  })
  mocks.retrieve.mockResolvedValue({ data: { name: 'Triage' }, error: null })
  mocks.views.mockResolvedValue({ data: { views: {} }, error: null })
})

describe('a refused organization', () => {
  it('gets the generic record title, without a redirect or a read', async () => {
    await expect(
      projectMetadata(Promise.resolve({ projectId: 'prj_1' }))
    ).resolves.toEqual({ title: 'Project' })
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('has no saved list view read', async () => {
    await expect(
      resolveListView('issues', undefined, [{ value: 'all' }], 'all')
    ).rejects.toThrow('NEXT_REDIRECT:/no-access')
    expect(mocks.views).not.toHaveBeenCalled()
  })

  it.each([
    ['Customers', resolveCustomersClient],
    ['Delivery Library', resolveDeliveryLibraryClient],
  ])('gets no %s action client', async (_, resolveClient) => {
    await expect(resolveClient('org_1', 'usr_1')).rejects.toThrow(
      'NEXT_REDIRECT:/no-access'
    )
    expect(mocks.membership).not.toHaveBeenCalled()
  })
})
