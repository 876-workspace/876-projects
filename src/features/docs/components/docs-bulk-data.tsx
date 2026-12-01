import { listMaintainerDocsPages } from '../docs-bulk-server.js'
import { DocsBulkActions } from './docs-bulk-actions.js'
import { Callout } from '@/design-system/data/callout'

/**
 * Server loader for the maintainer Docs pages list and bulk management panel.
 * Refuses to fetch or render anything when `canMaintain` is false.
 */
export async function DocsBulkData({
  orgId,
  projectId,
  userId,
  base,
  canMaintain,
  initialShowArchived = false,
}: {
  orgId: string
  projectId: string
  userId: string
  base: string
  canMaintain: boolean
  initialShowArchived?: boolean
}) {
  if (!canMaintain) return null
  const result = await listMaintainerDocsPages({
    orgId,
    projectId,
    userId,
    includeArchived: initialShowArchived,
  })
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Docs pages could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  return (
    <DocsBulkActions
      projectId={projectId}
      base={base}
      initialPages={result.data}
      canMaintain={canMaintain}
      initialShowArchived={initialShowArchived}
    />
  )
}
