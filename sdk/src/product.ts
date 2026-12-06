import {
  DELIVERY_MODULE_DEFINITION,
  DELIVERY_MODULE_KEY,
  PROJECTS_MODULES,
} from './product/modules.js'
import {
  PROJECTS_PERMISSION_CATALOG,
  PROJECTS_PERMISSIONS,
} from './product/permissions.js'
import { PROJECTS_NAVIGATION } from './product/navigation.js'
import { PROJECTS_MODULE_CATALOG } from './settings-catalog.js'
import type { ProjectsProductManifest } from './types/product.js'

export {
  DELIVERY_MODULE_DEFINITION,
  DELIVERY_MODULE_KEY,
  PROJECTS_MODULES,
  PROJECTS_PERMISSIONS,
  PROJECTS_PERMISSION_CATALOG,
  PROJECTS_NAVIGATION,
}
export type {
  ProjectsProductManifest,
  ProductModuleDefinition,
  ProductNavigationGroup,
} from './types/product.js'

/** Product capability identity; hosted plans and application identity are external. */
export const PROJECTS_PRODUCT_MANIFEST = {
  key: 'projects',
  name: 'Projects',
  modules: Object.values(PROJECTS_MODULES),
  permissions: PROJECTS_PERMISSIONS,
  permissionGroups: PROJECTS_PERMISSION_CATALOG.modules,
  navigation: PROJECTS_NAVIGATION,
  settings: PROJECTS_MODULE_CATALOG,
} satisfies ProjectsProductManifest
