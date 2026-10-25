import { PROJECTS_MODULE_REGISTRY } from './shared/core/modules.js'
import { defineModuleCatalog } from './shared/core/settings/index.js'

export const PROJECTS_MODULE_CATALOG = defineModuleCatalog(
  PROJECTS_MODULE_REGISTRY.modules.map((module) => ({
    ...module,
    optional: module.key !== 'projects' && module.key !== 'issues',
    enabledByDefault: true,
    preferences: [],
  }))
)

export function resolveProjectsModules(
  entitledModules: readonly string[],
  overrides: readonly { module: string; isEnabled: boolean }[]
): string[] {
  const states = new Map(overrides.map((row) => [row.module, row.isEnabled]))
  return PROJECTS_MODULE_CATALOG.filter(
    (module) =>
      entitledModules.includes(module.key) &&
      (module.key !== 'documentation' || states.get('software') !== false) &&
      (states.get(module.key) ?? module.enabledByDefault)
  ).map((module) => module.key)
}
