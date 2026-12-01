import { projects } from '@/lib/clients/projects'

import { SystemMapView } from './system-map.js'
import { Callout } from '@/design-system/data/callout'

/** The System map at the top of the Docs hub; absent when no Application is mapped. */
export async function SystemMapData({ orgId }: { orgId: string }) {
  const result = await projects.software.systemMap(orgId)
  if (result.error || !result.data)
    return (
      <Callout tone="negative" role="alert" label="System map is unavailable">
        {result.error?.message ?? 'Please try again.'}
      </Callout>
    )
  if (result.data.applications.length === 0) return null
  return <SystemMapView map={result.data} />
}
