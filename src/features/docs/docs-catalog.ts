import type {
  DocsCatalog,
  DocsPagePlacement,
  DocsSetKey,
  DocsSetMenu,
} from '@876/projects/contracts'

import { docsPageHref } from './docs-tree.js'

type CatalogProduct = DocsCatalog['products'][number]
type CatalogSet = CatalogProduct['sets'][number]

/** One doc set tab or card target. */
export type DocsTab = {
  key: string
  label: string
  href: string
  /** The doc set kind that places the tab in a layer, when `key` is a slug. */
  layerKey?: string
}

export type DocsMenuItem = DocsSetMenu['groups'][number]['items'][number]

/** The Docs hub, an organization-level entry (D27). */
export const DOCS_HUB_HREF = '/docs'

export function projectDocsBase(projectId: string): string {
  return `/projects/${encodeURIComponent(projectId)}/docs`
}

/**
 * Products no longer have pages of their own (D02): a product link opens
 * the Project's Docs, where its publications are listed.
 */
export function docsProductHref(base: string, _productKey: string): string {
  void _productKey
  return base
}

/**
 * A product's doc set is part of the Project's publication of that kind
 * (D02), so it opens that publication.
 */
export function docsProductSetHref(
  base: string,
  _productKey: string,
  setKey: DocsSetKey
): string {
  void _productKey
  return docsProjectSetHref(base, setKey)
}

/**
 * The Project's publication of a doc set kind. The publication route
 * resolves a kind to the project's own publication of that kind, so the
 * link holds without the publication's slug.
 */
export function docsProjectSetHref(base: string, setKey: DocsSetKey): string {
  return `${base}/${encodeURIComponent(setKey)}`
}

/** The publication for a doc set, for a product or for the Project itself. */
export function docsSetHref(
  base: string,
  _productKey: string | null,
  setKey: DocsSetKey
): string {
  void _productKey
  return docsProjectSetHref(base, setKey)
}

/** A menu item's link: the page, with the generated anchor when it has one. */
export function docsMenuItemHref(base: string, item: DocsMenuItem): string {
  const href = docsPageHref(base, item.pageKey)
  return item.anchor ? `${href}#${encodeURIComponent(item.anchor)}` : href
}

/** What the menu shows: the computed label (D06), or the title from older APIs. */
export function docsMenuLabel(item: DocsMenuItem): string {
  return item.label ?? item.title
}

/** Whether a product has anything a reader can open. */
export function productHasPages(product: CatalogProduct): boolean {
  return product.overviewPageKey !== null || product.sets.length > 0
}

/** Whether a catalog has any visible page at all. */
export function catalogHasPages(catalog: DocsCatalog): boolean {
  return (
    catalog.projectOverviewPageKey !== null ||
    catalog.projectSets.length > 0 ||
    catalog.products.some(productHasPages)
  )
}

/**
 * Tabs of one product: Overview first (the product page), then its other sets
 * in the order the catalog gives (`DOCS_SETS` order).
 */
export function productTabs(
  base: string,
  product: Pick<CatalogProduct, 'key' | 'sets'>
): DocsTab[] {
  const overview = product.sets.find((set) => set.key === 'overview')
  return [
    {
      key: 'overview',
      label: overview?.label ?? 'Overview',
      href: docsProductHref(base, product.key),
    },
    ...product.sets
      .filter((set) => set.key !== 'overview')
      .map((set) => ({
        key: set.key,
        label: set.label,
        href: docsProductSetHref(base, product.key, set.key),
      })),
  ]
}

/** Tabs of the Project's own doc sets. */
export function projectTabs(
  base: string,
  sets: readonly CatalogSet[]
): DocsTab[] {
  return sets.map((set) => ({
    key: set.key,
    label: set.label,
    href: docsProjectSetHref(base, set.key),
  }))
}

