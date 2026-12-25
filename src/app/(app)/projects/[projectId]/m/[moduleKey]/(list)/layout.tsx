import {
  ProjectListPage,
  type ProjectListLayoutProps,
} from '../../../_components/project-list-layout'

import { ModuleListLayout } from '@/features/lists/module-list-layout'

export default async function ProjectModuleRecordsLayout({
  params,
  children,
}: ProjectListLayoutProps & {
  params: Promise<{ moduleKey: string }>
}) {
  const { moduleKey } = await params
  return (
    <ProjectListPage params={params}>
      {(projectId) => (
        <ModuleListLayout moduleKey={moduleKey} projectId={projectId}>
          {children}
        </ModuleListLayout>
      )}
    </ProjectListPage>
  )
}
