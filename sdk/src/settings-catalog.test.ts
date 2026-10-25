import { describe, expect, it } from 'vitest'
import { PROJECTS_MODULE_REGISTRY } from './shared/core/modules.js'
import { PROJECTS_MODULE_CATALOG, resolveProjectsModules } from './settings-catalog.js'

describe('Projects module catalog', () => {
  it('projects exact canonical identities with enabled defaults and real preferences only', () => {
    expect(PROJECTS_MODULE_CATALOG.map(({ key, label, description }) => ({ key, label, description }))).toEqual(PROJECTS_MODULE_REGISTRY.modules)
    expect(PROJECTS_MODULE_CATALOG.every((module) => module.enabledByDefault && module.preferences.length === 0)).toBe(true)
    expect(PROJECTS_MODULE_CATALOG.filter((module) => !module.optional).map((module) => module.key)).toEqual(['projects', 'issues'])
  })
  it('never manufactures commercial entitlement from defaults or organization state', () => {
    expect(resolveProjectsModules([], [])).toEqual([])
    expect(resolveProjectsModules(['cycles'], [{ module: 'delivery', isEnabled: true }])).toEqual(['cycles'])
  })
  it('subtracts disabled modules independently and ignores unknown persisted identities', () => {
    expect(resolveProjectsModules(['cycles', 'delivery', 'unknown'], [{ module: 'cycles', isEnabled: false }, { module: 'software', isEnabled: false }])).toEqual(['delivery'])
  })
  it('preserves the legacy software veto without granting documentation entitlement', () => {
    expect(resolveProjectsModules(['documentation'], [{ module: 'software', isEnabled: false }])).toEqual([])
    expect(resolveProjectsModules([], [{ module: 'software', isEnabled: true }])).toEqual([])
  })
})
