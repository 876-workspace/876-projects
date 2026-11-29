'use client'

import type { ReferenceResolver } from '@/features/richdoc/references'

import { deliveryClient } from './delivery.js'
import { issuesClient, goalsClient } from './projects.js'

/**
 * Live reference resolver over the typed retrieve BFFs. Returns null when
 * the target is missing, deleted, or inaccessible so readers keep the
 * stored fallback; rejections are treated as unavailable by the chip.
 */
export function createReferenceResolver(): ReferenceResolver {
  return async (targetType, targetId) => {
    if (targetType === 'issue') {
      const result = await issuesClient.retrieve(targetId)
      if (result.error || !result.data) return null
      return {
        title: `${result.data.identifier} · ${result.data.title}`,
        url: `/issues/${encodeURIComponent(result.data.id)}`,
        status: result.data.status,
        ...(result.data.identifier
          ? { identifier: result.data.identifier }
          : {}),
        ...(result.data.assigneeUserId !== undefined
          ? { assignee: result.data.assigneeUserId }
          : {}),
      }
    }
    if (targetType === 'goal') {
      const result = await goalsClient.retrieve(targetId)
      if (result.error || !result.data) return null
      return {
        title: `${result.data.key} · ${result.data.name}`,
        url: `/goals/${encodeURIComponent(result.data.id)}`,
        status: result.data.status,
      }
    }
    if (targetType === 'run') {
      const result = await deliveryClient.retrieveRun(targetId)
      if (result.error || !result.data) return null
      return {
        title: `#${result.data.number} · ${result.data.title}`,
        url: `/delivery/runs/${encodeURIComponent(result.data.id)}`,
        status: result.data.status,
      }
    }
    return null
  }
}
