import { cache } from 'react'
import type {
  DocsCatalog,
  DocsSetKey,
  DocsSetMenu,
} from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'

import { menuPageIds } from './docs-catalog.js'

/** The Project's catalog of products and doc sets (one read per request). */
export const loadDocsCatalog = cache(async (orgId: string, projectId: string) =>
  projects.docs.catalog(orgId, projectId)
)

/** The menu of one doc set; `productKey` null is the Project's own set. */
export const loadDocsSetMenu = cache(
  async (
    orgId: string,
    projectId: string,
    setKey: DocsSetKey,
    productKey: string | null
  ) =>
    projects.docs.setMenu(
      orgId,
      projectId,
      setKey,
      productKey === null ? {} : { product: productKey }
    )
)

export type DocsMenus = { catalog: DocsCatalog; menus: DocsSetMenu[] }

const MENU_BATCH = 8

/**
 * Every doc set menu of a Project. Every page a reader can see is exactly one
 * item in exactly one of them, so the union is the reader's page list. Null
 * when the catalog cannot be read; a menu that cannot be read is skipped.
 */
export const loadAllDocsMenus = cache(
  async (orgId: string, projectId: string): Promise<DocsMenus | null> => {
    const result = await loadDocsCatalog(orgId, projectId)
    if (result.error || !result.data) return null
    const catalog = result.data
    const targets: Array<{ setKey: DocsSetKey; productKey: string | null }> = [
      ...catalog.projectSets.map((set) => ({
        setKey: set.key,
        productKey: null,
      })),
      ...catalog.products.flatMap((product) =>
        product.sets.map((set) => ({
          setKey: set.key,
          productKey: product.key,
        }))
      ),
    ]
    const menus: DocsSetMenu[] = []
    for (let index = 0; index < targets.length; index += MENU_BATCH) {
      const results = await Promise.all(
        targets
          .slice(index, index + MENU_BATCH)
          .map((target) =>
            loadDocsSetMenu(orgId, projectId, target.setKey, target.productKey)
          )
      )
      for (const menu of results)
        if (!menu.error && menu.data) menus.push(menu.data)
    }
    return { catalog, menus }
  }
)

/**
 * Ids of pages a reader never sees: those that are in no doc set menu (stubs,
 * pages without a published revision). A page whose rendered view is empty
 * stays listed and shows the empty state when opened. When the catalog cannot
 * be read nothing is hidden.
 */
export const loadHiddenDocsPageIds = cache(
  async (orgId: string, projectId: string): Promise<Set<string>> => {
    const [pages, all] = await Promise.all([
      projects.docs.pages(orgId, projectId),
      loadAllDocsMenus(orgId, projectId),
    ])
    const hidden = new Set<string>()
    if (pages.error || !pages.data || !all) return hidden
    const visible = menuPageIds(all.menus)
    const overviewKeys = new Set<string>(
      [
        all.catalog.projectOverviewPageKey,
        ...all.catalog.products.map((product) => product.overviewPageKey),
      ].filter((key): key is string => key !== null)
    )
    for (const page of pages.data)
      if (!visible.has(page.id) && !overviewKeys.has(page.key))
        hidden.add(page.id)
    return hidden
  }
)

/** The Project's publications and the required ones still missing (D02). */
export const loadDocsPublications = cache(
  async (orgId: string, projectId: string) =>
    projects.docs.publications.list(orgId, projectId)
)

/** One publication with its page tree, by slug or id. */
export const loadDocsPublication = cache(
  async (orgId: string, projectId: string, publicationRef: string) =>
    projects.docs.publications.retrieve(orgId, projectId, publicationRef)
)
