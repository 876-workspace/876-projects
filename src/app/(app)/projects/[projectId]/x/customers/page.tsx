import { resolveHostedPageProps } from '@/app-host/hosted-page-props'
import { customersAccess } from '@/features/customers/data/action-client'
import CustomersProjectPage from '@/features/customers/pages/customers-project-page'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb'
import { ProjectTabs } from '../../_components/project-tabs'

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export function generateMetadata({ params }: Pick<Props, 'params'>) {
  return projectMetadata(params, 'Client')
}

export default async function ProjectClientPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess(customersAccess)
  const [{ projectId }, props] = await Promise.all([
    params,
    resolveHostedPageProps(searchParams),
  ])
  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <CustomersProjectPage {...props} path={[]} projectId={projectId} />
    </Page>
  )
}
