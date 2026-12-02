import type { ReactNode } from 'react'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { FleetTabs } from '@/features/fleet/fleet-tabs'

export default function FleetLayout({ children }: { children: ReactNode }) {
  return (
    <div className="projects-page pb-20">
      <ProjectsPageHeader
        title="Fleet"
        description="Machines, account usage and the queue of work waiting to start."
      />
      <div className="mb-5">
        <FleetTabs />
      </div>
      {children}
    </div>
  )
}
