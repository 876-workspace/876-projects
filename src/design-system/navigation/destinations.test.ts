import { PROJECTS_NAVIGATION } from '@876/projects/product'
import { describe, expect, it } from 'vitest'

import { SETTINGS_GROUPS } from '@/app/(app)/settings/_lib/settings-nav'

import { destinationFor, hasDestination } from './destinations'

describe('destinations', () => {
  it('has an icon and tone for every Projects navigation destination', () => {
    const missing = PROJECTS_NAVIGATION.flatMap((group) =>
      group.entries.map((entry) => entry.key)
    ).filter((key) => !hasDestination(key))
    expect(missing).toEqual([])
  })

  it('has an icon and tone for every Settings destination', () => {
    const missing = SETTINGS_GROUPS.flatMap((group) =>
      group.items.map((item) => item.icon)
    ).filter((key) => !hasDestination(key))
    expect(missing).toEqual([])
  })

  it('gives an unlisted destination slate and keeps its own icon', () => {
    expect(destinationFor('custom-module-risks', 'forms')).toEqual({
      icon: 'forms',
      tone: 'slate',
    })
  })
})
