import {
  definePermissionCatalog,
  definePermissionModules,
} from '../permission-catalog.js'
import { PROJECTS_MODULES } from './modules.js'

const CRUD = ['view', 'create', 'edit', 'delete'] as const

export const PROJECTS_PERMISSION_CATALOG = definePermissionCatalog({
  modules: definePermissionModules([
    { key: 'dashboard', label: 'Dashboard', actions: ['view'] },
    { ...PROJECTS_MODULES.projects, actions: [...CRUD, 'archive'] },
    { ...PROJECTS_MODULES.issues, actions: CRUD },
    {
      ...PROJECTS_MODULES.delivery,
      actions: [
        'view',
        'transcripts',
        'download-archives',
        'manage',
        'execute',
        'verify',
      ],
    },
    { key: 'releases', label: 'Releases', actions: ['manage', 'publish'] },
    { key: 'deployments', label: 'Deployments', actions: ['record', 'promote'] },
    { key: 'comments', label: 'Comments', actions: CRUD },
    { key: 'labels', label: 'Labels', actions: CRUD },
    { key: 'members', label: 'Members', actions: CRUD },
    {
      ...PROJECTS_MODULES.teams,
      actions: [
        'view',
        'create',
        'edit',
        'claim-ownership',
        'manage-hierarchy',
      ],
    },
    { ...PROJECTS_MODULES.reports, actions: ['view'] },
    { key: 'docs', label: 'Docs', actions: ['maintain'] },
    { key: 'settings', label: 'Settings', actions: ['view', 'edit'] },
  ]),
})

export const PROJECTS_PERMISSIONS = PROJECTS_PERMISSION_CATALOG.permissions
