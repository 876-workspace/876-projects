import type { AppPermission } from './shared/core/access/types.js'
import type {
  PermissionCatalog,
  PermissionCatalogDefinition,
  PermissionModuleDraft,
} from './types/product.js'

export function definePermissionModules(
  drafts: readonly PermissionModuleDraft[]
) {
  return drafts.map((draft, moduleIndex) => ({
    key: draft.key,
    label: draft.label,
    position: moduleIndex,
    permissions: draft.actions.map((action, actionIndex) => ({
      action,
      label: `${titleCase(action)} ${draft.label}`,
      isDangerous:
        action === 'delete' ||
        action === 'danger-zone' ||
        action === 'claim-ownership',
      position: actionIndex,
    })),
  }))
}

function titleCase(value: string): string {
  return value
    .split(/[-_]/)
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ')
}

// Bounded on purpose: a permission key is a stable, persisted identifier, so an
// unbounded one is both a storage hazard and an unusable UI label.
const KEY_PART = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

function assertKeyPart(value: string, field: string): void {
  if (value.length > 64 || !KEY_PART.test(value))
    throw new TypeError(
      `${field} must be at most 64 characters in lowercase kebab-case.`
    )
}

function assertLabel(value: string, field: string): void {
  const length = value.trim().length
  if (length < 1 || length > 120 || value.includes('\u0000'))
    throw new TypeError(`${field} must be a safe non-empty label.`)
}

function permissionRows(
  definition: PermissionCatalogDefinition
): AppPermission[] {
  const rows: AppPermission[] = []
  const seen = new Set<string>()

  for (const capability of definition.modules) {
    assertKeyPart(capability.key, 'Module key')
    assertLabel(capability.label, 'Module label')

    for (const permission of capability.permissions) {
      assertKeyPart(permission.action, 'Permission action')
      assertLabel(permission.label, 'Permission label')
      const key = `${capability.key}.${permission.action}`
      if (seen.has(key))
        throw new TypeError(`Duplicate app permission: ${key}.`)
      seen.add(key)
      rows.push({
        key,
        moduleKey: capability.key,
        action: permission.action,
        label: permission.label.trim(),
        description: permission.description?.trim() || null,
        isDangerous: permission.isDangerous ?? false,
        position: permission.position ?? 0,
      })
    }
  }

  return rows
}

/** Defines and validates a product app's stable permission catalog. */
export function definePermissionCatalog(
  definition: PermissionCatalogDefinition
): PermissionCatalog {
  const moduleKeys = new Set<string>()
  for (const capability of definition.modules) {
    if (moduleKeys.has(capability.key))
      throw new TypeError(`Duplicate app permission module: ${capability.key}.`)
    moduleKeys.add(capability.key)
  }

  const permissions = permissionRows(definition)
  const byModule = new Map<string, AppPermission[]>()
  for (const permission of permissions) {
    const rows = byModule.get(permission.moduleKey) ?? []
    rows.push(permission)
    byModule.set(permission.moduleKey, rows)
  }

  return {
    modules: definition.modules
      .map((capability) => ({
        key: capability.key,
        label: capability.label.trim(),
        position: capability.position ?? 0,
        permissions: [...(byModule.get(capability.key) ?? [])].sort(
          (left, right) =>
            (left.position ?? 0) - (right.position ?? 0) ||
            left.key.localeCompare(right.key)
        ),
      }))
      .sort(
        (left, right) =>
          left.position - right.position || left.key.localeCompare(right.key)
      ),
    permissions: [...permissions].sort((left, right) =>
      left.key.localeCompare(right.key)
    ),
  }
}
