import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
  pages: [] as unknown[],
}))

vi.mock('next/navigation', () => ({ notFound: mocks.notFound }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
}))
const common = vi.hoisted(() => ({
  organizationId: 'org_1',
  userId: 'usr_1',
  actorMembershipId: 'mem_1',
  searchParams: { q: 'x' },
  client: { marker: true },
}))
vi.mock('@/app-host/hosted-page-props', () => ({
  resolveHostedPageProps: vi.fn(async () => common),
}))
vi.mock('@/app-host/hosted-slots', () => ({
  hostedSlots: {
    get pages() {
      return mocks.pages
    },
  },
}))

import HostedModulePage, { generateMetadata } from './page'

const sp = Promise.resolve({ q: 'x' })
const params = (module: string, path?: string[]) =>
  Promise.resolve({ module, path })

describe('/x/[module] catch-all', () => {
  beforeEach(() => {
    mocks.requireAppAccess.mockReset()
    mocks.notFound.mockClear()
    mocks.pages = []
  })

  it('404s for every module when nothing is registered (Community)', async () => {
    await expect(
      HostedModulePage({ params: params('anything'), searchParams: sp })
    ).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mocks.notFound).toHaveBeenCalledOnce()
    expect(mocks.requireAppAccess).not.toHaveBeenCalled()
  })

  it('404s for an unregistered module and for a project-scoped page', async () => {
    mocks.pages = [
      {
        module: 'fixture',
        scope: 'project',
        title: 'Fixture',
        load: async () => ({ default: () => null }),
      },
    ]
    await expect(
      HostedModulePage({ params: params('fixture'), searchParams: sp })
    ).rejects.toThrow('NEXT_NOT_FOUND')
    await expect(
      HostedModulePage({
        params: params('other'),
        searchParams: sp,
      })
    ).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('checks access with the page requirement, then renders with the sub-path', async () => {
    const Component = vi.fn(() => null)
    mocks.pages = [
      {
        module: 'fixture',
        scope: 'organization',
        title: 'Fixture',
        requires: { module: 'fixture-module', permission: 'fixture.view' },
        load: async () => ({ default: Component }),
      },
    ]
    const element = (await HostedModulePage({
      params: params('fixture', ['a', 'b']),
      searchParams: sp,
    })) as { type: unknown; props: unknown }
    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'fixture-module',
      permission: 'fixture.view',
    })
    expect(element.type).toBe(Component)
    expect(element.props).toEqual({ path: ['a', 'b'], ...common })
  })

  it('does not load the page when access is denied', async () => {
    const load = vi.fn()
    mocks.pages = [
      { module: 'fixture', scope: 'organization', title: 'F', load },
    ]
    mocks.requireAppAccess.mockRejectedValue(new Error('NEXT_REDIRECT'))
    await expect(
      HostedModulePage({ params: params('fixture'), searchParams: sp })
    ).rejects.toThrow('NEXT_REDIRECT')
    expect(load).not.toHaveBeenCalled()
  })

  it('titles only registered pages', async () => {
    expect(await generateMetadata({ params: params('fixture') })).toEqual({})
    mocks.pages = [
      {
        module: 'fixture',
        scope: 'organization',
        title: 'Fixture title',
        load: async () => ({ default: () => null }),
      },
    ]
    expect(await generateMetadata({ params: params('fixture') })).toEqual({
      title: 'Fixture title',
    })
  })
})
