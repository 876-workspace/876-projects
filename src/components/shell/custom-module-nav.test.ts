import { resolveNavigation } from '@876/projects/shared/core/access/index'
import { describe, expect, it } from 'vitest'

import { resolveCustomModuleNavEntries } from '@/lib/custom-modules/module-access'

import { PROJECTS_NAVIGATION as navConfig } from '@876/projects/product'

describe('custom module navigation binding', () => {

  it('shows module entries to a projects viewer', () => {
    const resolved = resolveNavigation(
      [
        ...navConfig,
        resolveCustomModuleNavEntries([
          { key: 'risks', pluralName: 'Risks', icon: 'forms' },
        ]),
      ],
      {
        subject: { userId: 'user_1' },
        modules: ['projects'],
        permissions: ['dashboard.view', 'projects.view'],
        features: [],
        experiments: {},
      }
    )
    expect(
      resolved.flatMap((group) => group.entries.map((entry) => entry.href))
    ).toContain('/m/risks')
  })

  it('hides module entries without projects.view', () => {
    const resolved = resolveNavigation(
      [
        ...navConfig,
        resolveCustomModuleNavEntries([
          { key: 'risks', pluralName: 'Risks', icon: 'forms' },
        ]),
      ],
      {
        subject: { userId: 'user_1' },
        modules: ['projects'],
        permissions: ['dashboard.view'],
        features: [],
        experiments: {},
      }
    )
    expect(
      resolved.flatMap((group) => group.entries.map((entry) => entry.href))
    ).not.toContain('/m/risks')
  })
})
