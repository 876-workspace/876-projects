import { describe, expect, it } from 'vitest'
import { resolveProjectsModules } from './settings-catalog.js'

describe('Projects module catalog', () => {
  it('never manufactures commercial entitlement from defaults or organization state', () => {
    expect(resolveProjectsModules([], [])).toEqual([])
    expect(
      resolveProjectsModules(
        ['cycles'],
        [{ module: 'delivery', isEnabled: true }]
      )
    ).toEqual(['cycles'])
  })
  it('subtracts disabled modules independently and ignores unknown persisted identities', () => {
    expect(
      resolveProjectsModules(
        ['cycles', 'delivery', 'unknown'],
        [
          { module: 'cycles', isEnabled: false },
          { module: 'software', isEnabled: false },
        ]
      )
    ).toEqual(['delivery'])
  })
  it('preserves the legacy software veto without granting documentation entitlement', () => {
    expect(
      resolveProjectsModules(
        ['documentation'],
        [{ module: 'software', isEnabled: false }]
      )
    ).toEqual([])
    expect(
      resolveProjectsModules([], [{ module: 'software', isEnabled: true }])
    ).toEqual([])
  })
})

describe('advanced modules', () => {
  const entitled = [
    'delivery',
    'integrations',
    'client-portal',
    'project-finance',
    'delivery-library',
  ]

  it('leaves them off when nothing is stored', () => {
    expect(resolveProjectsModules(entitled, []).sort()).toEqual([
      'delivery',
      'integrations',
    ])
  })

  it('turns a part on under the parent plan entitlement', () => {
    expect(
      resolveProjectsModules(entitled, [
        { module: 'fleet', isEnabled: true },
        { module: 'git-diffs', isEnabled: true },
      ]).sort()
    ).toEqual(['delivery', 'fleet', 'git-diffs', 'integrations'])
    expect(
      resolveProjectsModules([], [{ module: 'fleet', isEnabled: true }])
    ).toEqual([])
  })

  it('keeps a part off while its parent is off', () => {
    expect(
      resolveProjectsModules(entitled, [
        { module: 'delivery', isEnabled: false },
        { module: 'fleet', isEnabled: true },
      ])
    ).toEqual(['integrations'])
  })
})
