import { describe, expect, it } from 'vitest'
import type { AccessContext } from '@876/projects/shared/core/access/index'
import {
  findHostedPage,
  hostedPageHref,
  hostedProjectPageHref,
  mergeNavigation,
  resolveHostedProjectTabs,
  resolveHostedRedirect,
  validateHostedSlots,
} from './extension-registry'
import type { HostedPage } from './extension-types'
import { hostedNavigation, hostedPages, hostedProjectTabs } from './extensions'

const load = async () => ({ default: () => null })
const page = (
  module: string,
  scope: HostedPage['scope'] = 'organization'
): HostedPage => ({ module, scope, title: module, load })

const context = (
  permissions: string[],
  modules: string[] = []
): AccessContext =>
  ({
    subject: { userId: 'u' },
    permissions,
    features: [],
    experiments: {},
    modules,
  }) as unknown as AccessContext

describe('Community defaults', () => {
  it('register nothing, so /x resolves no page', () => {
    expect(hostedPages).toEqual([])
    expect(hostedNavigation).toEqual([])
    expect(hostedProjectTabs).toEqual([])
    expect(
      findHostedPage(hostedPages, 'organization', 'anything')
    ).toBeUndefined()
    expect(findHostedPage(hostedPages, 'project', 'anything')).toBeUndefined()
  })
})

describe('findHostedPage', () => {
  const pages = [page('fixture'), page('fixture', 'project'), page('only-org')]
  it('resolves by scope and module', () => {
    expect(findHostedPage(pages, 'organization', 'fixture')?.scope).toBe(
      'organization'
    )
    expect(findHostedPage(pages, 'project', 'fixture')?.scope).toBe('project')
    expect(findHostedPage(pages, 'project', 'only-org')).toBeUndefined()
  })
  it('never resolves a malformed key, even one that would match by coercion', () => {
    for (const key of [
      '',
      '..',
      'Fixture',
      'fixture/',
      'fix ture',
      '%66ixture',
    ])
      expect(findHostedPage(pages, 'organization', key)).toBeUndefined()
  })
})

describe('validateHostedSlots', () => {
  const empty = { pages: [], navigation: [], projectTabs: [] }
  it('accepts a consistent set', () => {
    expect(() =>
      validateHostedSlots({
        pages: [page('fixture'), page('fixture', 'project')],
        navigation: [
          {
            key: 'work',
            entries: [
              {
                key: 'fixture',
                title: 'Fixture',
                href: hostedPageHref('fixture'),
                icon: 'issues',
              },
            ],
          },
        ],
        projectTabs: [{ module: 'fixture', label: 'Fixture' }],
      })
    ).not.toThrow()
  })
  it('rejects duplicate pages, bad keys and empty titles', () => {
    expect(() =>
      validateHostedSlots({ ...empty, pages: [page('dup'), page('dup')] })
    ).toThrow(/more than once/)
    expect(() =>
      validateHostedSlots({ ...empty, pages: [page('Bad')] })
    ).toThrow(/must match/)
    expect(() =>
      validateHostedSlots({
        ...empty,
        pages: [{ ...page('fixture'), title: ' ' }],
      })
    ).toThrow(/needs a title/)
  })
  it('rejects navigation outside /x or without a registered page', () => {
    const entry = (href: string) => ({
      key: 'e',
      title: 'E',
      href,
      icon: 'issues',
    })
    expect(() =>
      validateHostedSlots({
        ...empty,
        navigation: [{ key: 'g', entries: [entry('/issues')] }],
      })
    ).toThrow(/under \/x/)
    expect(() =>
      validateHostedSlots({
        ...empty,
        navigation: [{ key: 'g', entries: [entry('/x/missing')] }],
      })
    ).toThrow(/no registered organization page/)
  })
  it('rejects project tabs without a project page', () => {
    expect(() =>
      validateHostedSlots({
        pages: [page('fixture')],
        navigation: [],
        projectTabs: [{ module: 'fixture', label: 'Fixture' }],
      })
    ).toThrow(/no registered project page/)
  })
})

