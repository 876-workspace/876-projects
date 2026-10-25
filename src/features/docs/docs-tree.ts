import type { DocsNavPage } from '@876/projects/contracts'

export type DocsTreeNode = {
  page: DocsNavPage
  children: DocsTreeNode[]
}

function comparePages(a: DocsNavPage, b: DocsNavPage): number {
  const orderA = a.navigationOrder ?? Number.MAX_SAFE_INTEGER
  const orderB = b.navigationOrder ?? Number.MAX_SAFE_INTEGER
  if (orderA !== orderB) return orderA - orderB
  return a.key.localeCompare(b.key)
}

/**
 * Nest flat nav pages into a parent-first tree. Pages whose parent is
 * missing (or pruned) attach at the root so navigation never loses them.
 */
export function buildDocsTree(pages: readonly DocsNavPage[]): DocsTreeNode[] {
  const nodes = new Map<string, DocsTreeNode>()
  for (const page of pages) nodes.set(page.id, { page, children: [] })
  const roots: DocsTreeNode[] = []
  for (const node of nodes.values()) {
    const parentId = node.page.parentPageId
    const parent = parentId === null ? undefined : nodes.get(parentId)
    let ancestor = parent
    const ancestors = new Set([node.page.id])
    while (ancestor && !ancestors.has(ancestor.page.id)) {
      ancestors.add(ancestor.page.id)
      ancestor = nodes.get(ancestor.page.parentPageId ?? '')
    }
    // Invalid parent cycles must not hide pages from navigation.
    if (parent === undefined || ancestor !== undefined) roots.push(node)
    else parent.children.push(node)
  }
  const sort = (list: DocsTreeNode[]) => {
    list.sort((a, b) => comparePages(a.page, b.page))
    for (const node of list) sort(node.children)
  }
  sort(roots)
  return roots
}

/** Depth-first page order for previous/next navigation. */
export function flattenDocsTree(nodes: readonly DocsTreeNode[]): DocsNavPage[] {
  const out: DocsNavPage[] = []
  const visit = (list: readonly DocsTreeNode[]) => {
    for (const node of list) {
      out.push(node.page)
      visit(node.children)
    }
  }
  visit(nodes)
  return out
}

export function docsPrevNext(
  pages: readonly DocsNavPage[],
  currentId: string
): { prev: DocsNavPage | null; next: DocsNavPage | null } {
  const flat = flattenDocsTree(buildDocsTree(pages))
  const index = flat.findIndex((page) => page.id === currentId)
  if (index === -1) return { prev: null, next: null }
  return {
    prev: index > 0 ? (flat[index - 1] ?? null) : null,
    next: index < flat.length - 1 ? (flat[index + 1] ?? null) : null,
  }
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
