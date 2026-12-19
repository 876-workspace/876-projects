import { projects } from '@/lib/clients/projects'

import { projectDocsBase } from './docs-catalog.js'
import {
  NO_PUBLICATION,
  findPublication,
  publicationPageHref,
} from './docs-publications.js'
import { loadDocsPublications } from './docs-unit-data.js'

/**
 * Where a page lives now (D02): `docs/{publication}/{key}`. Null when no page
 * has the key. A page outside every publication keeps the key alone under
 * the `pages` segment, which the page route reads as "no publication".
 */
export async function docsPageLocation(
  orgId: string,
  projectId: string,
  key: string
): Promise<string | null> {
  const page = await projects.docs.pageByKey(orgId, projectId, key)
  if (page.error || !page.data) return null
  const base = projectDocsBase(projectId)
  const list = await loadDocsPublications(orgId, projectId)
  const kind = page.data.placement?.set.key
  const publication =
    kind && list.data ? findPublication(list.data.data, kind) : undefined
  return publicationPageHref(base, publication?.slug ?? NO_PUBLICATION, key)
}
