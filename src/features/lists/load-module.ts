import 'server-only'

import { cache } from 'react'
import type { ModuleViewsSource } from '@876/projects/views'

import type { CustomModuleStatus } from '@/features/custom-modules/types'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'

export type ListedModule = Omit<ModuleViewsSource, 'statuses'> & {
  singularName: string
  statuses: readonly Pick<CustomModuleStatus, 'key' | 'label' | 'category'>[]
}

type LoadedModule =
  | { status: 'ok'; module: ListedModule }
  | { status: 'not-found' }
  | { status: 'error'; error: { code: string; message: string } }

/** What a custom module's list is made of, read once for a request. */
export const loadListedModule = cache(
  async (moduleKey: string): Promise<LoadedModule> => {
    const access = await requireAppAccess({
      module: 'custom-data',
      permission: 'projects.view',
    })
    const { orgId } = await requireProjectsContext()
    const loaded = await loadModuleBundle(
      orgId,
      callerRoleKeys(access.permissions),
      moduleKey
    )
    if (loaded.status !== 'ok') return loaded
    const { module, fields, statuses, loadError } = loaded.bundle
    // Without its fields the list would offer views it doesn't have.
    if (loadError) return { status: 'error', error: loadError }
    return {
      status: 'ok',
      module: {
        key: module.key,
        pluralName: module.pluralName,
        singularName: module.singularName,
        fields: fields.map(({ key, label, fieldType, options }) => ({
          key,
          label,
          fieldType,
          options,
        })),
        statuses: statuses.map(({ key, label, category }) => ({
          key,
          label,
          category,
        })),
      },
    }
  }
)

export const moduleHref = (moduleKey: string, projectId?: string) =>
  `${projectId ? `/projects/${encodeURIComponent(projectId)}` : ''}/m/${encodeURIComponent(moduleKey)}`
