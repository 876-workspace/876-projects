import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'

import { FailureNotice } from '@/design-system/data/failure-notice'
import { Page } from '@/design-system/layout/page'
import { PlanningListLayout } from '@/features/lists/planning-list-layout'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

import { ProjectTabs } from '../../_components/project-tabs.js'

/** A project's task lists, on its Work tab beside its Issues. */
export default async function ProjectTaskListsLayout({
  params,
  children,
}: {
  params: Promise<{ projectId: string }>
  children: ReactNode
}) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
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
        resource="projects.task-lists"
        basePath={`/projects/${encodeURIComponent(id)}/issues/task-lists`}
        scope={{ project: id }}
      >
        {children}
      </PlanningListLayout>
    </Page>
  )
}
