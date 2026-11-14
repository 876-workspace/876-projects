import { cache } from 'react'

import { projects } from '@/lib/clients/projects'

import { isDocsPageHidden } from './docs-page-view.js'
import {
  unitMetaFromPage,
  type DocsNavEntity,
  type DocsUnitMeta,
} from './docs-units.js'

/** Software-map entities with parent links; empty when unavailable. */
export const loadDocsNavEntities = cache(
  async (orgId: string, projectId: string): Promise<DocsNavEntity[]> => {
    const result = await projects.software.list(orgId, projectId, {
      limit: 100,
    })
    if (result.error || !result.data) return []
    return result.data.data.map((entity) => ({
      id: entity.id,
      name: entity.name,
      kind: entity.kind,
      parentEntityId: entity.parentEntityId,
    }))
  }
)

const DETAIL_BATCH = 8

/**
 * Ids of pages a reader never sees: stubs, pages without a published
 * revision, and pages whose reader view is empty. Only documentation units
 * are opened, because the page list does not carry their content; hand-written
 * pages stay listed. A page that cannot be read is not hidden.
 */
export const loadHiddenDocsPageIds = cache(
  async (orgId: string, projectId: string): Promise<Set<string>> => {
    const result = await projects.docs.pages(orgId, projectId)
    const hidden = new Set<string>()
    if (result.error || !result.data) return hidden
    const toOpen: Array<{ id: string; key: string; unit: DocsUnitMeta }> = []
    for (const page of result.data) {
      const unit = unitMetaFromPage(page)
      if (!unit) continue
      if (unit.status === 'stub') hidden.add(page.id)
      else toOpen.push({ id: page.id, key: page.key, unit })
    }
    for (let index = 0; index < toOpen.length; index += DETAIL_BATCH) {
      await Promise.all(
        toOpen.slice(index, index + DETAIL_BATCH).map(async (entry) => {
          const detail = await projects.docs.pageByKey(
            orgId,
            projectId,
            entry.key
          )
          if (!detail.error && isDocsPageHidden(detail.data, entry.unit))
            hidden.add(entry.id)
        })
      )
    }
    return hidden
  }
)
