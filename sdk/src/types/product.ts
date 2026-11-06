import type {
  AppPermissionCatalog,
  AppPermissionCatalogDefinition,
} from '../shared/core/access/types.js'
import type { NavGroupDefinition } from '../shared/core/access/navigation.js'
import type { AppModuleDefinition } from '../shared/core/types/modules.js'
import type { ModuleCatalog } from '../shared/core/settings/types/module.js'

export type ProductModuleDefinition = AppModuleDefinition
export type ProductNavigationGroup = NavGroupDefinition
export type PermissionCatalog = Omit<AppPermissionCatalog, 'app'>
export type PermissionCatalogDefinition = Pick<
  AppPermissionCatalogDefinition,
  'modules'
>
export interface PermissionModuleDraft {
  key: string
  label: string
  actions: readonly string[]
}
export interface ProjectsProductManifest {
  key: 'projects'
  name: string
  modules: readonly ProductModuleDefinition[]
  permissions: PermissionCatalog['permissions']
  permissionGroups: PermissionCatalog['modules']
  navigation: readonly ProductNavigationGroup[]
  settings: ModuleCatalog
}
