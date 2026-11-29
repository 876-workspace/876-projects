import { Suspense } from 'react'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { customersAccess } from '@/features/customers/data/action-client'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb'
import { ProjectTabs } from '../../_components/project-tabs'
import { ProjectContactAccessData } from './_components/project-contact-access-data'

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
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Client portal access</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectContactAccessData
          projectId={projectId}
          searchParams={searchParams}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
