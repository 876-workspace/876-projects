import { Suspense } from 'react'
import { customersAccess } from '@/features/customers/data/action-client'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb'
import { ProjectTabs } from '../../_components/project-tabs'
import { ProjectContactAccessData } from './_components/project-contact-access-data'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export function generateMetadata({ params }: Pick<Props, 'params'>) {
  return projectMetadata(params, 'Client Portal')
}

export default async function ProjectContactAccessPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'client-portal',
    permission: 'projects.view',
  })
  await requireAppAccess(customersAccess)
  const { projectId } = await params

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Client portal access</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectContactAccessData
          projectId={projectId}
          searchParams={searchParams}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