describe('mergeNavigation', () => {
  const base = [
    {
      key: 'work',
      entries: [{ key: 'home', title: 'Home', href: '/', icon: 'dashboard' }],
    },
  ]
  it('returns the base unchanged without extensions', () => {
    expect(mergeNavigation(base, [])).toEqual(base)
  })
  it('appends to a group with the same key and adds new groups', () => {
    const merged = mergeNavigation(base, [
      {
        key: 'work',
        entries: [{ key: 'x1', title: 'X1', href: '/x/a-module', icon: 'a' }],
      },
      {
        key: 'extra',
        entries: [{ key: 'x2', title: 'X2', href: '/x/b-module', icon: 'a' }],
      },
    ])
    expect(merged.map((g) => g.key)).toEqual(['work', 'extra'])
    expect(merged[0]!.entries.map((e) => e.key)).toEqual(['home', 'x1'])
    expect(base[0]!.entries).toHaveLength(1)
  })
  it('refuses an entry key that collides with a built-in entry', () => {
    expect(() =>
      mergeNavigation(base, [
        {
          key: 'work',
          entries: [
            { key: 'home', title: 'H', href: '/x/a-module', icon: 'a' },
          ],
        },
      ])
    ).toThrow(/collides/)
  })
})

describe('resolveHostedProjectTabs', () => {
  const tabs = [
    { module: 'open-tab', label: 'Open' },
    {
      module: 'gated-tab',
      label: 'Gated',
      segment: 'list',
      requires: { permission: 'time.view' },
      overflow: false,
    },
  ]
  it('hides tabs the person cannot see and builds encoded hrefs', () => {
    expect(resolveHostedProjectTabs('p 1', tabs, context([]))).toEqual([
      { label: 'Open', href: '/projects/p%201/x/open-tab', overflow: true },
    ])
    expect(
      resolveHostedProjectTabs('p1', tabs, context(['time.view'])).map(
        (tab) => tab.href
      )
    ).toEqual(['/projects/p1/x/open-tab', '/projects/p1/x/gated-tab/list'])
  })
  it('builds project page hrefs', () => {
    expect(hostedProjectPageHref('p1', 'mod-x', 'a')).toBe(
      '/projects/p1/x/mod-x/a'
    )
  })
})

describe('hosted redirects', () => {
  const page = (
    over: Partial<import('./extension-types').HostedPage>
  ): import('./extension-types').HostedPage => ({
    module: 'time-tracking',
    scope: 'organization',
    title: 'Time',
    load: async () => ({ default: () => null }),
    ...over,
  })

  it('resolves only declared, allow-listed sources', () => {
    const pages = [
      page({
        redirects: [
          { from: '/time' },
          { from: '/time/approvals', segment: 'approvals' },
        ],
      }),
      page({
        scope: 'project',
        redirects: [{ from: '/projects/:id/time' }],
      }),
    ]
    expect(resolveHostedRedirect(pages, '/time')).toBe('/x/time-tracking')
    expect(resolveHostedRedirect(pages, '/time/approvals')).toBe(
      '/x/time-tracking/approvals'
    )
    expect(resolveHostedRedirect(pages, '/projects/:id/time', 'prj 1')).toBe(
      '/projects/prj%201/x/time-tracking'
    )
    expect(resolveHostedRedirect(pages, '/projects/:id/time')).toBeUndefined()
    expect(
      resolveHostedRedirect(pages, '/reports/budget-variance')
    ).toBeUndefined()
  })

  it('does nothing when no hosted page is registered (Community)', () => {
    expect(resolveHostedRedirect([], '/time')).toBeUndefined()
    expect(resolveHostedRedirect([page({})], '/time')).toBeUndefined()
  })

  it('rejects sources outside the allow-list or for another module', () => {
    const slots = (p: import('./extension-types').HostedPage) => ({
      pages: [p],
      navigation: [],
      projectTabs: [],
    })
    expect(() =>
      validateHostedSlots(slots(page({ redirects: [{ from: '/settings' }] })))
    ).toThrow(/allow-list/)
    expect(() =>
      validateHostedSlots(
        slots(page({ module: 'other', redirects: [{ from: '/time' }] }))
      )
    ).toThrow(/allow-list/)
    expect(() =>
      validateHostedSlots(
        slots(page({ redirects: [{ from: '/time', segment: '../evil' }] }))
      )
    ).toThrow(/invalid segment/)
    expect(() =>
      validateHostedSlots(slots(page({ redirects: [{ from: '/time' }] })))
    ).not.toThrow()
  })
})
