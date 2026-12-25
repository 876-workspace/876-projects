import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'

import { FailureNotice } from '@/design-system/data/failure-notice'
import { Page } from '@/design-system/layout/page'
import {
  loadIssueList,
  loadProjectOfIssues,
} from '@/features/projects/issues/issue-list-data'
import { issueListPath } from '@/features/projects/issues/issue-links'
import { IssuesViewScope } from '@/features/projects/issues/issues-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

import { ProjectTabs } from '../../_components/project-tabs.js'

/** A project's Issues: the workspace's views and the project's own. */
export default async function ProjectIssuesLayout({
  params,
  children,
}: {
  params: Promise<{ projectId: string }>
  children: ReactNode
}) {
  await requireAppAccess({ module: 'issues', permission: 'issues.view' })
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

  const scope = { project: project.data.id }
  return (
    <Page className="gap-3 md:gap-4">
      <ProjectTabs projectId={project.data.id} />
      <IssuesViewScope
        basePath={issueListPath(scope)}
        scope={scope}
        {...await loadIssueList('issues', scope)}
      >
        {children}
      </IssuesViewScope>
    </Page>
  )
}
