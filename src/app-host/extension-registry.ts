import {
  navRequirementPasses,
  type AccessContext,
  type NavEntry,
  type NavGroupDefinition,
} from '@876/projects/shared/core/access/index'
import {
  assertExtensionModuleKey,
  isExtensionModuleKey,
} from '@876/projects/extensions'
import type { ProjectsTab } from '@/design-system/layout/projects-tab-strip'
import type {
  HostedExtensionSlots,
  HostedPage,
  HostedProjectTab,
} from './extension-types'

const ORG_HREF = /^\/x\/([^/?#]+)(?:[/?#].*)?$/

export const hostedPageHref = (module: string, segment = '') =>
  `/x/${module}${segment ? `/${segment}` : ''}`

export const hostedProjectPageHref = (
  projectId: string,
  module: string,
  segment = ''
) =>
  `/projects/${encodeURIComponent(projectId)}/x/${module}${segment ? `/${segment}` : ''}`

/**
 * Reviewed allow-list of legacy URLs a hosted page may take over, with the
 * scope and module that may claim each. A hosted entry cannot redirect any
 * other route.
 */
export const HOSTED_REDIRECT_SOURCES: Readonly<
  Record<string, { scope: HostedPage['scope']; module: string }>
> = {
  '/time': { scope: 'organization', module: 'time-tracking' },
  '/time/approvals': { scope: 'organization', module: 'time-tracking' },
  '/projects/:id/time': { scope: 'project', module: 'time-tracking' },
  '/projects/:id/finance': { scope: 'project', module: 'project-finance' },
  '/reports/budget-variance': {
    scope: 'organization',
    module: 'project-finance',
  },
}

/**
 * The `/x/` destination for a legacy URL, only when a registered hosted page
 * declares it. `from` is an allow-listed pattern; `projectId` fills `:id`.
 */
export function resolveHostedRedirect(
  pages: readonly HostedPage[],
  from: string,
  projectId?: string
): string | undefined {
  const allowed = HOSTED_REDIRECT_SOURCES[from]
  if (!allowed) return undefined
  for (const page of pages) {
    if (page.scope !== allowed.scope || page.module !== allowed.module) continue
    const match = page.redirects?.find((r) => r.from === from)
    if (!match) continue
    if (page.scope === 'project') {
      if (!projectId) return undefined
      return hostedProjectPageHref(projectId, page.module, match.segment)
    }
    return hostedPageHref(page.module, match.segment)
  }
  return undefined
}

/** The page registered for a scope and module key, or undefined for anything else. */
export function findHostedPage(
  pages: readonly HostedPage[],
  scope: HostedPage['scope'],
  module: string
): HostedPage | undefined {
  if (!isExtensionModuleKey(module)) return undefined
  return pages.find((page) => page.scope === scope && page.module === module)
}

function entryModules(entry: NavEntry): string[] {
  const own = ORG_HREF.exec(entry.href)?.[1]
  if (own === undefined)
    throw new Error(
      `Extension navigation entry "${entry.key}" must link under /x/<module>, not "${entry.href}".`
    )
  return [own, ...(entry.children ?? []).flatMap(entryModules)]
}

/**
 * Validates and returns the slots. Run when the module loads, so a malformed
 * hosted entry fails the build or boot instead of breaking pages at request
 * time.
 */
export function validateHostedSlots(
  slots: HostedExtensionSlots
): HostedExtensionSlots {
  const seen = new Set<string>()
  for (const page of slots.pages) {
    assertExtensionModuleKey(page.module, 'pages')
    const id = `${page.scope}:${page.module}`
    if (seen.has(id))
      throw new Error(`Extension page ${id} is registered more than once.`)
    seen.add(id)
    if (!page.title.trim())
      throw new Error(`Extension page ${id} needs a title.`)
    for (const redirect of page.redirects ?? []) {
      const allowed = HOSTED_REDIRECT_SOURCES[redirect.from]
      if (
        !allowed ||
        allowed.scope !== page.scope ||
        allowed.module !== page.module
      )
        throw new Error(
          `Extension page ${id} cannot redirect "${redirect.from}": not in the redirect allow-list for this module and scope.`
        )
      if (redirect.segment && /^\/|[?#]|\.\./.test(redirect.segment))
        throw new Error(
          `Extension page ${id} redirect "${redirect.from}" has an invalid segment.`
        )
    }
  }
  const registered = (scope: HostedPage['scope'], module: string) =>
    slots.pages.some((p) => p.scope === scope && p.module === module)
  for (const group of slots.navigation)
    for (const entry of group.entries)
      for (const key of entryModules(entry))
        if (!registered('organization', key))
          throw new Error(
            `Extension navigation entry "${entry.key}" points at module "${key}" with no registered organization page.`
          )
  for (const tab of slots.projectTabs) {
    assertExtensionModuleKey(tab.module, 'projectTabs')
    if (!registered('project', tab.module))
      throw new Error(
        `Extension project tab "${tab.label}" points at module "${tab.module}" with no registered project page.`
      )
  }
  return slots
}

/** Appends extension entries to the base groups; groups with the same key are merged. */
export function mergeNavigation(
  base: readonly NavGroupDefinition[],
  extra: readonly NavGroupDefinition[]
): NavGroupDefinition[] {
  if (!extra.length) return [...base]
  const merged = base.map((group) => ({ ...group }))
  for (const group of extra) {
    const existing = merged.find((candidate) => candidate.key === group.key)
    if (!existing) {
      merged.push({ ...group })
      continue
    }
    const keys = new Set(existing.entries.map((entry) => entry.key))
    for (const entry of group.entries)
      if (keys.has(entry.key))
        throw new Error(
          `Extension navigation entry "${entry.key}" collides with an existing entry in group "${group.key}".`
        )
    existing.entries = [...existing.entries, ...group.entries]
  }
  return merged
}

/** Project tabs for a project, honouring each tab's `requires`. */
export function resolveHostedProjectTabs(
  projectId: string,
  tabs: readonly HostedProjectTab[],
  context: AccessContext
): ProjectsTab[] {
  return tabs
    .filter((tab) => navRequirementPasses(tab.requires, context))
    .map((tab) => ({
      label: tab.label,
      href: hostedProjectPageHref(projectId, tab.module, tab.segment),
      overflow: tab.overflow ?? true,
    }))
}
