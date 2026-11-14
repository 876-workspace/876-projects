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
}

export type DocsMenuItem = DocsSetMenu['groups'][number]['items'][number]

/** The Docs hub, an organization-level entry (D27). */
export const DOCS_HUB_HREF = '/docs'

export function projectDocsBase(projectId: string): string {
  return `/projects/${encodeURIComponent(projectId)}/docs`
}

export function docsProductHref(base: string, productKey: string): string {
  return `${base}/products/${encodeURIComponent(productKey)}`
}

export function docsProductSetHref(
  base: string,
  productKey: string,
  setKey: DocsSetKey
): string {
  return `${docsProductHref(base, productKey)}/${encodeURIComponent(setKey)}`
}

export function docsProjectSetHref(base: string, setKey: DocsSetKey): string {
  return `${base}/sets/${encodeURIComponent(setKey)}`
}

/** The doc set page for a product, or for the Project when `productKey` is null. */
export function docsSetHref(
  base: string,
  productKey: string | null,
  setKey: DocsSetKey
): string {
  return productKey === null
    ? docsProjectSetHref(base, setKey)
    : docsProductSetHref(base, productKey, setKey)
}

/** A menu item's link: the page, with the generated anchor when it has one. */
export function docsMenuItemHref(base: string, item: DocsMenuItem): string {
  const href = docsPageHref(base, item.pageKey)
  return item.anchor ? `${href}#${encodeURIComponent(item.anchor)}` : href
}

/** Reference set card title: `{set label} · {product name}` (§6.1). */
export function docsReferenceTitle(setLabel: string, owner: string): string {
  return `${setLabel} · ${owner}`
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
