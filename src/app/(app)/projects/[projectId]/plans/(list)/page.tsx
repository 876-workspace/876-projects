import type { Metadata } from 'next'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PlansList } from '@/features/lists/plans-list'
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
  return projectMetadata(params, 'Plans')
}

export default async function ProjectPlansPage({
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
  const served = await serveListRows('projects.plans', await searchParams, {
    project: id,
  })
  const newHref = canAccess(access, 'projects.edit')
    ? `/projects/${encodeURIComponent(id)}/plans/new`
    : undefined
  return <PlansList served={served} newHref={newHref} actions={newHref ? [newAction('plans', newHref, 'New plan')] : []} />
}
