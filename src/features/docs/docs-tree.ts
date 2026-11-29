import type { DocsNavPage } from '@876/projects/contracts'

function comparePages(a: DocsNavPage, b: DocsNavPage): number {
  const orderA = a.navigationOrder ?? Number.MAX_SAFE_INTEGER
  const orderB = b.navigationOrder ?? Number.MAX_SAFE_INTEGER
  if (orderA !== orderB) return orderA - orderB
  return a.key.localeCompare(b.key)
}

/** Pick a reader-visible page for each SoftwareEntity, preferring overview. */
export function docsKeyByEntity(
  pages: readonly DocsNavPage[]
): Map<string, string> {
  const byEntity = new Map<string, DocsNavPage[]>()
  for (const page of pages) {
    if (page.entityId === null) continue
    const matches = byEntity.get(page.entityId) ?? []
    matches.push(page)
    byEntity.set(page.entityId, matches)
  }
  return new Map(
    [...byEntity].map(([entityId, matches]) => {
      matches.sort((a, b) => {
        const aOverview = a.mode === 'overview' ? 0 : 1
        const bOverview = b.mode === 'overview' ? 0 : 1
        return aOverview - bOverview || comparePages(a, b)
      })
      return [entityId, matches[0]!.key] as const
    })
  )
}

/** Docs href for a (possibly slash-separated) page key. */
export function docsPageHref(base: string, key: string): string {
  const suffix = key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
  return `${base}/${suffix}`
}
