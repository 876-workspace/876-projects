import type { Metadata } from 'next'

import { redirectToHostedPage } from '@/app-host/hosted-redirect'
import { serveListRows } from '@/features/lists/load-list'
import { TimeEntriesList } from '@/features/lists/time-entries-list'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'
import { todayEntryDate } from '@/features/time/components/time-entry-input'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return projectMetadata(params, 'Time')
}

export default async function ProjectTimePage({ params, searchParams }: Props) {
  const { projectId } = await params
  const search = await searchParams
  redirectToHostedPage('/projects/:id/time', {
    projectId,
    searchParams: search,
  })
  const access = await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.view',
  })
  const { userId } = await requireProjectsContext()
  const project = await loadProjectOfIssues(projectId)
  // The layout says why the project is not there.
  if (project.error) return null
  const { id, name } = project.data
  const served = await serveListRows('projects.time-entries', search, {
    project: id,
  })
  return (
    <TimeEntriesList
      served={served}
      userId={userId}
      today={todayEntryDate()}
      canEdit={canAccess(access, 'projects.edit')}
      project={{ value: id, label: name }}
      adding={search.entry === 'new'}
    />
  )
}
