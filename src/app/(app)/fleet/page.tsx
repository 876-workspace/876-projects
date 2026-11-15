import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { FleetPage } from '@/features/fleet/fleet-page'
import { AGENTS_FLAG } from '@/lib/features'

export const metadata: Metadata = { title: 'Fleet' }
function serverTime() {
  return Math.floor(Date.now() / 1000)
}

export default async function Page() {
  await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  const { orgId } = await requireProjectsContext()
  const result = await projects.delivery.fleet.retrieve(orgId)
  return (
    <div className="projects-page pb-20">
      <ProjectsPageHeader
        title="Fleet"
        description="Machines, the agents on them, and what they can take on."
      />
      <FleetPage
        initialFleet={
          result.data ?? {
            object: 'fleet',
            machines: [],
            protectedRules: [],
            suspendedRoutes: [],
            accounts: [],
          }
        }
        initialError={Boolean(result.error)}
        generatedAt={serverTime()}
      />
    </div>
  )
}
