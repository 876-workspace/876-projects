import { cache } from 'react'

import { projects } from '@/lib/clients/projects'

import type { DocsNavEntity } from './docs-units.js'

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