/** Tabs for a placement: the product's, or the Project's own sets. */
export function placementTabs(
  base: string,
  catalog: DocsCatalog,
  placement: NonNullable<DocsPagePlacement>
): DocsTab[] {
  if (placement.product === null) return projectTabs(base, catalog.projectSets)
  const product = catalog.products.find(
    (candidate) => candidate.key === placement.product?.key
  )
  return product
    ? productTabs(base, product)
    : productTabs(base, { key: placement.product.key, sets: [] })
}

/** Items of a menu in reading order, one entry per page and anchor. */
export function flattenSetMenu(menu: DocsSetMenu): DocsMenuItem[] {
  return menu.groups.flatMap((group) => group.items)
}

/** The item to mark as selected for a page (and optional anchor). */
export function selectedMenuItem(
  menu: DocsSetMenu,
  pageId: string | undefined,
  anchor?: string
): DocsMenuItem | undefined {
  if (!pageId) return undefined
  const items = flattenSetMenu(menu).filter((item) => item.pageId === pageId)
  return (
    (anchor ? items.find((item) => item.anchor === anchor) : undefined) ??
    items[0]
  )
}

/** Previous and next page in the menu's order (one entry per page). */
export function setMenuPrevNext(
  menu: DocsSetMenu,
  pageId: string
): { prev: DocsMenuItem | null; next: DocsMenuItem | null } {
  const seen = new Set<string>()
  const pages = flattenSetMenu(menu).filter((item) => {
    if (seen.has(item.pageId)) return false
    seen.add(item.pageId)
    return true
  })
  const index = pages.findIndex((item) => item.pageId === pageId)
  if (index === -1) return { prev: null, next: null }
  return {
    prev: index > 0 ? (pages[index - 1] ?? null) : null,
    next: index < pages.length - 1 ? (pages[index + 1] ?? null) : null,
  }
}

/** Page keys and ids a reader can open, from the union of set menus. */
export function menuPageIds(menus: readonly DocsSetMenu[]): Set<string> {
  return new Set(
    menus.flatMap((menu) => flattenSetMenu(menu)).map((item) => item.pageId)
  )
}

/** Where each page key sits, for the Coverage table. */
export type DocsPlacementLabels = { product: string; set: string }

export function placementLabelsByPageKey(
  catalog: DocsCatalog,
  menus: readonly DocsSetMenu[]
): Map<string, DocsPlacementLabels> {
  const labels = new Map<string, DocsPlacementLabels>()
  for (const menu of menus) {
    for (const item of flattenSetMenu(menu)) {
      if (labels.has(item.pageKey)) continue
      labels.set(item.pageKey, {
        product: menu.product?.name ?? catalog.project.name,
        set: menu.set.label,
      })
    }
  }
  return labels
}

export type DocsCrumb = { label: string; href: string }

/**
 * The breadcrumb Docs ▸ Project ▸ product ▸ doc set. The product part is left
 * out for the Project's own pages (`product` null); the set part for a
 * product's overview page (`set` null).
 */
export function docsBreadcrumb(input: {
  base: string
  projectName: string
  product: { key: string; name: string } | null
  set: { key: DocsSetKey; label: string } | null
}): DocsCrumb[] {
  const { base, projectName, product, set } = input
  return [
    { label: 'Docs', href: DOCS_HUB_HREF },
    { label: projectName, href: base },
    ...(product
      ? [{ label: product.name, href: docsProductHref(base, product.key) }]
      : []),
    ...(set
      ? [
          {
            label: set.label,
            href: docsSetHref(base, product?.key ?? null, set.key),
          },
        ]
      : []),
  ]
}

/** Decode a dynamic route segment; a malformed one is returned unchanged. */
export function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** The catalog product a route's product key names, if any. */
export function findCatalogProduct(
  catalog: DocsCatalog,
  productKey: string
): CatalogProduct | undefined {
  return catalog.products.find((product) => product.key === productKey)
}
