import type {
  NavEntry,
  NavGroupDefinition,
} from '@876/projects/shared/core/access/index'
import {
  mergeNavigation,
  resolveHostedRedirect,
} from '@/app-host/extension-registry'
import type { HostedPage } from '@/app-host/extension-types'

function collectEntryHrefs(entries: readonly NavEntry[]): string[] {
  return entries.flatMap((entry) => [
    entry.href,
    ...(entry.children ? collectEntryHrefs(entry.children) : []),
  ])
}

function pruneSupersededEntries(
  entries: readonly NavEntry[],
  hostedPages: readonly HostedPage[],
  hostedHrefs: ReadonlySet<string>
): NavEntry[] {
  const result: NavEntry[] = []
  for (const entry of entries) {
    const redirected = resolveHostedRedirect(hostedPages, entry.href)
    if (redirected && hostedHrefs.has(redirected)) continue
    if (entry.children?.length) {
      const children = pruneSupersededEntries(
        entry.children,
        hostedPages,
        hostedHrefs
      )
      result.push({ ...entry, children })
    } else {
      result.push(entry)
    }
  }
  return result
}

/**
 * Merges base product navigation with hosted extension navigation.
 *
 * When a hosted page claims a legacy URL (e.g. `/time` → `/x/time-tracking`)
 * and hosted navigation already provides an entry for that destination, the
 * superseded built-in entry is omitted so the navigation never shows two links
 * to the same feature.
 */
export function mergeShellNavigation(
  base: readonly NavGroupDefinition[],
  hostedNavigation: readonly NavGroupDefinition[],
  hostedPages: readonly HostedPage[]
): NavGroupDefinition[] {
  if (!hostedNavigation.length) return mergeNavigation(base, hostedNavigation)
  const hostedHrefs = new Set(
    hostedNavigation.flatMap((group) => collectEntryHrefs(group.entries))
  )
  const filteredBase = base.map((group) => ({
    ...group,
    entries: pruneSupersededEntries(group.entries, hostedPages, hostedHrefs),
  }))
  return mergeNavigation(filteredBase, hostedNavigation)
}
