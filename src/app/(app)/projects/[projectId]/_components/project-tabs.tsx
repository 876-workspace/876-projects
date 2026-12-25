import {
  hostedProjectPageHref,
  resolveHostedProjectTabs,
  resolveHostedRedirect,
} from '@/app-host/extension-registry'
import type { HostedPage, HostedProjectTab } from '@/app-host/extension-types'
import { hostedSlots } from '@/app-host/hosted-slots'
import { projectClientHref } from '@/features/customers/data/hrefs'
import {
  canAccess,
  canAccessModule,
  resolveAccessContext,
} from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import {
  callerRoleKeys,
  projectScopeModules,
} from '@/lib/custom-modules/module-access'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import type { RouteTabItem } from '@/design-system/data/route-tabs'
import {
  RecordSectionTabs,
  type RecordSectionIcon,
} from '@/features/records/record-section-tabs'

export type ProjectModuleTab = { key: string; pluralName: string }

/**
 * Project section tabs with this project's custom-module record lists
 * merged into the same quiet strip.
 */
export function buildProjectTabs(
  projectId: string,
  modules: readonly ProjectModuleTab[],
  options: {
    delivery?: boolean
    customers?: boolean
    contactPortal?: boolean
    extensions?: readonly RouteTabItem[]
    hostedPages?: readonly HostedPage[]
    hostedProjectTabs?: readonly HostedProjectTab[]
  } = {}
): RouteTabItem[] {
  const base = `/projects/${encodeURIComponent(projectId)}`
  // Runs and Verification read the `delivery` module; hide them when it is off.
  const delivery = options.delivery ?? true
  const hostedPages = options.hostedPages ?? []
  const hostedTabHrefs = new Set<string>([
    ...(options.extensions ?? []).map((tab) => tab.href),
    ...(options.hostedProjectTabs ?? []).map((tab) =>
      hostedProjectPageHref(projectId, tab.module, tab.segment)
    ),
  ])
  const isSupersededByHosted = (legacyPattern: string): boolean => {
    if (!hostedPages.length || !hostedTabHrefs.size) return false
    const redirected = resolveHostedRedirect(
      hostedPages,
      legacyPattern,
      projectId
    )
    return redirected !== undefined && hostedTabHrefs.has(redirected)
  }
  return [
    { label: 'Overview', href: base, exact: true },
    { label: 'Work', href: `${base}/issues` },
    { label: 'Plan', href: `${base}/plans` },
    { label: 'Context', href: `${base}/context` },
    ...(delivery
      ? [
          { label: 'Runs', href: `${base}/runs` },
          { label: 'Decisions', href: `${base}/decisions` },
          { label: 'Verification', href: `${base}/verification` },
        ]
      : []),
    { label: 'Software', href: `${base}/software` },
    { label: 'Docs', href: `${base}/docs` },
    { label: 'Glossary', href: `${base}/glossary` },
    { label: 'Updates', href: `${base}/updates`, overflow: true },
    { label: 'Releases', href: `${base}/releases`, overflow: true },
    { label: 'Posts', href: `${base}/posts`, overflow: true },
    { label: 'Activity', href: `${base}/activity`, overflow: true },
    { label: 'Gantt', href: `${base}/gantt`, overflow: true },
    ...(!isSupersededByHosted('/projects/:id/time')
      ? [{ label: 'Time', href: `${base}/time`, overflow: true }]
      : []),
    { label: 'Clients', href: `${base}/clients`, overflow: true },
    ...(options.contactPortal && !hostedTabHrefs.has(`${base}/x/client-portal`)
      ? [
          {
            label: 'Client Portal',
            href: `${base}/x/client-portal`,
            overflow: true,
          },
        ]
      : []),
    ...(options.customers
      ? [
          {
            label: 'Client',
            href: projectClientHref(projectId),
            overflow: true,
          },
        ]
      : []),
    ...(!isSupersededByHosted('/projects/:id/finance')
      ? [{ label: 'Finance', href: `${base}/finance`, overflow: true }]
      : []),
    { label: 'Code', href: `${base}/code`, overflow: true },
    ...modules.map((module) => ({
      label: module.pluralName,
      href: `${base}/m/${encodeURIComponent(module.key)}`,
      overflow: true,
    })),
    ...(options.extensions ?? []),
    { label: 'Settings', href: `${base}/settings`, overflow: true },
  ]
}

/** The icon of each tab, by the part of its path under the project. */
const TAB_ICONS: Readonly<Record<string, RecordSectionIcon>> = {
  '': 'overview',
  issues: 'work',
  plans: 'plans',
  context: 'context',
  runs: 'runs',
  decisions: 'decisions',
  verification: 'verification',
  software: 'software',
  docs: 'docs',
  glossary: 'glossary',
  updates: 'activity',
  releases: 'files',
  posts: 'discussion',
  activity: 'activity',
  gantt: 'plans',
  time: 'time',
  clients: 'clients',
  x: 'customers',
  finance: 'finance',
  code: 'code',
  settings: 'settings',
}

function sectionTab(projectId: string, tab: RouteTabItem) {
  const base = `/projects/${encodeURIComponent(projectId)}`
  const section = tab.href.startsWith(base)
    ? (tab.href.slice(base.length + 1).split(/[/?]/)[0] ?? '')
    : 'x'
  return {
    label: String(tab.label),
    href: tab.href,
    exact: tab.exact,
    icon: TAB_ICONS[section] ?? ('module' as const),
  }
}

/**
 * Project tabs. The only lookup is the per-request cached access context, so
 * pages can render this without fetching anything else.
 */
export async function ProjectTabs({
  projectId,
  modules = [],
}: {
  projectId: string
  modules?: readonly ProjectModuleTab[]
}) {
  const { userId, orgId } = await requireProjectsContext()
  const access = await resolveAccessContext(userId, orgId)
  const delivery =
    access.status === 'ok' && canAccessModule(access.context, 'delivery')
  const extensions =
    access.status === 'ok'
      ? resolveHostedProjectTabs(
          projectId,
          hostedSlots.projectTabs,
          access.context
        )
      : []
  return (
    <RecordSectionTabs
      label="Project sections"
      tabs={buildProjectTabs(projectId, modules, {
        delivery,
        customers:
          access.status === 'ok' &&
          canAccessModule(access.context, 'customers') &&
          canAccess(access.context, 'projects.view'),
        contactPortal:
          access.status === 'ok' &&
          canAccessModule(access.context, 'client-portal') &&
          canAccessModule(access.context, 'customers') &&
          canAccess(access.context, 'projects.view'),
        extensions,
        hostedPages: hostedSlots.pages,
        hostedProjectTabs: hostedSlots.projectTabs,
      }).map((tab) => sectionTab(projectId, tab))}
    />
  )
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
