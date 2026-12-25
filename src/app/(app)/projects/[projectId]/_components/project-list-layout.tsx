import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import type { ListRows } from '@876/projects/contracts'

import { FailureNotice } from '@/design-system/data/failure-notice'
import { Page } from '@/design-system/layout/page'
import { PlanningListLayout } from '@/features/lists/planning-list-layout'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'

import { ProjectTabs } from './project-tabs.js'

export type ProjectListLayoutProps = {
  params: Promise<{ projectId: string }>
  children: ReactNode
}

/** A tab of a project, for the project's ID; or why it can't be shown. */
export async function ProjectListPage({
  params,
  children,
}: Pick<ProjectListLayoutProps, 'params'> & {
  children: (projectId: string) => ReactNode
}) {
  const project = await loadProjectOfIssues((await params).projectId)
  if (project.error?.code === 'projects/project-not-found') notFound()
  if (project.error)
    return (
      <Page>
        <FailureNotice
          label="Project could not be loaded"
          error={project.error}
        />
      </Page>
    )
  const { id } = project.data
  return (
    <Page className="gap-3 md:gap-4">
      <ProjectTabs projectId={id} />
      {children(id)}
    </Page>
  )
}

/** A list that is a tab of a project, with its rows page and Manage views. */
export function ProjectListLayout({
  resource,
  section,
  params,
  children,
}: ProjectListLayoutProps & {
  resource: keyof ListRows
  /** The tab's part of the path, such as `runs`. */
  section: string
}) {
  return (
    <ProjectListPage params={params}>
      {(id) => (
        <PlanningListLayout
          resource={resource}
          basePath={`/projects/${encodeURIComponent(id)}/${section}`}
          scope={{ project: id }}
        >
          {children}
        </PlanningListLayout>
      )}
    </ProjectListPage>
  )
}
