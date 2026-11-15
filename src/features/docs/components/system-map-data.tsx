import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { projects } from '@/lib/clients/projects'

import { SystemMapView } from './system-map.js'

/** The System map at the top of the Docs hub; absent when no Application is mapped. */
export async function SystemMapData({ orgId }: { orgId: string }) {
  const result = await projects.software.systemMap(orgId)
  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="System map is unavailable"
        description={result.error?.message ?? 'Please try again.'}
      />
    )
  if (result.data.applications.length === 0) return null
  return <SystemMapView map={result.data} />
}
