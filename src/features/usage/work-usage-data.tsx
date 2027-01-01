import 'server-only'
import { cache } from 'react'
import type { Result } from '@876/projects/contracts'

import { UnavailableRegion } from '@/design-system/data/unavailable-region'
import { projects } from '@/lib/clients/projects'

import type { WorkUsage } from './work-usage-model'
import { WorkUsagePanel } from './work-usage-panel'

/** Whether usage is read for a project at all. A failed read hides nothing. */
export const usageIsTracked = cache(
  async (orgId: string, projectId: string | null) => {
    const { data } = await projects.preferences
      .list(orgId, {
        keys: ['usage.tracking'],
        ...(projectId ? { projectId } : {}),
      })
      .catch(() => ({ data: null }))
    const tracking = data?.preferences.find(
      (item) => item.key === 'usage.tracking'
    )
    return tracking?.value !== 'off'
  }
)

/**
 * The usage panel of a page. Render it in its own Suspense boundary: the page
 * neither waits for it nor fails with it.
 */
export async function WorkUsageData({
  orgId,
  projectId,
  usage,
  variant,
}: {
  orgId: string
  projectId: string | null
  /** The one usage request of the page. */
  usage: Promise<Result<WorkUsage>>
  variant?: 'card' | 'section'
}) {
  const [tracked, result] = await Promise.all([
    usageIsTracked(orgId, projectId),
    usage.catch(() => null),
  ])
  if (!tracked) return null
  if (!result || result.error)
    return <UnavailableRegion message="Usage could not be loaded." />
  // Without a session there is nothing to know, and nothing is missing.
  if (result.data.figures.executions === 0) return null
  return <WorkUsagePanel usage={result.data} variant={variant} />
}
