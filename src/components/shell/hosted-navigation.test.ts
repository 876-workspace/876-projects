import { describe, expect, it } from 'vitest'
import {
  PROJECTS_NAVIGATION,
  PROJECTS_PERMISSION_CATALOG,
} from '@876/projects/product'
import {
  resolveNavigation,
  type AccessContext,
  type NavGroupDefinition,
} from '@876/projects/shared/core/access/index'
import type { HostedPage } from '@/app-host/extension-types'

import { mergeShellNavigation } from './hosted-navigation.js'

const load = async () => ({ default: () => null })

const allAccess: AccessContext = {
  subject: { userId: 'usr_1' },
  permissions: PROJECTS_PERMISSION_CATALOG.permissions.map(({ key }) => key),
  features: [],
  experiments: {},
  modules: [
    'projects',
    'issues',
    'goals',
    'cycles',
    'calendar',
    'time-tracking',
    'reports',
    'delivery',
    'automation',
    'integrations',
    'documentation',
    'project-finance',
    'client-portal',
    'custom-data',
    'customers',
    'delivery-library',
  ],
}

const cloudTimePage: HostedPage = {
  module: 'time-tracking',
  scope: 'organization',
  title: 'Time Tracking',
  requires: { module: 'time-tracking', permission: 'projects.view' },
  load,
  redirects: [
    { from: '/time' },
    { from: '/time/approvals', segment: 'approvals' },
  ],
}

const cloudNavigation: NavGroupDefinition[] = [
  {
    key: 'work',
    entries: [
      {
        key: 'cloud-time-tracking',
        title: 'Time Tracking',
        href: '/x/time-tracking',
        icon: 'time',
        requires: { module: 'time-tracking', permission: 'projects.view' },
      },
    ],
  },
]

describe('mergeShellNavigation', () => {
  it('lists the built-in work entries when no hosted navigation is registered', () => {
    const merged = mergeShellNavigation(PROJECTS_NAVIGATION, [], [])
    const workEntries = merged.find((group) => group.key === 'workspace')!.entries

    expect(workEntries.map((entry) => entry.href)).toEqual([
      '/projects',
      '/initiatives',
      '/goals',
      '/docs',
      '/x/customers',
      '/dashboards',
      '/reports',
    ])
  })

  it('keeps Time and Delivery Library out of the sidebar when hosted navigation adds them', () => {
    const merged = mergeShellNavigation(PROJECTS_NAVIGATION, cloudNavigation, [
      cloudTimePage,
    ])
    const hrefs = resolveNavigation(merged, allAccess).flatMap((group) =>
      group.entries.map((entry) => entry.href)
    )

    expect(hrefs).not.toContain('/time')
    expect(hrefs).not.toContain('/x/time-tracking')
    expect(hrefs).not.toContain('/x/delivery-library')
  })

  it('always places Settings last, after hosted groups', () => {
    const merged = mergeShellNavigation(
      PROJECTS_NAVIGATION,
      [
        {
          key: 'cloud-extras',
          entries: [
            {
              key: 'extra',
              title: 'Extra',
              href: '/x/extra',
              icon: 'members',
            },
          ],
        },
      ],
      []
    )

    expect(merged.at(-1)?.key).toBe('settings')
  })
})
