import type { Metadata } from 'next'

import { DecisionsList } from '@/features/lists/decisions-list'
import { serveListRows } from '@/features/lists/load-list'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return projectMetadata(params, 'Decisions')
}

export default async function ProjectDecisionsPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const project = await loadProjectOfIssues((await params).projectId)
  // The layout says why the project is not there.
  if (project.error) return null
  const { id } = project.data
  const served = await serveListRows('projects.decisions', await searchParams, {
    project: id,
  })
  return <DecisionsList served={served} projectId={id} mayReview={canAccess(access, 'issues.edit')} />
}
