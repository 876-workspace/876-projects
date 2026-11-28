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
      {
        key: 'cloud-customers',
        title: 'Customers',
        href: '/x/customers',
        icon: 'members',
        requires: { module: 'customers', permission: 'projects.view' },
      },
    ],
  },
]

describe('mergeShellNavigation', () => {
  it('keeps built-in /time when no hosted navigation is registered (Community)', () => {
    const merged = mergeShellNavigation(PROJECTS_NAVIGATION, [], [])
    const workEntries = merged.find((group) => group.key === 'work')!.entries

    expect(workEntries.map((entry) => entry.href)).toEqual([
      '/',
      '/my-work',
      '/time',
    ])
  })

  it('drops built-in /time when a hosted page redirects /time to a hosted nav entry (Cloud)', () => {
    const merged = mergeShellNavigation(PROJECTS_NAVIGATION, cloudNavigation, [
      cloudTimePage,
    ])
    const resolved = resolveNavigation(merged, allAccess)
    const workHrefs = resolved
      .find((group) => group.key === 'work')!
      .entries.map((entry) => entry.href)

    expect(workHrefs).toEqual([
      '/',
      '/my-work',
      '/x/time-tracking',
      '/x/customers',
    ])
    expect(workHrefs).not.toContain('/time')
    expect(
      resolved
        .flatMap((group) => group.entries)
        .filter((entry) => entry.icon === 'time')
    ).toHaveLength(1)
  })

  it('keeps built-in /time when a hosted page redirects /time without adding a hosted nav entry', () => {
    const merged = mergeShellNavigation(
      PROJECTS_NAVIGATION,
      [
        {
          key: 'work',
          entries: [
            {
              key: 'cloud-customers',
              title: 'Customers',
              href: '/x/customers',
              icon: 'members',
            },
          ],
        },
      ],
      [cloudTimePage]
    )
    const workHrefs = merged
      .find((group) => group.key === 'work')!
      .entries.map((entry) => entry.href)

    expect(workHrefs).toContain('/time')
    expect(workHrefs).toContain('/x/customers')
  })
})
