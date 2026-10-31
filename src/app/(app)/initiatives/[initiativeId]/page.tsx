import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { InitiativeDetailData } from '@/features/initiatives/initiative-detail-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Initiative' }

type Props = { params: Promise<{ initiativeId: string }> }

export default async function InitiativeDetailPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { initiativeId } = await params

  return (
    <div className="projects-page">
      <Suspense
        fallback={
          <ProjectsCard>
            <div
              aria-hidden="true"
              className="bg-fg/[0.06] h-64 animate-pulse rounded-lg"
            />
          </ProjectsCard>
        }
      >
        <InitiativeDetailData
          initiativeId={decodeURIComponent(initiativeId)}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
