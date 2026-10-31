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
  // Context, Runs and Verification belong to slice P4 and are left out until
  // those pages exist rather than linking to empty routes.
  return [
    { label: 'Overview', href: base, exact: true },
    { label: 'Work', href: `${base}/issues` },
    { label: 'Plan', href: `${base}/plans` },
    { label: 'Docs', href: `${base}/docs` },
    { label: 'Updates', href: `${base}/updates`, overflow: true },
    { label: 'Releases', href: `${base}/releases`, overflow: true },
    { label: 'Posts', href: `${base}/posts`, overflow: true },
    { label: 'Activity', href: `${base}/activity`, overflow: true },
    { label: 'Gantt', href: `${base}/gantt`, overflow: true },
    { label: 'Time', href: `${base}/time`, overflow: true },
    { label: 'Clients', href: `${base}/clients`, overflow: true },
    { label: 'Finance', href: `${base}/finance`, overflow: true },
    ...modules.map((module) => ({
      label: module.pluralName,
      href: `${base}/m/${encodeURIComponent(module.key)}`,
      overflow: true,
    })),
    { label: 'Settings', href: `${base}/settings`, overflow: true },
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
