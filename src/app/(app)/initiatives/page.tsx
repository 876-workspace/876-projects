import type { Metadata } from 'next'
import { Suspense } from 'react'

import { Plus } from '@/components/ui/icons'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { InitiativesData } from '@/features/initiatives/initiatives-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Initiatives' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function InitiativesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const params = await searchParams

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Initiatives"
        description="Strategic outcomes that group Projects, with progress and health rolled up."
        actions={
          canAccess(access, 'projects.edit') ? (
            <ProjectsButton href="/initiatives/new">
              <Plus aria-hidden="true" />
              New Initiative
            </ProjectsButton>
          ) : null
        }
      />
      <Suspense
        fallback={
          <ProjectsCard padding={false} className="p-3">
            <ProjectsTableSkeleton rows={5} columns={5} />
          </ProjectsCard>
        }
      >
        <InitiativesData
          params={params}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
