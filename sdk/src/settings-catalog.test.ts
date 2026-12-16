import { describe, expect, it } from 'vitest'
import { PROJECTS_MODULES } from './product/modules.js'
import { findPreferenceDefinition } from './preferences/catalog.js'
import { PROJECTS_MODULE_CATALOG, moduleSetupPreferenceKey, resolveProjectsModules } from './settings-catalog.js'

describe('Projects module catalog', () => {
  it('projects exact canonical identities with enabled defaults and real preferences only', () => {
    expect(PROJECTS_MODULE_CATALOG.map(({ key, label, description }) => ({ key, label, description }))).toEqual(Object.values(PROJECTS_MODULES))
    expect(PROJECTS_MODULE_CATALOG.filter((module) => !module.enabledByDefault).map((module) => module.key).sort()).toEqual([
      'agent-routing', 'client-portal', 'delivery-library', 'fleet', 'git-diffs', 'project-finance', 'usage-dashboards',
    ])
    for (const module of PROJECTS_MODULE_CATALOG) {
      expect(module.setup.steps.length).toBeGreaterThan(0)
      expect(module.setup.href.startsWith('/')).toBe(true)
      expect(module.preferences.length).toBe(module.setup.preferenceKeys.length + 1)
      const definition = findPreferenceDefinition(moduleSetupPreferenceKey(module.key))
      expect(definition).toMatchObject({ default: false, scopes: ['organization'], agentVisible: false })
      for (const [index, key] of module.setup.preferenceKeys.entries()) {
        expect(module.preferences[index]?.default).toEqual(findPreferenceDefinition(key)?.default)
      }
    }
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

describe('advanced modules', () => {
  const entitled = ['delivery', 'integrations', 'client-portal', 'project-finance', 'delivery-library']

  it('leaves them off when nothing is stored', () => {
    expect(resolveProjectsModules(entitled, []).sort()).toEqual(['delivery', 'integrations'])
  })

  it('turns a part on under the parent plan entitlement', () => {
    expect(resolveProjectsModules(entitled, [{ module: 'fleet', isEnabled: true }, { module: 'git-diffs', isEnabled: true }]).sort())
      .toEqual(['delivery', 'fleet', 'git-diffs', 'integrations'])
    expect(resolveProjectsModules([], [{ module: 'fleet', isEnabled: true }])).toEqual([])
  })

  it('keeps a part off while its parent is off', () => {
    expect(resolveProjectsModules(entitled, [{ module: 'delivery', isEnabled: false }, { module: 'fleet', isEnabled: true }]))
      .toEqual(['integrations'])
  })
})
