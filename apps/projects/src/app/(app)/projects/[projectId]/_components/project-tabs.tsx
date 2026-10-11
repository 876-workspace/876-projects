import {
  callerRoleKeys,
  projectScopeModules,
} from '@/lib/custom-modules/module-access'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import {
  ProjectsTabStrip,
  type ProjectsTab,
} from '@/design-system/layout/projects-tab-strip'

export type ProjectModuleTab = { key: string; pluralName: string }

/**
 * Project section tabs with this project's custom-module record lists
 * merged into the same quiet strip.
 */
export function buildProjectTabs(
  projectId: string,
  modules: readonly ProjectModuleTab[]
): ProjectsTab[] {
  const base = `/projects/${encodeURIComponent(projectId)}`
  return [
    { label: 'Overview', href: base, exact: true },
    { label: 'Activity', href: `${base}/activity` },
    { label: 'Plans', href: `${base}/plans` },
    { label: 'Software', href: `${base}/software` },
    { label: 'Discussions', href: `${base}/discussions` },
    { label: 'Wiki', href: `${base}/wiki` },
    { label: 'Clients', href: `${base}/clients` },
    { label: 'Gantt', href: `${base}/gantt` },
    { label: 'Time', href: `${base}/time` },
    { label: 'Finance', href: `${base}/finance` },
    ...modules.map((module) => ({
      label: module.pluralName,
      href: `${base}/m/${encodeURIComponent(module.key)}`,
    })),
  ]
}

/**
 * Static project tabs. Synchronous on purpose: every project subsystem page
 * renders these without fetching.
 */
export function ProjectTabs({
  projectId,
  modules = [],
}: {
  projectId: string
  modules?: readonly ProjectModuleTab[]
}) {
  return <ProjectsTabStrip tabs={buildProjectTabs(projectId, modules)} />
}

/**
 * Project tabs with this project's custom-module lists merged in. The
 * detail page uses this; subsystem pages use the static ProjectTabs.
 */
export async function ProjectTabsData({
  projectId,
  orgId,
  roleKeys,
}: {
  projectId: string
  orgId: string
  roleKeys: readonly string[]
}) {
  const keys = callerRoleKeys(roleKeys)
  const listed =
    await serviceWithRoleKeys(keys).customModules.listModules(orgId)
  const modules = projectScopeModules(listed.data?.data ?? [], projectId)

  return <ProjectTabs projectId={projectId} modules={modules} />
}
