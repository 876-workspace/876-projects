import { PROJECTS_MODULES } from './product/modules.js'
import {
  PROJECTS_MODULE_SETUP,
  moduleSetupPreferenceKey,
} from './module-setup.js'
import { findPreferenceDefinition } from './preferences/catalog.js'
import type { PreferenceDefinition as ModulePreference } from './shared/core/settings/types/preference.js'
import { defineModuleCatalog } from './shared/core/settings/index.js'

export { moduleSetupPreferenceKey }

function displayPreference(sourceKey: string): ModulePreference {
  const source = findPreferenceDefinition(sourceKey)
  if (!source?.scopes.includes('organization'))
    throw new Error(`Invalid Projects module preference: ${sourceKey}`)
  const base = {
    key: sourceKey
      .replaceAll('.', '-')
      .replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()),
    label: source.label,
    readOnly: true,
  }
  if (typeof source.default === 'boolean')
    return { ...base, type: 'boolean', default: source.default }
  if (typeof source.default === 'string') {
    const options = 'options' in source.schema ? source.schema.options : null
    if (
      Array.isArray(options) &&
      options.every((value): value is string => typeof value === 'string')
    ) {
      return {
        ...base,
        type: 'enum',
        default: source.default,
        options: options.map((value) => ({
          value,
          label: value.replaceAll('-', ' '),
        })),
      }
    }
    return { ...base, type: 'string', default: source.default }
  }
  throw new Error(`Unsupported Projects module preference: ${sourceKey}`)
}

export const PROJECTS_MODULE_CATALOG = defineModuleCatalog(
  Object.values(PROJECTS_MODULES).map((module) => ({
    ...module,
    optional: module.key !== 'projects' && module.key !== 'issues',
    enabledByDefault: true,
    setup: PROJECTS_MODULE_SETUP[module.key],
    preferences: [
      ...PROJECTS_MODULE_SETUP[module.key].preferenceKeys.map(
        displayPreference
      ),
      displayPreference(moduleSetupPreferenceKey(module.key)),
    ],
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
