import type { SettingsNavGroup } from './settings-nav'

/** Search only the server-filtered directory. Planned placeholders are not jump targets. */
export function filterSettingsDirectory(groups: SettingsNavGroup[], query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return groups
  return groups.flatMap((group) => {
    const items = group.items.filter((item) => {
      if (item.availability !== 'available' || !item.href) return false
      const haystack = [group.label, item.label, ...(item.keywords ?? []), item.href]
        .join(' ').toLowerCase().replace(/[-/]/g, ' ')
      return terms.every((term) => haystack.includes(term))
    })
    return items.length ? [{ ...group, items }] : []
  })
}
