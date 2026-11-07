import { cache } from 'react'

import { projects } from '@/lib/clients/projects'

import {
  isDocsUnitKind,
  isDocsUnitStatus,
  unitMetaFromPage,
  type DocsNavEntity,
  type DocsUnitMeta,
} from './docs-units.js'

/**
 * Unit kind and status by page key. The page contract does not expose unit
 * fields, so they come from the docs readiness rows; a page that carries them
 * directly wins.
 */
export const loadDocsUnitMetaByKey = cache(
  async (
    orgId: string,
    projectId: string
  ): Promise<Map<string, DocsUnitMeta>> => {
    const result = await projects.projects.docsReadiness(orgId, projectId)
    const out = new Map<string, DocsUnitMeta>()
    if (result.error || !result.data) return out
    for (const row of result.data.rows) {
      if (row.kind !== 'docs-unit' || !row.pageKey) continue
      out.set(row.pageKey, {
        kind: isDocsUnitKind(row.unitKind) ? row.unitKind : null,
        unitKey: null,
        status: isDocsUnitStatus(row.rawStatus) ? row.rawStatus : null,
      })
    }
    return out
  }
)

export function resolveUnitMeta(
  page: { key: string },
  byKey: ReadonlyMap<string, DocsUnitMeta>
): DocsUnitMeta | null {
  const own = unitMetaFromPage(page)
  const joined = byKey.get(page.key) ?? null
  if (!own) return joined
  return {
    kind: own.kind ?? joined?.kind ?? null,
    unitKey: own.unitKey ?? joined?.unitKey ?? null,
    status: own.status ?? joined?.status ?? null,
  }
}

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
