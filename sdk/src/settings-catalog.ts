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

/** Advanced modules a new organization starts without. */
const DEFAULT_OFF_MODULES: ReadonlySet<string> = new Set([
  'fleet',
  'usage-dashboards',
  'git-diffs',
  'agent-routing',
  'delivery-library',
  'client-portal',
  'project-finance',
])

/**
 * Modules that are a switchable part of another one. They are sold with it, so
 * the plan entitlement is the parent's, and they need the parent to be on.
 */
const MODULE_PARENTS: Readonly<Record<string, string>> = {
  fleet: 'delivery',
  'usage-dashboards': 'delivery',
  'agent-routing': 'delivery',
  'git-diffs': 'integrations',
}

/** The plan entitlement that covers a module. */
export const projectsModuleEntitlementKey = (module: string): string =>
  MODULE_PARENTS[module] ?? module

export const PROJECTS_MODULE_CATALOG = defineModuleCatalog(
  Object.values(PROJECTS_MODULES).map((module) => ({
    ...module,
    optional: module.key !== 'projects' && module.key !== 'issues',
    enabledByDefault: !DEFAULT_OFF_MODULES.has(module.key),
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
  const enabled: string[] = PROJECTS_MODULE_CATALOG.filter(
    (module) =>
      entitledModules.includes(projectsModuleEntitlementKey(module.key)) &&
      (module.key !== 'documentation' || states.get('software') !== false) &&
      (states.get(module.key) ?? module.enabledByDefault)
  ).map((module) => module.key)
  return enabled.filter((key) => {
    const parent = MODULE_PARENTS[key]
    return !parent || enabled.includes(parent)
  })
}
