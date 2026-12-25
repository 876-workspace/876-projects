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

/** A list that is a tab of a project, with its rows page and Manage views. */
export async function ProjectListLayout({
  resource,
  section,
  params,
  children,
}: ProjectListLayoutProps & {
  resource: keyof ListRows
  /** The tab's part of the path, such as `runs`. */
  section: string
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
      <PlanningListLayout
        resource={resource}
        basePath={`/projects/${encodeURIComponent(id)}/${section}`}
        scope={{ project: id }}
      >
        {children}
      </PlanningListLayout>
    </Page>
  )
}
