/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { splitMoreGroups, type MoreGroup } from './more-navigation'

afterEach(cleanup)

const entry = (key: string, title: string, current = false) => ({
  key,
  title,
  href: `/${key}`,
  icon: null,
  current,
})

const GROUPS: MoreGroup[] = [
  {
    key: 'operations',
    label: 'Operations',
    entries: [
      entry('communications', 'Communications'),
      entry('audit-log', 'Audit log'),
    ],
  },
  {
    key: 'platform',
    label: 'Platform',
    entries: [
      entry('apps', 'Apps', true),
      entry('settings', 'Settings'),
      entry('help', 'Help'),
    ],
  },
]

describe('splitMoreGroups', () => {
  it('moves Settings and Help to a card of their own and keeps the group order', () => {
    const { primary, secondary } = splitMoreGroups(GROUPS)
    expect(
      primary.map((group) => group.entries.map((item) => item.key))
    ).toEqual([['communications', 'audit-log'], ['apps']])
    expect(secondary.map((item) => item.key)).toEqual(['settings', 'help'])
  })
})
