import type { Metadata } from 'next'

import { ReviewsList } from '@/features/lists/reviews-list'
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
  return projectMetadata(params, 'Review')
}

export default async function ProjectReviewPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const project = await loadProjectOfIssues((await params).projectId)
  // The layout says why the project is not there.
  if (project.error) return null
  const { id } = project.data
  const served = await serveListRows('projects.reviews', await searchParams, {
    project: id,
  })
  return <ReviewsList served={served} basePath={`/projects/${encodeURIComponent(id)}/review`} canMaintain={canAccess(access, 'docs.maintain')} />
}
