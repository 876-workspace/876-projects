import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { ProjectClientsData } from '@/features/collaboration/components/clients-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Clients')
}

type Props = { params: Promise<{ projectId: string }> }

export default async function ProjectClientsPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'client-portal',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <Page>
      <PageTitle>Clients</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectClientsData
          orgId={orgId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
