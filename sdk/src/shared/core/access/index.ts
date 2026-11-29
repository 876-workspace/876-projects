import { definePermissionCatalog } from '../../../permission-catalog.js'
import type {
  AppPermission,
  AppPermissionCatalog,
  AppPermissionCatalogDefinition,
  EffectivePermissionInput,
  GroupedAppPermissions,
} from './types.js'

export type {
  AppMembershipProfile,
  AppPermission,
  AppPermissionCatalog,
  AppPermissionCatalogDefinition,
  AppPermissionCatalogModule,
  AppPermissionDefinition,
  AppPermissionModuleDefinition,
  AppRole,
  EffectivePermissionInput,
  GroupedAppPermissions,
} from './types.js'
export { can, hasFeature, hasModule, variantOf } from './context.js'
export type { AccessContext } from './context.js'
export {
  defineNavigation,
  navRequirementPasses,
  resolveNavigation,
} from './navigation.js'
export type {
  NavEntry,
  NavGroupDefinition,
  NavRequirement,
} from './navigation.js'
export {
  resolveAppAssignmentRole,
  type AppAssignmentRoleCandidate,
  type AppAssignmentRoleResolution,
} from './app-assignment-role.js'

const APP_SLUG = /^876-[a-z][a-z0-9-]{0,63}$/

/** Bind a product permission catalog to a hosted application identity. */
export function defineAppPermissionCatalog(
  definition: AppPermissionCatalogDefinition
): AppPermissionCatalog {
  if (!APP_SLUG.test(definition.app))
    throw new TypeError('App must be a stable 876 app slug.')

  return { app: definition.app, ...definePermissionCatalog(definition) }
}

function stringSet(value: unknown): Set<string> {
  if (!Array.isArray(value)) return new Set()
  return new Set(
    value.filter((item): item is string => typeof item === 'string')
  )
}

function catalogPermissions(
  catalog: AppPermissionCatalog | readonly AppPermission[]
): readonly AppPermission[] {
  if (Array.isArray(catalog)) return catalog
  if (
    typeof catalog === 'object' &&
    catalog !== null &&
    'permissions' in catalog &&
    Array.isArray(catalog.permissions)
  )
    return catalog.permissions
  return []
}

/** Combines role permissions and overrides and intersects with the live catalog. */
export function resolveEffectivePermissions(
  input: EffectivePermissionInput
): string[] {
  try {
    const catalog = new Set(
      catalogPermissions(input.catalog)
        .map((permission) => permission?.key)
        .filter((key): key is string => typeof key === 'string')
    )
    const rolePermissions = stringSet(input.role?.permissions)
    const grants = stringSet(input.grants)
    const denies = stringSet(input.denies)

    for (const grant of grants) rolePermissions.add(grant)
    for (const deny of denies) rolePermissions.delete(deny)

    return [...rolePermissions]
      .filter((permission) => catalog.has(permission))
      .sort()
  } catch {
    return []
  }
}

/** Returns whether the effective permission set contains a key. */
export function hasPermission(
  effective: readonly string[] | null | undefined,
  permission: string
): boolean {
  return Array.isArray(effective) && effective.includes(permission)
}

/** Groups a catalog for permission-editor and permission-summary UIs. */
export function groupByModule(
  catalog: AppPermissionCatalog,
  effective: readonly string[] | null | undefined
): GroupedAppPermissions[] {
  const granted = stringSet(effective)
  return catalog.modules.map((module) => ({
    key: module.key,
    label: module.label,
    position: module.position,
    permissions: module.permissions.map((permission) => ({
      ...permission,
      granted: granted.has(permission.key),
    })),
  }))
}

export {
  FINANCE_PERMISSION_MODULES,
  FINANCE_PERMISSION_VALUES,
  financePermissionSurface,
  mergeFinancePermissions,
  partitionFinancePermissions,
  withImpliedFinancePermissions,
  withoutFinancePermission,
} from './finance-catalog.js'
export type {
  FinanceApp,
  FinancePermissionKey,
  FinancePermissionModule,
  FinancePermissionSurface,
} from './finance-catalog.js'
